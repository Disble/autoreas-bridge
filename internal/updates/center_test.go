package updates

import (
	"context"
	"testing"
	"time"
)

func TestCheckOutcomes(t *testing.T) {
	tests := []struct {
		name      string
		release   *Release
		err       error
		wantState State
		wantFail  bool
		wantRel   bool
		wantStamp bool
	}{
		{"newer release", found, nil, StateAvailable, false, true, true},
		{"up to date", nil, nil, StateUpToDate, false, false, true},
		{"failure steps back to idle", nil, errBoom, StateIdle, true, false, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(tc.release)
			r.updater.checkErr = tc.err
			r.center.Check()
			got := r.settle()
			if got.State != tc.wantState || (got.Failure != nil) != tc.wantFail || (got.Release != nil) != tc.wantRel || got.LastCheckedAt.IsZero() == tc.wantStamp {
				t.Fatalf("status = %+v", got)
			}
			if tc.wantFail && *got.Failure != (Failure{Seq: 1, Stage: StageCheck, Message: "boom"}) {
				t.Fatalf("failure = %+v", got.Failure)
			}
			if tc.wantStamp && !got.LastCheckedAt.Equal(t0) {
				t.Fatalf("LastCheckedAt = %v", got.LastCheckedAt)
			}
		})
	}
}

func TestFailedRecheckKeepsKnownRelease(t *testing.T) {
	r := newRig(found)
	r.toAvailable()
	r.updater.checkErr = errBoom
	r.center.Check()
	if got := r.settle(); got.State != StateAvailable || got.Release == nil || got.Failure == nil {
		t.Fatalf("status = %+v", got)
	}
}

func TestIgnoredCommandsStartNothing(t *testing.T) {
	tests := []struct {
		name string
		prep func(r *rig)
		act  func(c *Center)
	}{
		{"disabled check", func(r *rig) { r.center = New(Config{Version: "dev"}) }, func(c *Center) { c.Check() }},
		{"disabled download", func(r *rig) { r.center = disabledAt(StateAvailable) }, func(c *Center) { c.Download() }},
		{"disabled restart", func(r *rig) { r.center = disabledAt(StateReady) }, func(c *Center) { c.Restart() }},
		{"download available without release", func(r *rig) { r.center.status.State = StateAvailable }, func(c *Center) { c.Download() }},
		{"download without release", func(*rig) {}, func(c *Center) { c.Download() }},
		{"restart before ready", func(r *rig) { r.toAvailable() }, func(c *Center) { c.Restart() }},
		{"check while checking", func(r *rig) { r.center.status.State = StateChecking }, func(c *Center) { c.Check() }},
		{"check while downloading", func(r *rig) { r.center.status.State = StateDownloading }, func(c *Center) { c.Check() }},
		{"check while verifying", func(r *rig) { r.center.status.State = StateVerifying }, func(c *Center) { c.Check() }},
		{"check while ready", func(r *rig) { r.center.status.State = StateReady }, func(c *Center) { c.Check() }},
		{"download while downloading", func(r *rig) { r.center.status.Release, r.center.status.State = found, StateDownloading }, func(c *Center) { c.Download() }},
		{"download when up to date", func(r *rig) { r.center.status.Release, r.center.status.State = found, StateUpToDate }, func(c *Center) { c.Download() }},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(found)
			tc.prep(r)
			before, notices := r.center.Status(), r.notices.Load()
			checks := r.updater.checks.Load()
			tc.act(r.center)
			after := r.settle()
			if after.State != before.State || r.notices.Load() != notices {
				t.Fatalf("state %s -> %s, notices %d -> %d", before.State, after.State, notices, r.notices.Load())
			}
			if r.updater.checks.Load() != checks || r.updater.downloads.Load() != 0 || r.updater.restarts.Load() != 0 {
				t.Fatal("an ignored command reached the updater")
			}
		})
	}
}

func TestDownloadFlow(t *testing.T) {
	r := newRig(found)
	r.toAvailable()
	free := r.held()
	r.center.Download()
	recv(t, r.updater.entered)
	if got := r.center.Status(); got.State != StateDownloading || *got.Progress != (Progress{Total: 1000}) {
		t.Fatalf("downloading = %+v", got)
	}
	r.updater.setStep(StageDownload)
	r.center.OnProgress(400, 900)
	if got := r.center.Status(); *got.Progress != (Progress{400, 900}) {
		t.Fatalf("progress = %+v", got.Progress)
	}
	r.center.OnProgress(500, 0)
	if got := r.center.Status(); *got.Progress != (Progress{500, 900}) {
		t.Fatalf("zero total must keep 900, got %+v", got.Progress)
	}
	r.center.OnProgress(600, 1)
	if got := r.center.Status(); *got.Progress != (Progress{600, 1}) {
		t.Fatalf("a reported total must replace the kept one, got %+v", got.Progress)
	}
	r.updater.setStep(StageVerify)
	r.center.OnVerifying()
	if got := r.center.Status(); got.State != StateVerifying || got.Progress != nil {
		t.Fatalf("verifying = %+v", got)
	}
	free()
	if got := r.settle(); got.State != StateReady || got.Progress != nil || got.Release == nil {
		t.Fatalf("ready = %+v", got)
	}
}

func TestFailureSeqGrows(t *testing.T) {
	r := newRig(found)
	r.toAvailable()
	r.updater.downloadErr = errBoom
	for want := 1; want <= 2; want++ {
		r.center.Download()
		if got := r.settle(); got.Failure.Seq != want || got.State != StateAvailable {
			t.Fatalf("round %d: %+v", want, got.Failure)
		}
	}
}

