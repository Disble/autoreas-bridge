package updates

import (
	"context"
	"slices"
	"sync"
	"time"
)

// State is the step of the update flow the frontend renders.
type State string

// The states a Center reports. The updater's "installing" step reports as
// StateVerifying: it lasts a moment and the panel shows no separate step for it.
const (
	StateIdle        State = "idle"
	StateChecking    State = "checking"
	StateUpToDate    State = "up-to-date"
	StateAvailable   State = "available"
	StateDownloading State = "downloading"
	StateVerifying   State = "verifying"
	StateReady       State = "ready"
)

// The stages a Failure names.
const (
	StageCheck    = "check"
	StageDownload = "download"
	StageVerify   = "verify"
	StageInstall  = "install"
)

// stageWait is how long a failed download waits for the updater's error event,
// which names the failing stage, before it falls back to the last step seen.
const stageWait = 500 * time.Millisecond

// progressNotifyInterval is the shortest gap between two change notifications
// caused only by download progress.
const progressNotifyInterval = 250 * time.Millisecond

// Release is the newest published version.
type Release struct {
	Version     string
	Notes       string
	PublishedAt time.Time
	Size        int64
}

// Progress is how much of the download has arrived.
type Progress struct {
	Written int64
	Total   int64
}

// Failure is the latest failed step. Seq grows with every failure so the
// frontend can tell a new failure from one it already showed.
type Failure struct {
	Seq     int
	Stage   string
	Message string
}

// Status is a snapshot of the update flow.
type Status struct {
	Enabled        bool
	CurrentVersion string
	State          State
	LastCheckedAt  time.Time
	Release        *Release
	Progress       *Progress
	Failure        *Failure
}

// Updater is the updater the Center drives. DownloadAndInstall blocks until
// the verified download is ready to install, and needs a release found by Check.
type Updater interface {
	Check(ctx context.Context) (*Release, error)
	DownloadAndInstall(ctx context.Context) error
	Restart(ctx context.Context) error
	// Step names the download step the updater is in right now (StageDownload,
	// StageVerify or StageInstall), or "" when it is in none. Late events are
	// checked against it.
	Step() string
}

// Clock supplies the time and timers the Center schedules with.
type Clock interface {
	Now() time.Time
	After(d time.Duration) <-chan time.Time
}

// Config wires a Center.
type Config struct {
	// Enabled is false for builds that cannot update themselves; every command is then ignored.
	Enabled bool
	// Version is the running Bridge version.
	Version string
	// Updater is required when Enabled is true.
	Updater Updater
	// Notify is called, outside any lock, after every visible change.
	Notify func()
	// Clock defaults to the system clock.
	Clock Clock
	// Context bounds the updater calls the commands start; it defaults to context.Background().
	Context context.Context
}

// Center owns the update snapshot and runs the commands that change it.
type Center struct {
	cfg Config

	mu         sync.Mutex
	status     Status
	installing bool
	restarting bool
	lastNotify time.Time
	failures   int
	// errors carries the updater's error events to the download that failed.
	errors chan updaterError

	wg sync.WaitGroup
}

// New builds a Center in the idle state.
func New(cfg Config) *Center {
	if cfg.Clock == nil {
		cfg.Clock = systemClock{}
	}
	if cfg.Context == nil {
		cfg.Context = context.Background()
	}
	return &Center{
		cfg:    cfg,
		status: Status{Enabled: cfg.Enabled, CurrentVersion: cfg.Version, State: StateIdle},
		errors: make(chan updaterError, 4),
	}
}

// Status returns a copy of the current snapshot.
func (c *Center) Status() Status {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.status.clone()
}

// Check starts a check for a newer version and returns at once. It is ignored
// while a check, download or finished download is pending.
func (c *Center) Check() { c.check(false) }

// check starts a check; a silent check records no Failure when it fails.
func (c *Center) check(silent bool) {
	var from State
	started := c.mutateIf(func(s *Status) bool {
		if !s.Enabled || !slices.Contains([]State{StateIdle, StateUpToDate, StateAvailable}, s.State) {
			return false
		}
		from, s.State = s.State, StateChecking
		return true
	})
	if !started {
		return
	}
	c.run(func() {
		release, err := c.cfg.Updater.Check(c.cfg.Context)
		c.finishCheck(release, err, silent, from)
	})
}

// Download starts downloading the release the last check found and returns at
// once. It is ignored unless a release is available.
func (c *Center) Download() {
	started := c.mutateIf(func(s *Status) bool {
		if !s.Enabled || s.State != StateAvailable || s.Release == nil {
			return false
		}
		s.State = StateDownloading
		s.Progress = &Progress{Total: s.Release.Size}
		c.installing = false
		for len(c.errors) > 0 {
			<-c.errors
		}
		return true
	})
	if !started {
		return
	}
	c.run(func() { c.finishDownload(c.cfg.Updater.DownloadAndInstall(c.cfg.Context)) })
}

// Restart starts the restart into the downloaded version and returns at once.
// It is ignored unless the download is ready and no restart is running.
func (c *Center) Restart() {
	c.mu.Lock()
	if !c.status.Enabled || c.status.State != StateReady || c.restarting {
		c.mu.Unlock()
		return
	}
	c.restarting = true
	c.mu.Unlock()
	c.run(func() {
		err := c.cfg.Updater.Restart(c.cfg.Context)
		c.mu.Lock()
		c.restarting = false
		c.mu.Unlock()
		if err != nil {
			c.fail(StageInstall, err, StateReady)
		}
	})
}

