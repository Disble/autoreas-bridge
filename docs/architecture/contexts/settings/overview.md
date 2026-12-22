# Settings — overview

Settings keeps the user's global preferences in `bridge.db`: the library root, Windows auto-start, the
HTTP listen address, the episode-rename opt-in, the daily season check time and the keymap. The
desktop reads and writes them through the `settings` module handle and `useBridgeQuery` (ADR-032);
startup and the download and season services read the same store directly, because they run before
or beside the module's readiness.

For the readiness, failure codes and query runtime it relies on, read
`../../cross-cutting/async-state.md`. For where the handle is bound at startup, read
`../desktop/overview.md`.

## Responsibility

- Owns: the `app_settings` key/value rows and their typed accessors (`internal/settings/store.go`).
- Does not own: what each preference drives. The download service renames episodes
  (`internal/download`), the season scheduler runs the daily check (`app_season_check_time.go`),
  the HTTP server binds the address (`internal/api`), the Windows Run key is reconciled by
  `internal/autostart`, the active animes' folders follow a root change through the anime editor
  (`internal/anime`, ADR 027 D4), and the keymap grammar is the frontend's (`normalizeChord`).
  Backup export and import of the keymap group live in `internal/settings/backup_*.go` and run under
  the `backup` module.

## Package map

| Package | Role |
|---|---|
| `internal/settings` (`store.go`) | `SQLiteStore`: `Get`/`Set` over `app_settings`, one typed accessor pair per preference |
| `internal/settings` (`backup_export.go`, `backup_import.go`) | the keymap backup group |
| `internal/desktop/app_preferences.go` | `bindSettingsModule`, `GetLibraryRoot`, `SetLibraryRoot`, `GetAutoStartEnabled`, `SetAutoStartEnabled`, the startup auto-start reconcile, `GetKeymap`, `SetKeymap` |
| `internal/desktop/app_library_root.go` | `PreviewLibraryRootChange` and the folder rebase `SetLibraryRoot` runs first |
| `internal/desktop/app_api_address.go` | `GetAPIAddress`, `SetAPIAddress`, the startup address resolution |
| `internal/desktop/app_download_rename.go` | `SetEpisodeRenameEnabled` and the download service's read seam |
| `internal/desktop/app_season_check_time.go` | `GetSeasonCheckTime`, `SetSeasonCheckTime` and the season schedule store |
| `internal/desktop/app_updates.go` | `GetAutoUpdateCheckEnabled`, `SetAutoUpdateCheckEnabled` (the update bindings of the `shell` handle live there too; `../updates/overview.md`) |

## Ports and adapters

- Driving: the desktop WebView through the Wails bindings above.
- Driven: `appSettingsStore` (`internal/desktop/app.go`), adapter `settings.SQLiteStore` over
  `bridge.db`. `SetLibraryRoot` and `PreviewLibraryRootChange` also read the anime query and write
  through the anime editor; `SetAutoStartEnabled` calls the `autoStartReconciler`;
  `SetSeasonCheckTime` wakes the season scheduler.

## Readiness and failures

- Module handle: `settings` (`modules.Handle[settingsServices]`, `internal/desktop/app_readiness.go`).
  `bindSettingsModule` binds the store where `configureBridgeDeviceServices` wires it; the module is
  `ready` when `configureRuntimeServices` settles it with the store wired, and `failed` when the
  database failed to open or the store was not wired (reason `settings store was not wired`).
- Bindings: `GetLibraryRoot() (string, error)`, `SetLibraryRoot(path) error`,
  `PreviewLibraryRootChange(root) (LibraryRootChangePreview, error)`,
  `GetAutoStartEnabled() (bool, error)`, `SetAutoStartEnabled(enabled) error`,
  `GetAPIAddress() (string, error)`, `SetAPIAddress(addr) error`, `SetEpisodeRenameEnabled(enabled) error`,
  `GetSeasonCheckTime() (string, error)`, `SetSeasonCheckTime(hhmm) error`.
- `unavailable` while `settings` starts and `failed_precondition` with the reason after it failed;
  no binding reaches the store before then (`TestSettingsBindingsFollowTheSettingsModule`).
- `invalid_argument`: `SetAPIAddress` with an unusable port or address
  (`"<value>" is not a usable port or address`) and `SetSeasonCheckTime` with anything but a
  zero-padded `HH:MM` (`invalid time "<value>": use HH:MM (00:00-23:59)`).
- `internal`: a store read or write that fails, and a library root change that cannot move every
  active anime (`updated N of M active animes; could not update <names>, so the library root was not
  changed`); `TestSettingsStoreFailuresAreInternal`.
- Results that are not failures: an unset library root or address is `""`; `GetSeasonCheckTime`
  answers the effective time the scheduler uses, so an unreadable, malformed or unset stored value is
  the default `21:00`.

## Events

None: no binding emits an event, and no frontend query is invalidated by one.

## Storage

`bridge.db`, table `app_settings(key, value)` (created by `internal/sync`); a missing row is the unset
state. Keys: `library.root`, `system.auto_start` (anything but `"false"` is enabled),
`downloads.rename_episodes` (`"true"` enables), `api.addr`, `keyboard.keymap` (opaque document),
`season.availability_check_time`, `system.auto_update_check` (anything but `"false"` is enabled; the automatic update check, read by `updates.Center.RunAutoCheck` on every tick).

