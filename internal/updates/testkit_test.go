package updates

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

var errBoom = errors.New("boom")

// fakeUpdater is a scripted Updater. A non-nil gate holds the call until it receives a value.
type fakeUpdater struct {
	release                           *Release
	checkErr, downloadErr, restartErr error
	gate                              chan struct{}
	entered                           chan string
	checks, downloads, restarts       atomic.Int32
	// onDownload runs inside DownloadAndInstall, before it returns.
	onDownload func()
	step       atomic.Value
}

// setStep sets the download step the updater reports.
func (f *fakeUpdater) setStep(step string) { f.step.Store(step) }

// Step returns the scripted download step.
func (f *fakeUpdater) Step() string {
	step, _ := f.step.Load().(string)
	return step
}

// enter reports the call and waits on the gate.
func (f *fakeUpdater) enter(name string) {
	if f.entered != nil {
		f.entered <- name
	}
	if f.gate != nil {
		<-f.gate
	}
}

// Check counts the call and returns the scripted outcome.
func (f *fakeUpdater) Check(context.Context) (*Release, error) {
	f.checks.Add(1)
	f.enter("check")
	return f.release, f.checkErr
}

// DownloadAndInstall counts the call and returns the scripted outcome.
func (f *fakeUpdater) DownloadAndInstall(context.Context) error {
	f.downloads.Add(1)
	f.enter("download")
	if f.onDownload != nil {
		f.onDownload()
	}
	return f.downloadErr
}

// Restart counts the call and returns the scripted outcome.
func (f *fakeUpdater) Restart(context.Context) error {
	f.restarts.Add(1)
	f.enter("restart")
	return f.restartErr
}

// fakeClock is a manual Clock whose timers fire when the test sends on ticks.
type fakeClock struct {
	mu     sync.Mutex
	now    time.Time
	delays chan time.Duration
	ticks  chan time.Time
}

// Now returns the manual time.
func (c *fakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

// advance moves the manual time forward.
func (c *fakeClock) advance(d time.Duration) {
	c.mu.Lock()
	c.now = c.now.Add(d)
	c.mu.Unlock()
}

// After reports the requested delay and returns the channel the test fires.
func (c *fakeClock) After(d time.Duration) <-chan time.Time {
	c.delays <- d
	return c.ticks
}

// rig is a Center under test with its fakes.
type rig struct {
	center  *Center
	updater *fakeUpdater
	clock   *fakeClock
	notices atomic.Int32
}

var t0 = time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)

// newRig builds an enabled Center over a scripted updater that finds release.
func newRig(release *Release) *rig {
	r := &rig{
		updater: &fakeUpdater{release: release},
		clock:   &fakeClock{now: t0, delays: make(chan time.Duration, 4), ticks: make(chan time.Time)},
	}
	r.updater.onDownload = func() {
		if err := r.updater.downloadErr; err != nil {
			r.center.OnError(StageDownload, err.Error())
		}
	}
	r.center = New(Config{
		Enabled: true, Version: "1.0.0", Updater: r.updater, Clock: r.clock,
		Notify: func() { r.notices.Add(1) },
	})
	return r
}

// settle waits for every command the Center started.
func (r *rig) settle() Status {
	done := make(chan struct{})
	go func() { r.center.wg.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(waitLimit):
		panic("a Center command never finished")
	}
	return r.center.Status()
}

// toAvailable runs a check that finds the release.
func (r *rig) toAvailable() {
	r.center.Check()
	r.settle()
}

// held makes the updater block on its next call and returns the release function.
func (r *rig) held() (release func()) {
	r.updater.gate = make(chan struct{})
	r.updater.entered = make(chan string, 4)
	return func() { close(r.updater.gate) }
}

var found = &Release{Version: "1.2.0", Notes: "notes", PublishedAt: t0, Size: 1000}

// disabledAt is a disabled Center that holds a release in the given state.
func disabledAt(state State) *Center {
	c := New(Config{Version: "dev"})
	c.status.Release, c.status.State = found, state
	return c
}

// ctxKey keys the context value the test passes through the Center.
type ctxKey struct{}

// ctxUpdater reports the context value its Check receives.
type ctxUpdater struct{ seen chan any }

// Check reports the context value stored under ctxKey.
func (u ctxUpdater) Check(ctx context.Context) (*Release, error) {
	u.seen <- ctx.Value(ctxKey{})
	return nil, nil
}

// DownloadAndInstall is never called.
func (ctxUpdater) DownloadAndInstall(context.Context) error { return nil }

// Restart is never called.
func (ctxUpdater) Restart(context.Context) error { return nil }

// waitLimit bounds every wait on a channel, so a regression fails in seconds.
const waitLimit = 3 * time.Second

// recv receives from ch or fails the test after waitLimit.
func recv[T any](t *testing.T, ch <-chan T) T {
	t.Helper()
	select {
	case v := <-ch:
		return v
	case <-time.After(waitLimit):
		t.Fatal("timed out waiting to receive")
		panic("unreachable")
	}
}

// send sends v on ch or fails the test after waitLimit.
func send[T any](t *testing.T, ch chan<- T, v T) {
	t.Helper()
	select {
	case ch <- v:
	case <-time.After(waitLimit):
		t.Fatal("timed out waiting to send")
	}
}

// Step reports no download step.
func (ctxUpdater) Step() string { return "" }