// OnProgress records download progress while a download runs. A zero total
// keeps the release size. A late event from an earlier attempt is dropped: the
// updater must be downloading right now.
func (c *Center) OnProgress(written, total int64) {
	if !c.stepIs(StageDownload) {
		return
	}
	c.mu.Lock()
	if c.status.State != StateDownloading {
		c.mu.Unlock()
		return
	}
	if total <= 0 {
		total = c.status.Progress.Total
	}
	c.status.Progress = &Progress{Written: written, Total: total}
	now := c.cfg.Clock.Now()
	due := now.Sub(c.lastNotify) >= progressNotifyInterval
	if due {
		c.lastNotify = now
	}
	c.mu.Unlock()
	if due {
		c.notify()
	}
}

// OnVerifying moves a running download to the verifying step. A late event is
// dropped unless the updater is verifying or installing right now.
func (c *Center) OnVerifying() {
	if !c.stepIs(StageVerify, StageInstall) {
		return
	}
	c.mutateIf(func(s *Status) bool {
		if s.State != StateDownloading {
			return false
		}
		s.State, s.Progress = StateVerifying, nil
		return true
	})
}

// OnInstalling records that the verified download is being installed. The
// state shown stays StateVerifying. A late event is dropped unless the updater
// is installing right now.
func (c *Center) OnInstalling() {
	if !c.stepIs(StageInstall) {
		return
	}
	c.mutateIf(func(s *Status) bool {
		if s.State != StateDownloading && s.State != StateVerifying {
			return false
		}
		changed := s.State != StateVerifying
		s.State, s.Progress = StateVerifying, nil
		c.installing = true
		return changed
	})
}

// OnError records the updater's error event: the stage a failed download
// reports, matched to the failure by its message.
func (c *Center) OnError(stage, message string) {
	select {
	case c.errors <- updaterError{stage, message}:
	default:
	}
}

// updaterError is one error event of the updater.
type updaterError struct{ stage, message string }

// stepIs reports whether the updater is in one of the steps right now.
func (c *Center) stepIs(steps ...string) bool {
	return c.cfg.Enabled && slices.Contains(steps, c.cfg.Updater.Step())
}

// finishCheck stores a check's outcome. A failed check returns to the state it
// started from; a silent one records no Failure.
func (c *Center) finishCheck(release *Release, err error, silent bool, from State) {
	if err != nil {
		if silent {
			c.mutateIf(func(s *Status) bool { s.State = from; return true })
			return
		}
		c.fail(StageCheck, err, from)
		return
	}
	c.mutateIf(func(s *Status) bool {
		s.LastCheckedAt = c.cfg.Clock.Now()
		s.Release = release
		s.State = StateUpToDate
		if release != nil {
			s.State = StateAvailable
		}
		return true
	})
}

// finishDownload stores a download's outcome.
func (c *Center) finishDownload(err error) {
	if err != nil {
		c.fail(c.downloadStage(err), err, StateAvailable)
		return
	}
	c.mutateIf(func(s *Status) bool {
		s.State, s.Progress = StateReady, nil
		return true
	})
}

// downloadStage names the stage a failing download was in: the stage of the
// updater's error event for this error when it arrives within stageWait, else
// the last step the Center saw.
func (c *Center) downloadStage(err error) string {
	timeout := c.cfg.Clock.After(stageWait)
	for {
		select {
		case event := <-c.errors:
			if event.message == err.Error() {
				return event.stage
			}
		case <-timeout:
			return c.seenStage()
		}
	}
}

// seenStage is the stage the last verifying or installing event reached.
func (c *Center) seenStage() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	switch {
	case c.installing:
		return StageInstall
	case c.status.State == StateVerifying:
		return StageVerify
	}
	return StageDownload
}

// fail records a failure and moves to the given state.
func (c *Center) fail(stage string, err error, to State) {
	c.mutateIf(func(s *Status) bool {
		c.failures++
		s.Failure = &Failure{Seq: c.failures, Stage: stage, Message: err.Error()}
		s.Progress = nil
		s.State = to
		return true
	})
}

// mutateIf applies fn under the lock and notifies when it reports a change.
func (c *Center) mutateIf(fn func(*Status) bool) bool {
	c.mu.Lock()
	changed := fn(&c.status)
	c.mu.Unlock()
	if changed {
		c.notify()
	}
	return changed
}

// notify tells the owner the snapshot changed.
func (c *Center) notify() {
	if c.cfg.Notify != nil {
		c.cfg.Notify()
	}
}

// run starts a command's work on its own goroutine.
func (c *Center) run(work func()) {
	c.wg.Add(1)
	go func() {
		defer c.wg.Done()
		work()
	}()
}

// clone copies the snapshot so callers never share its pointers.
func (s Status) clone() Status {
	if s.Release != nil {
		release := *s.Release
		s.Release = &release
	}
	if s.Progress != nil {
		progress := *s.Progress
		s.Progress = &progress
	}
	if s.Failure != nil {
		failure := *s.Failure
		s.Failure = &failure
	}
	return s
}

// systemClock is the Clock backed by the time package.
type systemClock struct{}

// Now returns the current time.
func (systemClock) Now() time.Time { return time.Now() }

// After returns time.After.
func (systemClock) After(d time.Duration) <-chan time.Time { return time.After(d) }
