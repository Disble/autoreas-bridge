package desktop

import (
	"context"
	"os"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/updater"

	"autoreas-bridge/internal/updates"
)

// newUpdatesCenter builds the update center for the running build. A build that
// cannot update itself, or whose updater fails to initialize, gets a disabled
// center that still reports the running version. notify is called after every
// change of the center's snapshot.
func newUpdatesCenter(wailsApp *application.App, version, goos string, notify func()) *updates.Center {
	disabled := func() *updates.Center { return updates.New(updates.Config{Version: version, Notify: notify}) }
	if !updatesEnabled(version, goos) {
		return disabled()
	}
	logger := wailsApp.Logger
	syncUninstallEntry(version, logger.Warn)

	cfg, err := newUpdaterConfig(version)
	if err == nil {
		err = wailsApp.Updater.Init(cfg)
	}
	if err != nil {
		logger.Error("updater: initialization failed", "error", err)
		return disabled()
	}
	center := updates.New(updates.Config{Enabled: true, Version: version, Updater: wailsUpdater{wailsApp.Updater}, Notify: notify})
	subscribeUpdaterEvents(wailsApp.Event.On, center)
	return center
}

// wailsUpdater adapts the Wails updater to the port the update center drives.
type wailsUpdater struct {
	inner *updater.Updater
}

// Check looks for a newer release; nil means the build is up to date.
func (u wailsUpdater) Check(ctx context.Context) (*updates.Release, error) {
	release, err := u.inner.Check(ctx)
	if err != nil || release == nil {
		return nil, err
	}
	return &updates.Release{
		Version:     release.Version,
		Notes:       release.Notes,
		PublishedAt: release.PublishedAt,
		Size:        release.Artifact.Size,
	}, nil
}

// DownloadAndInstall downloads, verifies and stages the release Check found,
// and returns once the update is ready to restart into.
func (u wailsUpdater) DownloadAndInstall(ctx context.Context) error {
	return u.inner.DownloadAndInstall(ctx)
}

// Step names the download step the updater is in right now, or "" for none.
func (u wailsUpdater) Step() string {
	switch u.inner.State() {
	case updater.StateDownloading:
		return updates.StageDownload
	case updater.StateVerifying:
		return updates.StageVerify
	case updater.StateInstalling:
		return updates.StageInstall
	}
	return ""
}

// Restart starts the staged version and quits this one.
func (u wailsUpdater) Restart(ctx context.Context) error {
	return u.inner.Restart(ctx)
}

// subscribeUpdaterEvents feeds the updater's download and error events to the center.
func subscribeUpdaterEvents(on func(name string, callback func(*application.CustomEvent)) func(), center *updates.Center) {
	on(updater.EventDownloadProgress, func(event *application.CustomEvent) {
		if progress, ok := event.Data.(updater.Progress); ok {
			center.OnProgress(progress.Written, progress.Total)
		}
	})
	on(updater.EventError, func(event *application.CustomEvent) {
		if info, ok := event.Data.(updater.ErrorInfo); ok {
			center.OnError(string(info.Stage), info.Message)
		}
	})
	on(updater.EventVerifying, func(*application.CustomEvent) { center.OnVerifying() })
	on(updater.EventInstalling, func(*application.CustomEvent) { center.OnInstalling() })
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