func TestInstallingShowsAsVerifyingFromAnyEarlierStep(t *testing.T) {
	r := newRig(found)
	r.toAvailable()
	r.held()
	r.center.Download()
	recv(t, r.updater.entered)
	r.updater.setStep(StageInstall)
	r.center.OnInstalling()
	n := r.notices.Load()
	r.center.OnInstalling()
	if got := r.center.Status(); got.State != StateVerifying || got.Progress != nil || r.notices.Load() != n {
		t.Fatalf("status = %+v, repeated notice %d -> %d", got, n, r.notices.Load())
	}
}

func TestEventsOutsideADownloadChangeNothing(t *testing.T) {
	for _, state := range []State{StateIdle, StateChecking, StateUpToDate, StateAvailable, StateReady} {
		r := newRig(found)
		r.center.status.State = state
		for _, step := range []string{StageDownload, StageVerify, StageInstall} {
			r.updater.setStep(step)
			r.center.OnProgress(5, 10)
			r.center.OnVerifying()
			r.center.OnInstalling()
		}
		if got := r.center.Status(); got.State != state || got.Progress != nil || r.notices.Load() != 0 {
			t.Fatalf("%s: status %+v, notices %d", state, got, r.notices.Load())
		}
	}
}

func TestRestart(t *testing.T) {
	tests := []struct {
		name    string
		err     error
		wantErr bool
	}{{"started", nil, false}, {"failed", errBoom, true}}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(found)
			r.center.status.Release, r.center.status.State = found, StateReady
			r.updater.restartErr = tc.err
			r.center.Restart()
			got := r.settle()
			if r.updater.restarts.Load() != 1 || got.State != StateReady || (got.Failure != nil) != tc.wantErr {
				t.Fatalf("restarts %d, status %+v", r.updater.restarts.Load(), got)
			}
			if tc.wantErr && *got.Failure != (Failure{1, StageInstall, "boom"}) {
				t.Fatalf("failure = %+v", got.Failure)
			}
		})
	}
}

func TestSecondRestartWhileRestartingIsIgnored(t *testing.T) {
	r := newRig(found)
	r.center.status.Release, r.center.status.State = found, StateReady
	free := r.held()
	r.center.Restart()
	recv(t, r.updater.entered)
	r.center.Restart()
	free()
	r.settle()
	if r.updater.restarts.Load() != 1 {
		t.Fatalf("restarts = %d", r.updater.restarts.Load())
	}
	r.center.Restart()
	if r.settle(); r.updater.restarts.Load() != 2 {
		t.Fatal("a failed or finished restart must allow another")
	}
}

func TestProgressNotificationsAreThrottled(t *testing.T) {
	r := newRig(found)
	r.toAvailable()
	r.held()
	r.center.Download()
	recv(t, r.updater.entered)
	r.updater.setStep(StageDownload)
	base := r.notices.Load()
	steps := []struct {
		advance time.Duration
		notices int32
	}{{0, 1}, {249 * time.Millisecond, 1}, {time.Millisecond, 2}, {250 * time.Millisecond, 3}}
	for i, step := range steps {
		r.clock.advance(step.advance)
		r.center.OnProgress(int64(i), 1000)
		if got := r.notices.Load() - base; got != step.notices {
			t.Fatalf("step %d: %d notices, want %d", i, got, step.notices)
		}
	}
	if got := r.center.Status().Progress.Written; got != 3 {
		t.Fatalf("throttled updates must still be stored, Written = %d", got)
	}
}

func TestEveryStateChangeNotifies(t *testing.T) {
	r := newRig(found)
	steps := []struct {
		act  func()
		want int32
	}{
		{func() { r.center.Check(); r.settle() }, 2},    // checking, available
		{func() { r.center.Download(); r.settle() }, 2}, // downloading, ready
	}
	for i, step := range steps {
		before := r.notices.Load()
		step.act()
		if got := r.notices.Load() - before; got != step.want {
			t.Fatalf("step %d: %d notices, want %d", i, got, step.want)
		}
	}
}

func TestStatusIsACopy(t *testing.T) {
	r := newRig(found)
	r.center.status.Release = &Release{Version: "1"}
	r.center.status.Progress = &Progress{Written: 1}
	r.center.status.Failure = &Failure{Seq: 1}
	got := r.center.Status()
	got.Release.Version, got.Progress.Written, got.Failure.Seq = "x", 9, 9
	if again := r.center.Status(); again.Release.Version != "1" || again.Progress.Written != 1 || again.Failure.Seq != 1 {
		t.Fatalf("snapshot was shared: %+v", again)
	}
}

func TestCheckUsesTheConfiguredContext(t *testing.T) {
	seen := make(chan any, 1)
	c := New(Config{Enabled: true, Context: context.WithValue(context.Background(), ctxKey{}, "ctx"), Updater: ctxUpdater{seen}})
	c.Check()
	c.wg.Wait()
	if got := recv(t, seen); got != "ctx" {
		t.Fatalf("updater context value = %v", got)
	}
}

func TestNewWithoutNotifyOrClockWorks(t *testing.T) {
	c := New(Config{Enabled: true, Version: "1", Updater: &fakeUpdater{}})
	c.Check()
	c.wg.Wait()
	if c.Status().State != StateUpToDate || c.Status().LastCheckedAt.IsZero() {
		t.Fatalf("status = %+v", c.Status())
	}
}
