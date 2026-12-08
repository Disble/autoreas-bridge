package updates

import (
	"context"
	"testing"
	"time"
)

// runAuto starts RunAutoCheck and returns a stop function that waits for it to return.
func runAuto(t *testing.T, r *rig, enabled func() bool) (stop func()) {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		r.center.RunAutoCheck(ctx, enabled)
	}()
	return func() { cancel(); recv(t, done) }
}

func TestAutoCheckSchedule(t *testing.T) {
	r := newRig(found)
	stop := runAuto(t, r, func() bool { return true })
	if d := recv(t, r.clock.delays); d != time.Minute {
		t.Fatalf("first delay = %v", d)
	}
	send(t, r.clock.ticks, t0)
	if d := recv(t, r.clock.delays); d != 24*time.Hour {
		t.Fatalf("next delay = %v", d)
	}
	if got := r.settle(); got.State != StateAvailable || r.updater.checks.Load() != 1 {
		t.Fatalf("status = %+v, checks %d", got, r.updater.checks.Load())
	}
	stop()
}

func TestAutoCheckSkips(t *testing.T) {
	tests := []struct {
		name    string
		enabled bool
		state   State
	}{
		{"setting off", false, StateIdle},
		{"update ready", true, StateReady},
		{"download running", true, StateDownloading},
		{"check running", true, StateChecking},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(found)
			r.center.status.State = tc.state
			stop := runAuto(t, r, func() bool { return tc.enabled })
			recv(t, r.clock.delays)
			send(t, r.clock.ticks, t0)
			recv(t, r.clock.delays)
			r.settle()
			stop()
			if r.updater.checks.Load() != 0 || r.center.Status().State != tc.state {
				t.Fatalf("checks %d, state %s", r.updater.checks.Load(), r.center.Status().State)
			}
		})
	}
}

func TestAutoCheckFailureIsSilent(t *testing.T) {
	r := newRig(nil)
	r.updater.checkErr = errBoom
	stop := runAuto(t, r, func() bool { return true })
	recv(t, r.clock.delays)
	send(t, r.clock.ticks, t0)
	recv(t, r.clock.delays)
	got := r.settle()
	stop()
	if got.State != StateIdle || got.Failure != nil || r.updater.checks.Load() != 1 {
		t.Fatalf("status = %+v", got)
	}
}

func TestAutoCheckSilentFailureKeepsKnownRelease(t *testing.T) {
	r := newRig(found)
	r.toAvailable()
	r.updater.checkErr = errBoom
	stop := runAuto(t, r, func() bool { return true })
	recv(t, r.clock.delays)
	send(t, r.clock.ticks, t0)
	recv(t, r.clock.delays)
	got := r.settle()
	stop()
	if got.State != StateAvailable || got.Failure != nil {
		t.Fatalf("status = %+v", got)
	}
}

func TestAutoCheckReturnsWhenDisabled(t *testing.T) {
	c := New(Config{Version: "dev"})
	done := make(chan struct{})
	go func() { c.RunAutoCheck(context.Background(), func() bool { return true }); close(done) }()
	recv(t, done)
}

func TestAutoCheckStopsWithItsContext(t *testing.T) {
	r := newRig(found)
	stop := runAuto(t, r, func() bool { return true })
	recv(t, r.clock.delays)
	stop()
	if r.updater.checks.Load() != 0 {
		t.Fatal("a stopped schedule must not check")
	}
}
