package desktop

import (
	"context"
	"embed"
	"runtime"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// Run builds the Wails application and its main window, then blocks until the
// application quits.
func Run(assets embed.FS) error {
	app := NewApp()
	shell := buildAppOptions(app, assets)
	wailsApp := application.New(shell.App)
	app.updatesCenter = newUpdatesCenter(wailsApp, bridgeVersion, runtime.GOOS, app.emitUpdatesChanged)
	if app.updatesCenter.Status().Enabled {
		app.checkForUpdates = app.openUpdatesTab
	}
	window := wailsApp.Window.NewWithOptions(shell.Window)
	window.RegisterHook(events.Common.WindowClosing, hideOnClose(func() { window.Hide() }))
	return wailsApp.Run()
}

// appLifecycle runs the App's startup and shutdown as a Wails service. It is a
// service of its own because every exported App method is a binding
// (tools/checkarchitecture, binding-uses-handle); Wails binds none of these
// lifecycle methods.
type appLifecycle struct {
	app *App
}

// ServiceStartup starts the bridge when Wails starts its services.
func (l *appLifecycle) ServiceStartup(ctx context.Context, _ application.ServiceOptions) error {
	l.app.startup(ctx)
	return nil
}

// ServiceShutdown stops the bridge when Wails stops its services. Wails cancels
// the startup context on shutdown, so the stop runs on a copy that keeps its
// values without the cancellation: the HTTP server and the event queues still
// drain.
func (l *appLifecycle) ServiceShutdown() error {
	parent := l.app.ctx
	if parent == nil {
		parent = context.Background()
	}
	l.app.shutdown(context.WithoutCancel(parent))
	return nil
}

// hideOnClose returns the close hook of the main window: the window hides and
// the app keeps running in the tray. Quit destroys the window without this hook.
func hideOnClose(hide func()) func(*application.WindowEvent) {
	return func(event *application.WindowEvent) {
		hide()
		event.Cancel()
	}
}
