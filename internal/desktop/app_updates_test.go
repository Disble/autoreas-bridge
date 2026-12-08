package desktop

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/updater"

	"autoreas-bridge/internal/lifecycle"
	"autoreas-bridge/internal/settings"
	"autoreas-bridge/internal/updates"
)

// stubUpdater is an updates.Updater that finds one release, reports each call
// on calls and then waits for a value on gate when gate is set.
type stubUpdater struct {
	calls chan string
	gate  chan struct{}
	phase *atomic.Value
}

// Step reports the scripted download step.
func (s stubUpdater) Step() string {
	step, _ := s.phase.Load().(string)
	return step
}

// step reports the call and waits for the test to let it finish.
func (s stubUpdater) step(name string) {
	s.calls <- name
	if s.gate != nil {
		<-s.gate
	}
}

// Check finds a release.
func (s stubUpdater) Check(context.Context) (*updates.Release, error) {
	s.step("check")
	return &updates.Release{Version: "2.0.0", Notes: "n", Size: 10}, nil
}

// DownloadAndInstall succeeds.
func (s stubUpdater) DownloadAndInstall(context.Context) error { s.step("download"); return nil }

// Restart succeeds.
func (s stubUpdater) Restart(context.Context) error { s.step("restart"); return nil }

// updatesApp is an App whose update center runs over a stub updater held by gate.
func updatesApp() (*App, stubUpdater) {
	stub := stubUpdater{calls: make(chan string, 4), gate: make(chan struct{}), phase: &atomic.Value{}}
	app := &App{ctx: context.Background()}
	app.updatesCenter = updates.New(updates.Config{Enabled: true, Version: "1.0.0", Updater: stub, Notify: app.emitUpdatesChanged})
	return app, stub
}

// recvWithin receives from ch or fails the test after a few seconds.
func recvWithin[T any](t *testing.T, ch <-chan T) T {
	t.Helper()
	select {
	case v := <-ch:
		return v
	case <-time.After(5 * time.Second):
		t.Fatal("timed out waiting to receive")
		panic("unreachable")
	}
}

// sendWithin signals the stub to finish its call or fails the test after a few seconds.
func sendWithin(t *testing.T, ch chan<- struct{}) {
	t.Helper()
	select {
	case ch <- struct{}{}:
	case <-time.After(5 * time.Second):
		t.Fatal("timed out waiting to send")
	}
}

// waitForState blocks until the center reports state.
func waitForState(t *testing.T, app *App, state updates.State) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for app.updatesCenter.Status().State != state {
		if time.Now().After(deadline) {
			t.Fatalf("state %s never reached, at %s", state, app.updatesCenter.Status().State)
		}
		time.Sleep(time.Millisecond)
	}
}

func TestUpdateBindingsGoThroughTheShellHandle(t *testing.T) {
	app, stub := updatesApp()
	status, err := app.GetUpdateStatus()
	if err != nil || !status.Enabled || status.CurrentVersion != "1.0.0" || status.State != "idle" {
		t.Fatalf("GetUpdateStatus = %+v, %v", status, err)
	}
	if status, _ = app.CheckForUpdates(); status.State != "checking" || recvWithin(t, stub.calls) != "check" {
		t.Fatalf("CheckForUpdates = %+v", status)
	}
	sendWithin(t, stub.gate)
	waitForState(t, app, updates.StateAvailable)
	if status, _ = app.DownloadUpdate(); status.State != "downloading" || recvWithin(t, stub.calls) != "download" {
		t.Fatalf("DownloadUpdate = %+v", status)
	}
	sendWithin(t, stub.gate)
	waitForState(t, app, updates.StateReady)
	if err := app.RestartToUpdate(); err != nil || recvWithin(t, stub.calls) != "restart" {
		t.Fatalf("RestartToUpdate = %v", err)
	}
	sendWithin(t, stub.gate)
}

func TestDisabledBuildsReportTheRunningVersion(t *testing.T) {
	app := &App{ctx: context.Background()}
	status, err := app.GetUpdateStatus()
	if err != nil || status.Enabled || status.CurrentVersion != bridgeVersion || status.State != "idle" {
		t.Fatalf("GetUpdateStatus = %+v, %v", status, err)
	}
	if status, _ = app.CheckForUpdates(); status.State != "idle" {
		t.Fatalf("a disabled center must ignore a check, got %+v", status)
	}
}

func TestToUpdateStatusSerializesEveryField(t *testing.T) {
	checked := time.Date(2026, 12, 1, 10, 0, 0, 0, time.FixedZone("x", 3600))
	full := toUpdateStatus(updates.Status{
		Enabled: true, CurrentVersion: "1.0.0", State: updates.StateDownloading, LastCheckedAt: checked,
		Release:  &updates.Release{Version: "2.0.0", Notes: "n", PublishedAt: checked, Size: 7},
		Progress: &updates.Progress{Written: 3, Total: 7},
		Failure:  &updates.Failure{Seq: 2, Stage: "verify", Message: "bad"},
	})
	want := UpdateStatus{
		Enabled: true, CurrentVersion: "1.0.0", State: "downloading", LastCheckedAt: "2026-12-01T09:00:00Z",
		Release:  &UpdateRelease{Version: "2.0.0", Notes: "n", PublishedAt: "2026-12-01T09:00:00Z", Size: 7},
		Progress: &UpdateProgress{Written: 3, Total: 7},
		Failure:  &UpdateFailure{Seq: 2, Stage: "verify", Message: "bad"},
	}
	if full.Release == nil || full.Progress == nil || full.Failure == nil ||
		full.LastCheckedAt != want.LastCheckedAt || *full.Release != *want.Release || *full.Progress != *want.Progress || *full.Failure != *want.Failure {
		t.Fatalf("status = %+v", full)
	}
	empty := toUpdateStatus(updates.Status{State: updates.StateIdle})
	if empty.LastCheckedAt != "" || empty.Release != nil || empty.Progress != nil || empty.Failure != nil {
		t.Fatalf("empty status = %+v", empty)
	}
}

