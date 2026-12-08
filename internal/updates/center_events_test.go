package updates

import (
	"testing"
	"time"
)

func TestDownloadFailureStepsBackWithStage(t *testing.T) {
	tests := []struct {
		name  string
		emit  func(c *Center)
		stage string
	}{
		{"error event during download", func(c *Center) { c.OnError(StageDownload, "boom") }, StageDownload},
		{"error event during verify", func(c *Center) { c.OnError(StageVerify, "boom") }, StageVerify},
		{"install error before the installing event", func(c *Center) { c.OnError(StageInstall, "boom") }, StageInstall},
		{"error events of other failures are skipped", func(c *Center) {
			c.OnError(StageInstall, "other")
			c.OnError(StageVerify, "boom")
		}, StageVerify},
		{"four events are kept", func(c *Center) {
			for range 3 {
				c.OnError(StageInstall, "other")
			}
			c.OnError(StageVerify, "boom")
		}, StageVerify},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(found)
			r.toAvailable()
			r.updater.downloadErr = errBoom
			r.updater.onDownload = func() { tc.emit(r.center) }
			r.center.Download()
			got := r.settle()
			if got.State != StateAvailable || got.Progress != nil || *got.Failure != (Failure{1, tc.stage, "boom"}) {
				t.Fatalf("status = %+v failure %+v", got, got.Failure)
			}
		})
	}
}

func TestDownloadFailureWithoutAnErrorEventUsesTheLastStepSeen(t *testing.T) {
	tests := []struct {
		name  string
		steps func(r *rig)
		stage string
	}{
		{"downloading", func(*rig) {}, StageDownload},
		{"verifying", func(r *rig) { r.updater.setStep(StageVerify); r.center.OnVerifying() }, StageVerify},
		{"installing", func(r *rig) { r.updater.setStep(StageInstall); r.center.OnInstalling() }, StageInstall},
		{"installing after verifying", func(r *rig) {
			r.updater.setStep(StageVerify)
			r.center.OnVerifying()
			r.updater.setStep(StageInstall)
			r.center.OnInstalling()
		}, StageInstall},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(found)
			r.toAvailable()
			free := r.held()
			r.updater.downloadErr = errBoom
			r.updater.onDownload = nil
			r.center.Download()
			recv(t, r.updater.entered)
			tc.steps(r)
			free()
			if d := recv(t, r.clock.delays); d <= 0 || d > time.Second {
				t.Fatalf("waited %v for the error event", d)
			}
			send(t, r.clock.ticks, t0)
			if got := r.settle(); got.Failure.Stage != tc.stage || got.State != StateAvailable {
				t.Fatalf("status = %+v failure %+v", got, got.Failure)
			}
		})
	}
}

func TestLateEventsOfAnEarlierAttemptCannotMoveARetry(t *testing.T) {
	r := newRig(found)
	r.toAvailable()
	r.updater.downloadErr = errBoom
	r.center.Download()
	r.settle()
	r.updater.downloadErr = nil
	free := r.held()
	r.center.Download()
	recv(t, r.updater.entered)
	r.updater.setStep(StageDownload)
	r.center.OnProgress(7, 10)
	r.center.OnVerifying()
	r.center.OnInstalling()
	if got := r.center.Status(); got.State != StateDownloading || got.Progress.Written != 7 {
		t.Fatalf("stale events moved the retry: %+v", got)
	}
	free()
	r.settle()
}

func TestEventsFromAnotherStepAreDropped(t *testing.T) {
	tests := []struct {
		name  string
		step  string
		event func(c *Center)
		want  State
	}{
		{"progress while verifying", StageVerify, func(c *Center) { c.OnProgress(5, 10) }, StateDownloading},
		{"progress while idle", "", func(c *Center) { c.OnProgress(5, 10) }, StateDownloading},
		{"verifying while downloading", StageDownload, func(c *Center) { c.OnVerifying() }, StateDownloading},
		{"verifying while idle", "", func(c *Center) { c.OnVerifying() }, StateDownloading},
		{"installing while downloading", StageDownload, func(c *Center) { c.OnInstalling() }, StateDownloading},
		{"installing while verifying", StageVerify, func(c *Center) { c.OnInstalling() }, StateDownloading},
		{"verifying while installing", StageInstall, func(c *Center) { c.OnVerifying() }, StateVerifying},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(found)
			r.toAvailable()
			r.held()
			r.center.Download()
			recv(t, r.updater.entered)
			r.updater.setStep(tc.step)
			tc.event(r.center)
			got := r.center.Status()
			if got.State != tc.want || (tc.want == StateDownloading && got.Progress.Written != 0) {
				t.Fatalf("status = %+v", got)
			}
		})
	}
}

func TestFailedCheckReturnsToWhereItStarted(t *testing.T) {
	tests := []struct {
		name   string
		from   *Release
		silent bool
		want   State
	}{
		{"idle", nil, false, StateIdle},
		{"idle silent", nil, true, StateIdle},
		{"up to date", nil, false, StateUpToDate},
		{"up to date silent", nil, true, StateUpToDate},
		{"available", found, false, StateAvailable},
		{"available silent", found, true, StateAvailable},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(tc.from)
			if tc.want != StateIdle {
				r.toAvailable()
			}
			r.updater.checkErr = errBoom
			r.center.check(tc.silent)
			got := r.settle()
			if got.State != tc.want || (got.Failure != nil) == tc.silent {
				t.Fatalf("status = %+v", got)
			}
		})
	}
}

func TestErrorEventsOfAnEarlierAttemptAreDiscarded(t *testing.T) {
	r := newRig(found)
	r.toAvailable()
	r.center.OnError(StageInstall, "boom")
	r.updater.downloadErr = errBoom
	r.updater.onDownload = nil
	r.center.Download()
	recv(t, r.clock.delays)
	send(t, r.clock.ticks, t0)
	if got := r.settle(); got.Failure.Stage != StageDownload {
		t.Fatalf("a stale error event named the stage: %+v", got.Failure)
	}
}

func TestDisabledCenterIgnoresUpdaterEvents(t *testing.T) {
	c := New(Config{Version: "dev"})
	c.OnProgress(1, 2)
	c.OnVerifying()
	c.OnInstalling()
	if got := c.Status(); got.State != StateIdle || got.Progress != nil {
		t.Fatalf("status = %+v", got)
	}
}