## Invariants

- Every settings binding answers through the handle and returns an error (`tools/checkarchitecture`,
  rules `binding-uses-handle` and `binding-signature`). `GetKeymap` answers `""` only when nothing
  has been rebound; a starting or failed module or a failed read is its error.
- Production startup binds the handle: `runtimeModuleCalls` in `app_readiness_startup_test.go` calls
  `GetLibraryRoot` after a real startup and fails with `"settings is ready without services"` when the
  bind is missing.
- The startup and service seams never wait on the module: `reconcileAutoStart`, `resolveAPIAddr`,
  `episodeRenameEnabled`, `libraryRoot` and `seasonCheckTime` read `App.settingsStore` and degrade to
  their defaults.

## Frontend

- Screen: Options (`frontend/src/shared/preferences/preferences-route.constants.ts`), panels
  `features/preferences/ui/LibraryRootPanel`, `features/preferences/ui/AutoStartPanel` and
  `features/preferences/ui/UpdatesPanel` (the fifth tab, `updates`, after Shortcuts; its source, toasts and rail chip are in `../updates/overview.md`). The tabs render through `shared/preferences/PreferencesTabs/`, which keeps the selected tab in the `?tab=` search parameter (`usePreferencesTabs`); a missing or unknown value selects Library.
- Source port and adapter: `SettingsSource` (`frontend/src/shared/contracts/settings.types.ts`),
  `createSettingsSource` (`frontend/src/infrastructure/settings-source/settings-source.helpers.ts`),
  built once as `BRIDGE_SETTINGS_SOURCE` in `shared/query/bridge-runtime/bridge-runtime.constants.ts`.
  Every call rejects with a `BridgeError`. The Library tab's Browse opens the shell folder picker
  through `BRIDGE_PICKER_SOURCE` (`PickerSource`, `shared/contracts/picker.types.ts`): a cancelled
  dialog (`""`) changes nothing, a failed one keeps the root and shows a danger toast with the
  bridge's message.
- Query keys: `settingsKeys` (`frontend/src/shared/query/query-keys/query-keys.constants.ts`):
  `settingsKeys.key('library-root')`, `settingsKeys.key('auto-start')` and
  `SETTINGS_SEASON_CHECK_TIME_KEY` (`settingsKeys.key('season-check-time')`). No event invalidates
  them; a save re-reads its key.
- Loading, empty and failure:
  - LibraryRootPanel (module `settings`): the field label over a labelled skeleton of the field and
    buttons, the "Library root unavailable" Alert, or the field (an unset root is an empty field).
    The preview and the save run through `useBridgeMutation`; a rejection shows its message in the
    panel Alert and a danger toast. The save writes the path that was previewed, and a path typed
    while either call runs stays in the field as an unsaved edit.
  - AutoStartPanel (module `settings`): a labelled skeleton of the switch, the "Windows auto-start
    unavailable" Alert, or the switch. A save runs through `useBridgeMutation`, toasts, and re-reads
    the preference; a rejection shows its message.
- Keymap (module `settings`, `shared/keyboard/**`): `getKeymap`/`setKeymap` are on the
  `SettingsSource` port (`BRIDGE_SETTINGS_SOURCE`). `loadKeymapOverrides` waits for `settings` through
  `BRIDGE_READINESS_GATE.whenReady` before it reads, so the keyboard store stays `pending` (every
  command on its declared chord) while `settings` starts; a failed module or a rejected read is
  `failed`, which the Shortcuts panel shows as its error state. The panel publishes a rebind, revert
  or reset only once `setKeymap` resolves; a rejection shows the bridge failure's message.
- Consumers outside this screen read through the same port: anime create
  (`use-anime-create-bootstrap.ts`) and season intake (`use-intake-panel.ts`) read the library root
  through `BRIDGE_SETTINGS_SOURCE.getLibraryRoot` under `settingsKeys.key('library-root')`, the cache
  entry this panel uses; the season intake check time (`IntakeCheckTime`) reads and saves through
  `getSeasonCheckTime` / `setSeasonCheckTime` under `SETTINGS_SEASON_CHECK_TIME_KEY`; the Updates tab switch reads and saves through `getAutoUpdateCheckEnabled` / `setAutoUpdateCheckEnabled` under `settingsKeys.key('auto-update-check')`. The episode
  rename switch saves through `BRIDGE_DOWNLOADS_SOURCE.setEpisodeRenameEnabled`
  (`../downloads/overview.md`).
- Season mode has no preferences read-model: Today and the schedule panel derive it from the
  open-season query (`useSeasonMode`, `frontend/src/shared/season/season-mode/`), which answers the
  same "a season is open" as `GetSeasonMode`.

## Entry points

| Trigger | Entry |
|---|---|
| Wails binding | `internal/desktop/app_preferences.go`, `app_library_root.go`, `app_api_address.go`, `app_download_rename.go`, `app_season_check_time.go` |
| Startup | `configureBridgeDeviceServices` (`app_runtime_services.go`) wires the store and calls `bindSettingsModule` |

## Known drift

- None for the frontend consumers: every settings read and command goes through a port
  (`BRIDGE_SETTINGS_SOURCE`; the episode-rename switch through `BRIDGE_DOWNLOADS_SOURCE`), and `GetSeasonCheckTime` rejecting while `settings` starts shows the
  check-time control's skeleton (`../season/overview.md`, "Frontend").