func TestTrayUpdateItemOpensTheTabBeforeChecking(t *testing.T) {
	app, stub := updatesApp()
	var order []string
	app.unminimiseWindow = func(context.Context) { order = append(order, "unminimise") }
	app.showWindow = func(context.Context) { order = append(order, "show") }
	app.emitFn = func(_ context.Context, name string, data ...any) {
		if name == notificationNavigateEventName {
			order = append(order, "navigate:"+data[0].(string))
		}
	}
	app.openUpdatesTab()
	if got := recvWithin(t, stub.calls); got != "check" {
		t.Fatalf("tray did not start a check, got %q", got)
	}
	sendWithin(t, stub.gate)
	want := []string{"unminimise", "show", "navigate:/settings?tab=updates"}
	if len(order) < len(want) || order[0] != want[0] || order[1] != want[1] || order[2] != want[2] {
		t.Fatalf("order = %v, want prefix %v", order, want)
	}
}

func TestEveryUpdateChangeEmitsUpdatesChanged(t *testing.T) {
	app, stub := updatesApp()
	events := make(chan string, 8)
	app.emitFn = func(_ context.Context, name string, data ...any) {
		if len(data) != 0 {
			t.Errorf("%s carried a payload", name)
		}
		events <- name
	}
	app.updatesCenter.Check()
	recvWithin(t, stub.calls)
	sendWithin(t, stub.gate)
	if first, second := recvWithin(t, events), recvWithin(t, events); first != "updates.changed" || second != "updates.changed" {
		t.Fatalf("events = %q, %q", first, second)
	}
}

func TestUpdaterEventsReachTheCenter(t *testing.T) {
	app, stub := updatesApp()
	handlers := map[string]func(*application.CustomEvent){}
	subscribeUpdaterEvents(func(name string, cb func(*application.CustomEvent)) func() {
		handlers[name] = cb
		return func() {}
	}, app.updatesCenter)
	if len(handlers) != 4 {
		t.Fatalf("subscribed to %d events, want 4", len(handlers))
	}
	app.updatesCenter.Check()
	recvWithin(t, stub.calls)
	sendWithin(t, stub.gate)
	waitForState(t, app, updates.StateAvailable)
	app.updatesCenter.Download()
	recvWithin(t, stub.calls)

	stub.phase.Store(updates.StageDownload)
	handlers[updater.EventDownloadProgress](&application.CustomEvent{Data: "not a progress"})
	if got := app.updatesCenter.Status().Progress; got.Written != 0 {
		t.Fatalf("a foreign payload changed the progress: %+v", got)
	}
	handlers[updater.EventDownloadProgress](&application.CustomEvent{Data: updater.Progress{Written: 1, Total: 2}})
	if got := app.updatesCenter.Status().Progress; *got != (updates.Progress{Written: 1, Total: 2}) {
		t.Fatalf("progress = %+v", got)
	}
	stub.phase.Store(updates.StageVerify)
	handlers[updater.EventVerifying](&application.CustomEvent{})
	waitForState(t, app, updates.StateVerifying)
	stub.phase.Store(updates.StageInstall)
	handlers[updater.EventInstalling](&application.CustomEvent{})
	sendWithin(t, stub.gate)
	waitForState(t, app, updates.StateReady)
}

func TestAutoUpdateCheckBindingsFollowTheSettingsModule(t *testing.T) {
	t.Parallel()
	bindings := []struct {
		name string
		call func(*App) (bool, error)
	}{
		{"GetAutoUpdateCheckEnabled", func(a *App) (bool, error) { _, err := a.GetAutoUpdateCheckEnabled(); return true, err }},
		{"SetAutoUpdateCheckEnabled", func(a *App) (bool, error) { return true, a.SetAutoUpdateCheckEnabled(false) }},
	}
	for _, binding := range bindings {
		assertStartingThenFailed(t, binding.name, settingsApp(t, lifecycle.StateStarting), moduleSettings, "settings is starting", binding.call)
	}
}

func TestAutoUpdateCheckPreferenceRoundTrips(t *testing.T) {
	app := withSettingsStore(&App{}, settings.NewSQLiteStore(openRuntimeBridgeDB(t)))
	for _, want := range []bool{true, false, true} {
		if err := app.SetAutoUpdateCheckEnabled(want); err != nil {
			t.Fatalf("SetAutoUpdateCheckEnabled(%v): %v", want, err)
		}
		if got, err := app.GetAutoUpdateCheckEnabled(); err != nil || got != want {
			t.Fatalf("GetAutoUpdateCheckEnabled = %v, %v; want %v", got, err, want)
		}
	}
}
