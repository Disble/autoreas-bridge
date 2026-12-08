# Updates — overview

Updates lets Bridge find, download, verify and stage a new version without leaving the app. The
backend is `internal/updates`, a small center that owns one snapshot of the update flow and drives the
Wails updater (`app.Updater`) behind a port. The frontend shows that snapshot in Settings › Updates, as
toasts, and as a chip on the Settings rail item. Wails' own update window is off
(`Window: updater.WindowNone`).

The desktop shell builds the center and exposes it; read `../desktop/overview.md` ("In-app updates")
for the state diagram, the sequence diagram and the wiring. For the query layer the frontend reads
through, read `../../cross-cutting/async-state.md`.

## Responsibility

- Owns: the update snapshot (`Status`) and its transitions; the silent daily check; the failure record
  (`Failure.Seq`, `Stage`, `Message`); the Updates tab, the update toasts and the Settings rail chip.
- Does not own: the Wails updater (download, signature check, swap, restart), the manifest and its
  signing key, and the uninstall entry (`internal/desktop/app_updater.go`); the persisted switch
  `system.auto_update_check` (`../settings/overview.md`); the toast pipeline
  (`../notifications/overview.md`).

## Package map

| Package | Role |
|---|---|
| `internal/updates` (`center.go`) | `Center`: snapshot, `Check`, `Download`, `Restart`, and the updater event handlers `OnProgress`, `OnVerifying`, `OnInstalling`, `OnError`; ports `Updater` and `Clock`; no Wails import |
| `internal/updates` (`auto.go`) | `RunAutoCheck`: a silent check one minute after start, then every 24 hours |
| `internal/desktop/app_updates.go` | bindings, wire DTOs, the `updates.changed` emitter, the tray action `openUpdatesTab`, `startUpdateAutoCheck` |
| `internal/desktop/app_updater_wiring.go` | `newUpdatesCenter`, `wailsUpdater` (the adapter of `updates.Updater`), the updater event subscriptions |
| `internal/modules/handle.go` | `ShellServices.Updates`, how the `shell` handle reaches the center |

## Ports and adapters

- Driving: the Updates tab and the toasts call the bindings; the tray item calls `openUpdatesTab`;
  `startUpdateAutoCheck` runs `RunAutoCheck` for the life of the application context.
- Driven: `updates.Updater` (`Check`, `DownloadAndInstall`, `Restart`, `Step`), adapter `wailsUpdater`
  over `app.Updater`; the updater's progress, verifying, installing and error events feed the center
  through `subscribeUpdaterEvents`. `updates.Clock` supplies time and timers (a fake in tests).
- A build that cannot update itself (a `dev` version, a non-Windows OS, an updater that failed to
  initialize) gets a disabled center: it reports `Enabled: false` and the running version, and ignores
  every command.

## Readiness and failures

- The commands sit on the always-ready `shell` handle, so they carry no module readiness. The
  automatic-check switch is on the `settings` handle (module `settings`).
- A failed step is data, not a rejected binding: the snapshot carries `Failure` and steps back
  (`../desktop/overview.md`). The bindings reject only when the module handle does.
- `RestartToUpdate` returns at once; a restart that cannot start records a `Failure` with stage
  `install` and the state stays `ready`.

## Events

| Event | Published when | Consumers |
|---|---|---|
| `updates.changed` | the snapshot changes; no payload; download progress notifies at most every 250 ms | `BRIDGE_INVALIDATIONS` → `updatesKeys.all`, which re-reads `UPDATES_STATUS_KEY` |
| `notification.navigate` | the tray item runs (`/settings?tab=updates`) | `NotificationNavigationListener` (`../notifications/overview.md`) |

## Storage

Nothing is stored for the flow: the snapshot is in memory and resets when Bridge starts. The
automatic-check preference is the `app_settings` key `system.auto_update_check`, true when absent
(`internal/settings/store.go`).

## Invariants

- A command outside its state is ignored: `Check` from `idle`, `up-to-date` or `available`;
  `Download` only from `available` with a release; `Restart` only from `ready`, one at a time.
