package desktop

import (
	"context"
	"errors"
	"testing"
)

// ctxRecordingServer records the state of the context Shutdown receives.
type ctxRecordingServer struct {
	stubAppHTTPServer
	shutdownCalled bool
	shutdownCtxErr error
}

// Shutdown records whether the drain context was already cancelled.
func (s *ctxRecordingServer) Shutdown(ctx context.Context) error {
	s.shutdownCalled = true
	s.shutdownCtxErr = ctx.Err()
	return nil
}

// shellTestContextKey marks a context as one Wails handed over, not a bare background.
type shellTestContextKey struct{}

func TestServiceShutdownDrainsOnAContextWailsAlreadyCancelled(t *testing.T) {
	t.Parallel()

	startup, cancel := context.WithCancel(context.Background())
	cancel()
	server := &ctxRecordingServer{}
	app := &App{ctx: startup, httpServer: server}

	if err := (&appLifecycle{app: app}).ServiceShutdown(); err != nil {
		t.Fatalf("ServiceShutdown() = %v", err)
	}
	if !server.shutdownCalled || server.shutdownCtxErr != nil {
		t.Fatalf("HTTP server shutdown called=%v ctx err=%v, want a live drain context", server.shutdownCalled, server.shutdownCtxErr)
	}
}

func TestServiceShutdownBeforeStartupIsSafe(t *testing.T) {
	t.Parallel()

	server := &ctxRecordingServer{}
	app := &App{httpServer: server}

	if err := (&appLifecycle{app: app}).ServiceShutdown(); err != nil {
		t.Fatalf("ServiceShutdown() = %v", err)
	}
	if !server.shutdownCalled {
		t.Fatal("expected shutdown to stop the HTTP server even without a startup context")
	}
}

// TestRuntimeDefaultsDoNothingBeforeWailsExists covers the default seams while no Wails application
// exists, as before Run and in every test: they neither panic nor report a selection.
func TestRuntimeDefaultsDoNothingBeforeWailsExists(t *testing.T) {
	t.Parallel()

	app := NewApp()
	ctx := context.WithValue(context.Background(), shellTestContextKey{}, true)

	defaultObservabilityEmit(ctx, "bridge.readiness", ModuleReadiness{Module: "shell", State: "ready"})
	app.hideWindow(ctx)
	app.showWindow(ctx)
	app.unminimiseWindow(ctx)
	app.quitApp(ctx)
	app.openURL(ctx, "https://example.org")

	if err := app.copyText(ctx, "x"); !errors.Is(err, errClipboardUnavailable) {
		t.Fatalf("copyText() = %v, want %v", err, errClipboardUnavailable)
	}
	pickers := map[string]func() (string, error){
		"pickFolder": func() (string, error) { return app.pickFolder(ctx, "Folder") },
		"pickFile":   func() (string, error) { return app.pickFile(ctx, "Cover") },
		"pickBundle": func() (string, error) { return app.pickBundle(ctx, "Import") },
		"saveFile":   func() (string, error) { return app.saveFile(ctx, "Export", "backup.zip") },
	}
	for name, pick := range pickers {
		if path, err := pick(); path != "" || err != nil {
			t.Errorf("%s() = (%q, %v), want no selection", name, path, err)
		}
	}
	if _, ok := mainWindow(); ok {
		t.Fatal("expected no main window before Wails exists")
	}
}
