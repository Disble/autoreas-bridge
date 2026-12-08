package desktop

import (
	"context"
	"os"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// enableUpdates initializes the Wails updater for a Windows release build and
// returns the tray's update-check action, or nil when updates stay off.
func enableUpdates(wailsApp *application.App, version, goos string) func() {
	if !updatesEnabled(version, goos) {
		return nil
	}
	logger := wailsApp.Logger
	syncUninstallEntry(version, logger.Warn)

	cfg, err := newUpdaterConfig(version)
	if err == nil {
		err = wailsApp.Updater.Init(cfg)
	}
	if err != nil {
		logger.Error("updater: initialization failed", "error", err)
		return nil
	}
	// A click while a check or download still runs is ignored: a second
	// CheckAndInstall would close the running session's window.
	checkAndInstall := singleFlight(func() {
		if err := wailsApp.Updater.CheckAndInstall(context.Background()); err != nil {
			logger.Warn("updater: check and install failed", "error", err)
		}
	})
	return func() { go checkAndInstall() }
}

// syncUninstallEntry refreshes the uninstall entry of the running install.
func syncUninstallEntry(version string, warn func(msg string, args ...any)) {
	exe, err := os.Executable()
	if err != nil {
		warn("updater: resolve executable for the uninstall entry", "error", err)
		return
	}
	if _, err := refreshUninstallDisplayVersion(newUninstallEntry(), exe, version); err != nil {
		warn("updater: refresh the uninstall entry version", "error", err)
	}
}