- A failure moves the state back one step and increases `Failure.Seq`; a late updater event from an
  earlier attempt is dropped because the updater must be in the matching step (`Updater.Step`).
- A failed automatic check records no `Failure`.
- The automatic check never downloads or installs; installing needs the user's `Download and install`
  and `Restart now`.
- The download is staged only: quitting Bridge before the restart discards it, and the next check finds
  the release again.

## Frontend

- Query key: `updatesKeys` and `UPDATES_STATUS_KEY` (`frontend/src/shared/query/query-keys/`), invalidated
  by `updates.changed` (`BRIDGE_INVALIDATIONS`). The one shared read is `useUpdateStatus`
  (`frontend/src/shared/updates/use-update-status/use-update-status.ts`); the panel, the toast resolver
  and the rail chip all use it.
- Source port and adapter: `UpdatesSource` (`frontend/src/shared/contracts/updates.types.ts`: the
  status types, `getStatus`, `check`, `download`, `restart`), `createUpdatesSource`
  (`frontend/src/infrastructure/updates-source/updates-source.helpers.ts`), built once as
  `BRIDGE_UPDATES_SOURCE` in `shared/query/bridge-runtime/bridge-runtime.constants.ts`. Every call
  rejects with a `BridgeError`. The automatic-check switch is on `SettingsSource`
  (`getAutoUpdateCheckEnabled`, `setAutoUpdateCheckEnabled`).
- Updates tab: `frontend/src/features/preferences/ui/UpdatesPanel/` (version row: the installed version chip, the last-check line and one primary
  button whose label follows the step, a one-line HeroUI `Alert` per step (`role="status"`; a spinner line while checking, the bar inside while downloading or verifying) with the release notes below it, the automatic
  check switch). It is the fifth tab of `PREFERENCES_ROUTE_TABS` (`id: 'updates'`). The commands run
  through `useBridgeMutation` and re-read the snapshot; a failed command toasts
  `Unable to start the update step.`
- Tab deep link: `frontend/src/shared/preferences/PreferencesTabs/` keeps the selected Settings tab in
  the `?tab=` search parameter (`usePreferencesTabs`, `resolvePreferencesTab`); an unknown or missing
  value selects the Library tab. The tray opens `/settings?tab=updates`.
- Toasts: `use-update-toast-resolver.ts` and `update-toast.helpers.ts` in
  `frontend/src/features/notifications/ui/NotificationToasts/`, mounted by `NotificationToasts`. A
  new `Failure.Seq` pushes a danger toast (`Bridge could not check for updates` for stage `check`,
  `The update could not be installed` otherwise); a step into `ready` pushes a persistent success toast
  `Update ready` with a `Restart` action, closed when the update leaves `ready`. The first read sets a
  baseline, so nothing that happened before mount is announced.
- Rail chip: `frontend/src/features/navigation/UpdateNavBadge/`, rendered beside the Settings item in
  `AppLayout`. It shows `Update` while the build can update itself and the step is `available`,
  `downloading`, `verifying` or `ready`.
- Loading, empty and failure (Updates tab): a labelled skeleton row (`role="status"`) while the first
  read loads; the "Updates unavailable" danger `Alert` when it failed; otherwise the version row and
  the status line for the step; idle has none. A development build shows a disabled button and a neutral line.
  The rail chip shows nothing while loading or failed.

## Entry points

| Trigger | Entry |
|---|---|
| Wails binding | `internal/desktop/app_updates.go` `GetUpdateStatus`, `CheckForUpdates`, `DownloadUpdate`, `RestartToUpdate` (handle `shell`); `GetAutoUpdateCheckEnabled`, `SetAutoUpdateCheckEnabled` (handle `settings`) |
| Tray "Buscar actualizaciones" | `App.openUpdatesTab` (`internal/desktop/app_updates.go`), set by `Run` (`shell.go`) |
| Automatic check | `App.startUpdateAutoCheck` → `Center.RunAutoCheck` (`internal/updates/auto.go`) |
| Updater events | `subscribeUpdaterEvents` (`internal/desktop/app_updater_wiring.go`) |

## Known drift

- None recorded.
