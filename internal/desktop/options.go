package desktop

import (
	"embed"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// singleInstanceLockID identifies the running bridge instance so a second
// launch hands off to it instead of starting another window and tray icon.
const singleInstanceLockID = "autoreas-bridge-single-instance"

// mainWindowName names the bridge's only window, so the runtime seams in
// app_defaults.go can find it through the Wails window manager.
const mainWindowName = "main"

// ShellOptions holds what Run hands to Wails: the application options and the
// options of the main window, which Wails v3 creates separately.
type ShellOptions struct {
	App    application.Options
	Window application.WebviewWindowOptions
}

// Options assembles the Wails options for the bridge app. Everything the
// options refer to -- startup, shutdown, the second-instance handler, the lock
// id -- is unexported and lives in this package.
func Options(assets embed.FS) ShellOptions {
	return buildAppOptions(NewApp(), assets)
}

// buildAppOptions assembles the Wails options for the bridge app.
func buildAppOptions(app *App, assets embed.FS) ShellOptions {
	return ShellOptions{
		App: application.Options{
			Name: "Autoreas Bridge",
			// The App is the bound service; its startup and shutdown run as a
			// second service with no bindings (shell.go, appLifecycle).
			Services: []application.Service{
				application.NewService(app),
				application.NewService(&appLifecycle{app: app}),
			},
			Assets: application.AssetOptions{
				Handler:    application.AssetFileServerFS(assets),
				Middleware: assetServerMiddleware(app.getenv(), app.assetRetryDelay),
			},
			SingleInstance: &application.SingleInstanceOptions{
				UniqueID:               singleInstanceLockIDFor(app.getenv()),
				OnSecondInstanceLaunch: app.onSecondInstanceLaunch,
			},
			// Coded failures travel as the call error's JSON cause; every other
			// error keeps Wails' default (ADR-032 §2, app_readiness.go).
			MarshalError: marshalBindingError,
		},
		Window: application.WebviewWindowOptions{
			Name:             mainWindowName,
			Title:            "Autoreas Bridge",
			Width:            1024,
			Height:           768,
			BackgroundColour: application.NewRGB(27, 38, 54),
			// The window opens from the tray; closing it hides it (hideOnClose).
			Hidden: true,
		},
	}
}
