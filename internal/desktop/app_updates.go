package desktop

import (
	"context"
	"time"

	"autoreas-bridge/internal/modules"
	"autoreas-bridge/internal/updates"
)

// updatesChangedEventName tells the frontend the update snapshot changed; it carries no payload.
const updatesChangedEventName = "updates.changed"

// updatesRoute is the Settings tab the tray's update item opens.
const updatesRoute = "/settings?tab=updates"

// UpdateRelease is the newest published version as the Updates tab shows it.
type UpdateRelease struct {
	Version     string `json:"version"`
	Notes       string `json:"notes"`
	PublishedAt string `json:"publishedAt"`
	Size        int64  `json:"size"`
}

// UpdateProgress is how much of the download has arrived.
type UpdateProgress struct {
	Written int64 `json:"written"`
	Total   int64 `json:"total"`
}

// UpdateFailure is the latest failed step; Seq grows with every failure.
type UpdateFailure struct {
	Seq     int    `json:"seq"`
	Stage   string `json:"stage"`
	Message string `json:"message"`
}

// UpdateStatus is the update snapshot the Updates tab renders. State is one of
// idle, checking, up-to-date, available, downloading, verifying and ready.
type UpdateStatus struct {
	Enabled        bool            `json:"enabled"`
	CurrentVersion string          `json:"currentVersion"`
	State          string          `json:"state"`
	LastCheckedAt  string          `json:"lastCheckedAt"`
	Release        *UpdateRelease  `json:"release"`
	Progress       *UpdateProgress `json:"progress"`
	Failure        *UpdateFailure  `json:"failure"`
}

// GetUpdateStatus returns the current update snapshot through the shell handle.
func (a *App) GetUpdateStatus() (UpdateStatus, error) {
	return a.moduleSet().shell.Use(func(services modules.ShellServices) (UpdateStatus, error) {
		return toUpdateStatus(services.Updates().Status()), nil
	})
}

// CheckForUpdates starts a check and returns the snapshot, already checking
// when the command was accepted.
func (a *App) CheckForUpdates() (UpdateStatus, error) {
	return a.moduleSet().shell.Use(func(services modules.ShellServices) (UpdateStatus, error) {
		center := services.Updates()
		center.Check()
		return toUpdateStatus(center.Status()), nil
	})
}

// DownloadUpdate starts downloading the release the last check found and
// returns the snapshot, already downloading when the command was accepted.
func (a *App) DownloadUpdate() (UpdateStatus, error) {
	return a.moduleSet().shell.Use(func(services modules.ShellServices) (UpdateStatus, error) {
		center := services.Updates()
		center.Download()
		return toUpdateStatus(center.Status()), nil
	})
}

// RestartToUpdate restarts Bridge into the downloaded version. It returns at
// once; a restart that cannot start shows as a failure in the snapshot.
func (a *App) RestartToUpdate() error {
	_, err := a.moduleSet().shell.Use(func(services modules.ShellServices) (struct{}, error) {
		services.Updates().Restart()
		return struct{}{}, nil
	})
	return err
}

// updatesCenterOrDisabled is the center Run built, or a disabled one for an App
// built without Run. Only Run sets the center, before the application starts
// serving bindings, so the lazy default never races with it.
func (a *App) updatesCenterOrDisabled() *updates.Center {
	if a.updatesCenter == nil {
		a.updatesCenter = updates.New(updates.Config{Version: bridgeVersion, Notify: a.emitUpdatesChanged})
	}
	return a.updatesCenter
}

// emitUpdatesChanged tells the frontend to read the update snapshot again.
func (a *App) emitUpdatesChanged() {
	if a.emitFn != nil {
		a.emitFn(a.appContext(), updatesChangedEventName)
	}
}

// openUpdatesTab is the tray's update item: it brings Bridge to the front on
// Settings > Updates and starts a check.
func (a *App) openUpdatesTab() {
	a.openMainWindow()
	if a.emitFn != nil {
		a.emitFn(a.appContext(), notificationNavigateEventName, updatesRoute)
	}
	a.updatesCenterOrDisabled().Check()
}

// startUpdateAutoCheck runs the automatic update check for the life of ctx,
// following the persisted preference.
func (a *App) startUpdateAutoCheck(ctx context.Context) {
	center := a.updatesCenterOrDisabled()
	if a.settingsStore == nil || !center.Status().Enabled {
		return
	}
	go center.RunAutoCheck(ctx, func() bool {
		enabled, err := a.settingsStore.AutoUpdateCheckEnabled(ctx)
		return err == nil && enabled
	})
}

// GetAutoUpdateCheckEnabled returns the automatic update check preference
// through the settings module handle; it defaults to enabled.
func (a *App) GetAutoUpdateCheckEnabled() (bool, error) {
	return a.moduleSet().settings.Use(func(services settingsServices) (bool, error) {
		return services.store.AutoUpdateCheckEnabled(a.seasonCtx())
	})
}

// SetAutoUpdateCheckEnabled persists the automatic update check preference
// through the settings module handle.
func (a *App) SetAutoUpdateCheckEnabled(enabled bool) error {
	_, err := a.moduleSet().settings.Use(func(services settingsServices) (struct{}, error) {
		return struct{}{}, services.store.SetAutoUpdateCheckEnabled(a.seasonCtx(), enabled)
	})
	return err
}

// toUpdateStatus maps the center's snapshot to its wire shape.
func toUpdateStatus(status updates.Status) UpdateStatus {
	out := UpdateStatus{
		Enabled:        status.Enabled,
		CurrentVersion: status.CurrentVersion,
		State:          string(status.State),
		LastCheckedAt:  formatUpdateTime(status.LastCheckedAt),
	}
	if release := status.Release; release != nil {
		out.Release = &UpdateRelease{
			Version:     release.Version,
			Notes:       release.Notes,
			PublishedAt: formatUpdateTime(release.PublishedAt),
			Size:        release.Size,
		}
	}
	if progress := status.Progress; progress != nil {
		out.Progress = &UpdateProgress{Written: progress.Written, Total: progress.Total}
	}
	if failure := status.Failure; failure != nil {
		out.Failure = &UpdateFailure{Seq: failure.Seq, Stage: failure.Stage, Message: failure.Message}
	}
	return out
}

// formatUpdateTime renders an instant as RFC3339, or "" for the zero time.
func formatUpdateTime(at time.Time) string {
	if at.IsZero() {
		return ""
	}
	return at.UTC().Format(time.RFC3339)
}
