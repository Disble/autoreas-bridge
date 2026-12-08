# Desktop shell — overview

`internal/desktop` is the desktop shell and the composition root of the Bridge. It starts the app
under Wails v3, owns the system tray and auto-start, wires every bounded context into the services the
bindings call, and is the only package under `internal/` allowed to import the Wails runtime
(ADR-018). It is also a driving adapter: the frontend reaches Go only through the exported methods of
`App` (the bindings) and hears from Go only through the events this package emits. Since ADR-032 it
also registers each module's readiness and maps failures to codes.

For module readiness, failure codes and the `shared/query` layer the frontend reads through, read
`../../cross-cutting/async-state.md`. For persistence (`bridge.db`, transactions), read
`../../cross-cutting/persistence.md`.

## Responsibility

- Owns: the `App` struct and its bindings; the startup and shutdown order; the system tray, window
  and auto-start; the module readiness registry's writer and the module handles; the mapping of
  binding failures to codes (`application.Options.MarshalError`); the events forwarded to the WebView;
  in-app updates (the Wails `app.Updater` configuration, the `updates.Center` that drives it, the
  update bindings and the `updates.changed` event, and the per-user uninstall entry's version).
- Does not own: domain rules and state (each bounded context under `internal/`, for example
  `contexts/anime/overview.md`, `contexts/downloads/overview.md`, `contexts/observability/overview.md`);
  the HTTP/WebSocket API for mobile (`internal/api`, `internal/realtime`), which it only constructs
  and starts; the embedded frontend bundle, which stays in the root `main.go`.

## Package map

| Package | Role |
|---|---|
| `main.go` (repository root) | embeds `frontend/dist`, serves the `internal/cfclearance` solver mode, calls `desktop.Run(assets)` |
| `internal/desktop/options.go` | builds `ShellOptions`: the `application.Options` (the `App` as the bound service and `appLifecycle` as a second one, single-instance lock, `MarshalError`, embedded assets and, under `wails3 dev`, the asset retry of an unreachable Vite: `asset_dev_retry.go`, 4 attempts spaced by `App.assetRetryDelay`, 250 ms when unset, which is what `NewApp` leaves, each after the Wails proxy's own ~2.5 s retry) and the hidden main window `main` |
| `internal/desktop/app_updater.go`, `app_updater_wiring.go`, `app_updater_registry_{windows,other}.go`, `updater_public_key.pem` | in-app updates: `updatesEnabled` (Windows and a stamped `MAJOR.MINOR.PATCH` `bridgeVersion` only, so a `"dev"` build never updates), `newUpdaterConfig` (the `endpoint` provider reading `https://github.com/Disble/autoreas-bridge/releases/latest/download/manifest.json`, the embedded ed25519 key as `PublicKey`, which makes signatures mandatory), `refreshUninstallDisplayVersion` (rewrites `DisplayVersion` of the HKCU uninstall entry when it belongs to the running install, because the exe swap bypasses NSIS), and `newUpdatesCenter` (`app_updater_wiring.go`), which `Run` calls to initialize `app.Updater`, wrap it in `wailsUpdater` (the port `updates.Center` drives) and subscribe the updater's progress, verifying, installing and error events to the center; it returns a disabled center when the build cannot update or the updater fails to initialize. `newUpdaterConfig` sets `Window: updater.WindowNone`: Wails opens no update window of its own |
| `internal/updates` | the update center: `Center` owns the snapshot (`Status`) and runs the commands `Check`, `Download` and `Restart`; `RunAutoCheck` (`auto.go`) is the silent automatic check; no Wails import |
| `internal/desktop/app_updates.go` | the update bindings (`GetUpdateStatus`, `CheckForUpdates`, `DownloadUpdate`, `RestartToUpdate` on the `shell` handle; `GetAutoUpdateCheckEnabled`, `SetAutoUpdateCheckEnabled` on the `settings` handle), the wire DTOs, the `updates.changed` emitter, the tray action `openUpdatesTab` and `startUpdateAutoCheck` |
| `internal/desktop/shell.go` | `Run` (creates the application, builds the update center, creates the window, registers `hideOnClose`) and `appLifecycle`, the service whose `ServiceStartup`/`ServiceShutdown` run `startup`/`shutdown`; it is separate because every exported `App` method is a binding |
| `internal/desktop/wails_runtime.go` | the Wails-backed defaults of the runtime seams (emit, window, quit, browser, clipboard, dialogs), the main-window lookup, and `dialogSelection` (a dismissed dialog is no selection) |
| `internal/desktop/app.go` | the `App` struct, `NewApp`, `startup`, `shutdown`, window and quit hooks |
| `internal/desktop/app_defaults.go` | default constructors for every injectable seam (tests replace them) |
| `internal/desktop/app_startup_runtime.go`, `app_runtime_services.go` | the wiring steps `startup` runs, and the `register*RuntimeEventBridge` functions |
| `internal/desktop/app_readiness.go` | module ids, the module set and its handles (`shell`, `backup`, `episodes`, `anime`, `api`, `sync`, `devices`, `settings`, `observability`, `notifications`, `season`), readiness settling, `GetReadiness`, the `bridge.readiness` bridge, `marshalBindingError` |
| `internal/desktop/app_<context>*.go` | bindings grouped by the context they serve (anime, episodes, season, downloads, notifications, activity, backup, preferences, devices) |
| `internal/lifecycle` | readiness registry (`Registry`, read side) and its `Writer`; no Wails import |
| `internal/modules` | typed module handles (`Handle[S]`) and the always-ready `Shell` handle; no Wails import |
| `internal/apperr` | failure codes, the exported constructors, `error-codes.json` |

Measured on `feat/in-app-updates`: 80 non-test files in `internal/desktop` and 127 exported
`App` methods (`grep -c "^func (a \*App) [A-Z]"` over the non-test files).

## Ports and adapters

- Driving: Wails calls the bindings (every exported `App` method, `application.NewService(app)` in
  `options.go`), the `appLifecycle` service (`ServiceStartup` → `startup`, `ServiceShutdown` →
  `shutdown`), and `onSecondInstanceLaunch`. Closing the window runs `hideOnClose` (hide, cancel the
  close); `Quit` destroys the window without it. The tray calls `openMainWindow`, `requestQuit` and,
  when updates are enabled, `checkForUpdates` ("Buscar actualizaciones"), which `Run` sets to
  `openUpdatesTab`: it shows the main window, emits `notification.navigate` with
  `/settings?tab=updates`, then starts a check on the update center. A development build has a
  disabled center and no tray item. See "In-app updates" below.
  The update commands are bindings on the `shell` handle (`GetUpdateStatus`, `CheckForUpdates`,
  `DownloadUpdate`, `RestartToUpdate`); the automatic-check switch is on the `settings` handle
  (`GetAutoUpdateCheckEnabled`, `SetAutoUpdateCheckEnabled`).
  Wails cancels the startup context on shutdown, so `shutdown` runs on `context.WithoutCancel` of it
  and the HTTP server and event queues still drain.
- Driven: the services of each bounded context, held today as `App` fields; the Wails runtime
  through the injected functions `emitFn`, `hideWindow`, `showWindow`, `unminimiseWindow`, `quitApp`,
  `openURL`, `copyText` and the file pickers, whose defaults (`wails_runtime.go`) reach the running
  application through `application.Get()` and the window named `main`; the system tray (`tray.Manager`); the Windows Run key (`autoStartReconciler`); the Wails updater (`app.Updater`, behind the `updates.Updater` port as `wailsUpdater`) and the HKCU uninstall entry (`uninstallEntry`).
- Target shape (ADR-032 §3): a binding reaches its services only through
  `a.modules.<context>.Use(func(services) (T, error))`. The mechanism exists (`internal/modules`
  package documentation says how to create a handle); domain modules move their services into a
  handle as they migrate.

Bindings that run through a handle today:

| Handle (`appModules` field) | Services | Bound at | Bindings |
|---|---|---|---|
| `shell` (`modules.Shell`, always ready) | `ShellServices` (`App.shellServices`): effective address (`App.effectiveAddress`, "" when no server runs), logger, readiness registry, the native file and folder pickers, the MyAnimeList client, the JDownloader limit reader; all wired in `NewApp` | `moduleSet` | `GetReadiness`, `ReportFrontendError(report) error` (never waits for a module, so a report sent during startup is recorded; an invalid report is `invalid_argument`), `PickFile(title) (string, error)`, `PickFolder(title) (string, error)` (`""` on cancel; a failing dialog or a missing picker is `internal`), `SearchMyAnimeList(query) (MyAnimeListSearchResult, error)`, `GetMyAnimeListDetail(malID) (MyAnimeListDetailResult, error)` (`applied`/`no_op` outcomes; a failed request, a page drift or a missing client is `internal` with the message the lookup shows), `GetJDMaxSimultaneousDownloads() (int, error)` (0 when JDownloader's config cannot be read) |
| `backup` (`modules.Handle[backupServices]`) | `backupServices.db`, the bridge database `internal/sync` opens (`BootstrapBridgeDB`) | `initializeBridgeDatabase` (`bindBackupModule`, `app_bridge_database.go`) as soon as the database opened; `startup` settles `backup` right after | `GetSQLiteStatus() (string, error)` (`"ok"`, or the ping failure as `internal`), `ExportBackup`, `PreviewBackupImport`, `ConfirmBackupImport` (their results unchanged; a not-ready `backup` refuses before the dialog opens or the pending preview is read). Restore waits only for the database, so a broken `sync` or `anime` wiring never takes it away (`TestBackupAnswersWhileSyncIsBroken`) |
| `anime` (`modules.Handle[animeServices]`) | `animeServices.query` (anime query service; also the desktop actions' stored page and folder), `watchHistory` (watch-history reader), `covers` (cover thumbnails; nil without a cover cache root), `editorQuery` and `editorWrite` (the Editor's record query and `EditorService`), `scheduleQuery` and `scheduleWrite` (the schedule board query and `ScheduleService`), `createBatch` (the batch creator) | `configureAnimeApplicationServices` (`bindAnimeModule`, `app_runtime_services.go`), before `configureRuntimeServices` settles `anime` | `GetAnimes() ([]AnimeListItem, error)` (`[]` for an empty catalog, never null), `GetAnimeDetail(id) (*MobileAnime, error)` and `GetAnimeDetailView(id) (AnimeDetail, error)` (an unknown id is `not_found`), `GetWatchHistoryPage(req)` and `GetAnimeWatchHistoryPage(req) (WatchHistoryPage, error)` (an unknown order is `invalid_argument`; a store failure is `internal` instead of an error-status page), `GetAnimeCover(id)`, `PreviewAnimeCover(value) (AnimeCover, error)` (once ready, a missing or unreadable cover still answers the placeholder); the Editor and create bindings (`app_runtime_editor.go`, `app_runtime_create.go`): `GetAnimeEditorRecord(id) (AnimeEditorRecordResult, error)` (an unknown id is `not_found`), `SaveAnimeEditor(cmd)` and `DeactivateAnime(id, base) (AnimeEditorSaveResult, error)` (a malformed patch is `invalid_argument`), `GetAnimeEditorScheduleBoard(origin) (AnimeEditorScheduleBoardResult, error)`, `ApplyAnimeEditorSchedule(cmd) (AnimeEditorScheduleApplyResult, error)`, `CreateAnime(cmd) (AnimeCreateResult, error)` (`applied`/`no_op`/`conflict` stay outcomes; a failed read or write is `internal`); the desktop actions (`app_desktop_actions.go`): `OpenAnimePage`, `CopyAnimePage`, `OpenAnimeFolder`, `CopyAnimeFolder(id) (EpisodeCommandResult, error)` (an unknown id is `not_found`, an anime without the value `invalid_argument`, a failed launch or copy `internal`; nothing launches while not ready); `../anime/overview.md`, "Readiness and failures" |
| `episodes` (`modules.Handle[episodeServices]`) | `episodeServices.episodes`, the episode service; `episodeServices.durations`, the bridge database the Editor's durations card reads and writes | `wireEpisodeServiceWithWriter`, before `configureRuntimeServices` settles `episodes` | `GetEpisodeSchedule(day)`, `GetEpisodeDayCounts()`; the commands `AdjustWatchedEpisodes(id, delta, base)`, `SetAnimeState(id, estado, base)`, `SetAnimeDays(id, dias, base)`, `SoftDeleteAnime(id, base)`, `RestoreAnime(id, base)`, `RepeatAnime(id, base)`, each `(EpisodeCommandResult, error)` (`applied`/`no_op`/`conflict` stay outcomes; a failed write is the error), and `SendSeasonAnimesToVerHoy(ids) (SendToVerHoyDTO, error)` (`app_season_availability.go`; a move that fails or conflicts stops the batch as `internal`); the durations editor (`app_episode_editor.go`): `GetEpisodeDurationSection(request) (EpisodeDurationSectionResult, error)`, `ReanalyzeEpisodeDurations(request) (EpisodeDurationReviewResult, error)` (`ok`/`busy` outcomes), `CancelEpisodeReanalysis() error`, `SaveEpisodeDurations(animeID, edits) (EpisodeDurationSaveResult, error)` (`applied`/`no_op` outcomes); a read or write failure, a refused edit or a missing database is `internal` |
| `api` (`modules.Handle[apiServices]`) | `apiServices.server`, the HTTP server | `startHTTPServer`, before `configureRuntimeServices` settles `api` | `GetEffectiveAddress() (string, error)` |
| `sync` (`modules.Handle[syncServices]`) | `syncServices.trigger`, the sync trigger service | `startHTTPServer` (`bindServerModules`), before `configureRuntimeServices` settles `sync` | `TriggerReconcile() error`, `GetSyncingAnimeItems() ([]SyncingAnimeItem, error)` |
| `devices` (`modules.Handle[deviceServices]`) | device store, a device admin service (sync state from `bridge.db`, presence from the realtime hub), pairing token generator | `bindDevicesModule`, after `configureRealtimeHub`, before `configureRuntimeServices` settles `devices` | `GetPairingToken() (string, error)`, `GetConnectedDevices() ([]DeviceInfo, error)`, `UnpairDevice(id) error` |
| `settings` (`modules.Handle[settingsServices]`) | `settingsServices.store`, the settings store (`settings.SQLiteStore` over `bridge.db`) | `bindSettingsModule`, right where `configureBridgeDeviceServices` wires the store, before `configureRuntimeServices` settles `settings` | `GetLibraryRoot`, `SetLibraryRoot`, `PreviewLibraryRootChange`, `GetAutoStartEnabled`, `SetAutoStartEnabled`, `GetAPIAddress`, `SetAPIAddress`, `SetEpisodeRenameEnabled`, `GetSeasonCheckTime`, `SetSeasonCheckTime`; `GetKeymap`/`SetKeymap` not yet; `../settings/overview.md` |
| `observability` (`modules.Handle[observabilityServices]`) | activity reader (`activityread.Reader`), incident store (pins), request capture reader, sync diagnostics reader | `bindObservabilityModule`, after `configureEventLogQueue`, before `configureRuntimeServices` settles `observability` | `SearchActivityFeed`, `GetActivityOverview`, `GetActivityEvent`, `GetActivityChangeContext`, `GetActivityPhoneReport`, `GetActivityIncident`, `GetActivityRequest`, `GetActivityRunStory`, `PinActivityMoment`, `ListDeviceSyncDiagnostics() (DeviceSyncDiagnosticsResult, error)`; `../observability/overview.md`, "Readiness" |
| `notifications` (`modules.Handle[notificationServices]`) | the notification center store and its action executor | `wireNotificationCenterIntentExecutor`, before `startup` settles `notifications` | `ListNotifications`, `GetNotification`, `GetUnreadNotificationCount`, `MarkNotificationsRead`, `MarkNotificationsUnread`, `ArchiveNotifications`, `RestoreNotifications`, `ExecuteNotificationAction`, each `(T, error)` (`TestNotificationBindingsFollowTheirModule`); `../notifications/overview.md` |
| `season` (`modules.Handle[seasonServices]`) | `seasonServices.season`, the season service; `seasonServices.animes`, the anime query the season reads and boards use; `seasonServices.settings`, the settings store the create reads the library root from | `bindSeasonModule` (`app_season.go`), right after `wireSeasonMatchingEventBus`, before `startup` settles `season` | the season, intake, matching, grading, selection, ordering, history, availability-recheck and provider-search bindings, and `GetSeasonMode() (bool, error)`; commands return `error`, reads return `(T, error)`; `../season/overview.md`, "Readiness and failures" |
| `downloads` (`modules.Handle[downloadServices]`) | `downloadServices.store` (download store), `service` (download service), `readiness` (download readiness service), `scheduler` (the download scheduler) | `bindDownloadsModule` (`app_download.go`), in `startDownloadOrchestration` right after the scheduler starts, before `startup` settles `downloads` | `GetDownloadConfig`, `GetJDStatus`, `GetScheduleConfig`, `ListDownloadRuns`, `ListDownloadReadiness`, `RunMissedScheduleNow`, `IgnoreMissedSchedule` return `(T, error)`; `SetHosterPriority`, `SetJDConfig`, `SetScheduleConfig`, `TriggerDownloadCheck`, `TriggerAnimeDownload`, `CancelDownloadRun` return `error` (a store failure or a refused command is `internal`, an unknown anime `not_found`) (`TestDownloadBindingsFollowTheirModule`); `../downloads/overview.md`, "Bindings and the Downloads screen" |

## Readiness and failures

The module set is built once, on first use (`App.moduleSet`): by `startup`, or by a `GetReadiness`
call the WebView makes before `startup` runs, which therefore already reads `starting`. Each module
then settles at the step that wires it:

| Module | Ready when | Settled after |
|---|---|---|
| `backup` | the bridge database opened (and is bound to the `backup` handle) | `initializeBridgeDatabase` |
| `observability` | runtime event log queue, request capture reader and sync diagnostics reader are wired (the readers bound to the `observability` handle) | `configureRuntimeServices` |
| `sync` | sync changelog recorder and sync trigger are wired (the trigger bound to the `sync` handle) | `configureRuntimeServices` |
| `devices` | device store is wired (and bound to the `devices` handle) | `configureRuntimeServices` |
| `settings` | settings store is wired (and bound to the `settings` handle) | `configureRuntimeServices` |
| `anime` | anime query and write services, the Editor's record and schedule services and the batch creator are wired (all bound to the `anime` handle) | `configureRuntimeServices` |
| `episodes` | episode service is wired (and bound to the `episodes` handle) | `configureRuntimeServices` |
| `api` | HTTP server is built (and bound to the `api` handle) and started; a failed bind is `failed` with the bind error | `configureRuntimeServices` |
| `season` | season service is wired (and bound to the `season` handle) | `startup`, after `wireSeasonMatchingEventBus` |
| `downloads` | download store, service, readiness service and scheduler are wired (bound to the `downloads` handle) | `startDownloadOrchestration` |
| `notifications` | notification center store and executor are wired (bound to the `notifications` handle) | `wireNotificationCenterIntentExecutor` |

- `registeredModules` (`app_readiness.go`) lists them in this order. `internal/lifecycle/modules.json`
  holds the same list for the frontend: `TestRegisteredModulesMatchTheSharedJSON` pins it to
  `registeredModules`, and a Vitest test pins the frontend `MODULE_IDS` (from which `ModuleId` is
  built) to it, so adding a module without the other side fails a test.
- A module whose services are missing is `failed` with `"<module>: <what> was not wired"`.
- `startup` returning early fails every module still starting: `"system tray failed to start: <err>"`
  or `"bridge database failed to open: <err>"`. No module stays `starting`.
- A failed HTTP bind fails only `api`; the local modules still become ready
  (`TestStartupSettlesEveryModule`).
- Handle failures: `unavailable` while the module starts, `failed_precondition` with the reason
  after it failed, `internal` for a closure error without a code. For example,
  `GetEpisodeSchedule` and `GetEpisodeDayCounts` answer `([]T, error)`: `unavailable`
  (`"episodes is starting"`) until `episodes` is ready, even after its service is bound;
  `failed_precondition` with the startup reason after a failed startup; `internal` when the episode
  service fails; an empty, non-nil list for a day with nothing scheduled. Never `[]` for any of the
  failures (`TestEpisodeReadsFollowTheEpisodesModule`). Bindings build
  `invalid_argument`, `not_found` and `internal` with `apperr`; domains keep their sentinel errors.
- Outcomes (`applied`, `no_op`, `conflict`) are successful results, never error codes.
- `marshalBindingError` returns a coded failure as the JSON `{"code":"…","message":"…"}`; for any
  other error it returns nil and Wails falls back to its default. Wails v3.1 puts that JSON in the
  `cause` of the call error (`pkg/application/bindings.go`, `CallError{message, cause, kind}`), whose
  `message` is the error's text, and the runtime rejects with an error carrying that cause. The tests
  pin the marshaler taken from the real `Options` value.
- `TestProductionStartupGatesTheEpisodeSchedule` builds the App as `main` does (`Options` →
  `NewApp`) over a temporary data directory and runs the real `startup`: `GetEpisodeSchedule` called
  before `ServiceStartup` and again after the service is bound but before `episodes` is ready rejects with
  `{"code":"unavailable","message":"episodes is starting"}`, and the `episodes` → `ready` transition
  reaches `bridge.readiness`. `NewApp` sets the event bus before anything can build the module set,
  and `startup` never replaces it, so the registry built on first use publishes on the bus the
  readiness bridge subscribes to. `TestProductionStartupFailureRejectsTheEpisodeReads` covers the
  failed startup (`failed_precondition` with the database reason). Both tests also call
  `GetEffectiveAddress`, `GetSyncingAnimeItems`, `GetSQLiteStatus` and `GetConnectedDevices`: answered after a real
  startup (each handle is bound in production wiring), `failed_precondition` after a failed one.
  `TestRuntimeModuleBindingsFollowTheirModule` covers the six `api`/`sync`/`devices` bindings
  starting → `unavailable`, failed → `failed_precondition`, ready → the value;
  `TestRuntimeModuleServiceFailuresAreInternal` covers a failing service → `internal` with its cause.
  `TestBackupBindingsFollowTheBackupModule` covers `GetSQLiteStatus` and the three backup
  bindings the same way, `TestBackupServiceFailuresAreInternal` a closed database, a failing
  dialog or an unknown database path → `internal` with its cause, and
  `TestConfirmBackupImportNotReadyKeepsThePendingPreview` that a refused confirmation writes no
  restore point and leaves the pending preview as it was.
  `TestReportFrontendErrorIsRecordedWhateverTheModulesState` records a report while every module
  starts and after they failed; `TestShellBindingsNeverWaitForAModule` does the same for the
  pickers, the MyAnimeList lookups and the JDownloader limit, and
  `TestPickersAnswerCancelPathOrInternal` pins a cancelled dialog (`""`), a failing one and a
  missing picker (`internal`). `TestDialogSelectionTreatsACancelAsNoSelection` pins the real
  dialogs' side: Wails v3 returns `cancelled by user` from a dismissed Windows dialog, which
  `dialogSelection` turns into `""`.

## Events

Forwarded from `events.Bus` to the WebView by `register*RuntimeEventBridge` (a mapped DTO, or the
event itself for the download and season families), or emitted directly:

| Event | Published when | Consumers |
|---|---|---|
| `bridge.readiness` | a module changes readiness (`ModuleReadiness` DTO) | the frontend readiness gate (ADR-032 §4, task T3) |
| `anime.changed` | an anime save commits (`contracts.AnimeChangedNotice`) | `BRIDGE_INVALIDATIONS` → Today, the catalog list, every anime detail and both watch histories (`../anime/overview.md`) |
| `sync.device_acknowledged` | a device acknowledges the changelog | `BRIDGE_INVALIDATIONS` → the paired-device list (`../devices/overview.md`) |
| `download.*` (`downloadRuntimeEventNames`) | a download run, episode or JD status changes | `BRIDGE_INVALIDATIONS` → the download schedule and run history (`../downloads/overview.md`) |
| `season.matching_*` (`seasonRuntimeEventNames`) | a season matching run progresses | the season store's progress through `BRIDGE_SEASON_SOURCE` (sanctioned exceptions); `season.matching_finished` → `BRIDGE_INVALIDATIONS` (the intake rows) |
| `episode.durations_reanalysis_progress` | an episode duration reanalysis advances | episode duration runtime source |
| `updates.changed` | the update center's snapshot changes (no payload; download progress notifies at most every 250 ms) | `BRIDGE_INVALIDATIONS` → the update status query (`../../cross-cutting/async-state.md`, `../settings/overview.md`) |
| `activity.recorder`, `schedule.run_settled`, `schedule.missed_settled`, `notification.archived`, `notification.navigate`, `pairing.token-consumed` | the matching shell action happens | Activity, scheduler, notification center; `pairing.token-consumed` → `BRIDGE_INVALIDATIONS` (pairing token and paired-device list) |

## Storage

The shell owns no table. It opens `bridge.db` once through `bootstrapBridgeDB`
(`cross-cutting/persistence.md`) and hands the handle to each context's store; readiness lives in
memory and starts over with every process.

## Invariants

- Only `internal/desktop` imports Wails (`.golangci.yml` → `wails-confined-to-edge`).
- Only `internal/desktop` and the module handles import `internal/lifecycle` and `internal/modules`
  (`.golangci.yml` → `readiness-owned-by-composition-root`); the `Writer` stays in the composition
  root.
- `unavailable` and `failed_precondition` have no exported constructor; only `internal/modules`
  produces them (`readinessError`).
- Every exported `App` method calls a handle's `Use`, and none returns a string status or a slice
  without an error (`tools/checkarchitecture`, rules `binding-uses-handle` and `binding-signature`).
  Legacy bindings are listed in `tools/checkarchitecture/baseline.yaml`; a stale entry fails and the
  message names it. The count is printed on every run. `lefthook.yml` runs the check in pre-commit
  whenever a Go file or any `tools/checkarchitecture/` file (the baseline included) is staged, and in
  `pre-merge-commit` always.
- `internal/apperr` codes equal `internal/apperr/error-codes.json` (`TestCodesMatchTheSharedJSON`).
- In-app updates run only for a Windows release build and accept only manifests signed by the
  embedded key (`TestUpdatesEnabledOnlyForWindowsReleaseStamps`,
  `TestEmbeddedUpdaterPublicKeyIsEd25519`). They need the per-user install
  (`build/windows/nsis/project.nsi`, `WAILS_INSTALL_SCOPE "user"`): the swap runs with the app's
  unelevated token. The uninstall key name in `app_updater_registry_windows.go` mirrors that
  script's `UNINST_KEY_NAME`.

## In-app updates

`updates.Center` (`internal/updates/center.go`) owns one `Status` snapshot (`Enabled`,
`CurrentVersion`, `State`, `LastCheckedAt`, `Release`, `Progress`, `Failure`) and the commands that
change it. The desktop shell maps the snapshot to `UpdateStatus` (`app_updates.go`) and emits
`updates.changed`, an event without payload; the frontend reads the snapshot again on every event.

States: `idle`, `checking`, `up-to-date`, `available`, `downloading`, `verifying`, `ready`. The
updater's own "installing" step reports as `verifying`.

```mermaid
stateDiagram-v2
    state "up-to-date" as up_to_date
    [*] --> idle
    idle --> checking: Check
    up_to_date --> checking: Check
    available --> checking: Check
    checking --> up_to_date: no newer release
    checking --> available: release found
    checking --> idle: failed (returns to the starting state)
    available --> downloading: Download
    downloading --> verifying: verifying event
    verifying --> ready: staged
    downloading --> available: failed
    verifying --> available: failed
    ready --> ready: Restart fails (Failure recorded)
    ready --> [*]: Restart (Bridge quits into the new version)
```

- Commands return at once and run the updater on their own goroutine. A command that does not fit
  the current state is ignored: `Check` runs from `idle`, `up-to-date` and `available`; `Download`
  only from `available`; `Restart` only from `ready` and once at a time. A center built disabled
  (a development build, or an updater that failed to initialize) ignores every command and reports
  `Enabled: false` with the running version; the tray item does not exist.
- A failed step records a `Failure` (`Seq`, `Stage`, `Message`) and steps back: a failed check
  returns to the state it started from, a failed download or verification to `available`, a failed
  restart stays `ready`. `Seq` grows with every failure, so the frontend shows each failure once.
  A failed download takes its `Stage` (`download`, `verify` or `install`) from the updater's error
  event for the same message, waiting up to 500 ms for it, else from the last step seen.
- Progress, verifying and installing events from the updater are accepted only while the updater is
  in the matching step, so a late event from an earlier attempt cannot move a retry. Progress
  notifies at most every 250 ms.
- `RunAutoCheck` runs a silent check one minute after startup and every 24 hours until the
  application context ends. Each tick reads the persisted `system.auto_update_check` (default on)
  and skips the check when it is off or the read fails. A failed automatic check records no
  `Failure`. The automatic check never downloads or installs.
- The tray item "Buscar actualizaciones" (`openUpdatesTab`) shows the window, emits
  `notification.navigate` with `/settings?tab=updates` and then calls `Check`.
- Wails opens no update window (`Window: updater.WindowNone`); the Updates tab in Settings is the
  whole interface.

```mermaid
sequenceDiagram
    participant UI as Settings › Updates
    participant App as App bindings (shell handle)
    participant C as updates.Center
    participant W as Wails updater
    UI->>App: CheckForUpdates
    App->>C: Check
    C-->>UI: updates.changed (checking)
    C->>W: Check
    W-->>C: release
    C-->>UI: updates.changed (available)
    UI->>App: DownloadUpdate
    App->>C: Download
    C->>W: DownloadAndInstall
    W-->>C: progress events
    C-->>UI: updates.changed (downloading, throttled)
    W-->>C: verifying event
    C-->>UI: updates.changed (verifying)
    W-->>C: staged
    C-->>UI: updates.changed (ready)
    UI->>App: RestartToUpdate
    App->>C: Restart
    C->>W: Restart
```

## Frontend

- The bindings are generated by `wails3 generate bindings` into `frontend/bindings/` (untracked, one
  folder per Go import path; `generate:bindings`, also run by `postinstall`).
  `frontend/bindings/autoreas-bridge/internal/desktop/app.ts` holds the 127 `App` functions and the
  `models.ts` beside it (and under `api/contracts`, `observability/*`, `anime`, `season`) the DTO
  classes, with `createFrom`. `frontend/src/infrastructure/**` calls them, through `invokeGoBinding`
  (`frontend/src/infrastructure/wails-bindings.helpers.ts`). No feature or shared file imports
  generated code; `frontend/async-state-baseline.json` holds 0 entries
  (`../../cross-cutting/async-state.md`, "Known drift"). A call is an HTTP POST to `/wails/runtime`
  from `@wailsio/runtime` (exact version `3.1.0`, the Wails version), so a binding is callable as soon
  as the page is served; v3 has no `window.go` and no `window.runtime`.
- Host detection: `hasWailsHost()` (`frontend/src/shared/helpers/wails-host.helpers.ts`) is true once
  `window._wails.environment` exists. The host injects it after navigation completes (`runtime.Core`:
  `{ OS, Arch, Debug }`); the runtime package only creates an empty `window._wails`, so that object
  proves nothing. `invokeGoBinding` and `createRuntimeSubscription` wait for it up to
  `WAILS_BINDINGS_TIMEOUT_MS` (5 s) and otherwise take the adapter's explicit fallback, which is what
  tests, a plain browser and `render:smoke` get. `openInDefaultBrowser` opens `Browser.OpenURL` only
  with a host.
- Events: `onWailsEvent` (`wails-bindings.helpers.ts`) wraps `Events.On` and hands the listener the
  `WailsEvent.data`, the single argument every Go emit passes.
- Coded failures: a failed call rejects with an error whose `message` is the Go error text and whose
  `cause` is the `marshalBindingError` JSON; `parseBridgeError`
  (`infrastructure/bridge-error/bridge-error.helpers.ts`) reads `cause.code` / `cause.message` and maps
  everything else to `internal` with the message.
- Type seams: the generator types a Go pointer field `T | null`; `narrowBinding` and
  `toStringRecord` in `wails-bindings.helpers.ts` keep the contracts' optionality where they differ.
- Tests: `src/test/setup.ts` mocks the `desktop/app` module and `vite.config.ts` aliases
  `@wailsio/runtime` to `src/test/wails-runtime.stub.ts`; `installWailsHost`, `installWailsEvents` and
  `installWailsBrowser` (`src/test/wails-host.test-support.ts`) are the one seam standing in for the host.
- Event subscriptions live in the runtime sources under `frontend/src/infrastructure/*-source/`
  (`createRuntimeSubscription`), the `activity.recorder` stream included
  (`infrastructure/activity-recorder-source/`, the `ActivityRecorderSource` port in
  `shared/contracts/activity-recorder.types.ts`, built once as `BRIDGE_ACTIVITY_RECORDER_SOURCE`).
- Frontend errors: `infrastructure/error-reporting/frontend-error-source.helpers.ts` sends a report
  through `ReportFrontendError` (`unavailable` at once when the binding is not attached) and builds the
  shared throttled reporter; `shared/error-reporting` reads it as `BRIDGE_FRONTEND_ERROR_REPORTER`
  from `shared/query/bridge-runtime/bridge-runtime.constants.ts` and drops any failure of the send.
- Readiness: `GetReadiness()` returns `{ modules: [{ module, state, reason? }] }` and
  `bridge.readiness` carries one `{ module, state, reason? }`. The readiness source
  (`frontend/src/infrastructure/readiness/`) reads both, the readiness gate in
  `frontend/src/shared/query/readiness-gate/` holds a gated query while its module starts, and
  `frontend/src/infrastructure/bridge-error/` parses the JSON failure string into a `BridgeError`
  (`../../cross-cutting/async-state.md`).
- Backup module: `infrastructure/backup-source/backup-source.helpers.ts` implements the
  `BackupSource` port (`shared/contracts/backup.types.ts`) and rejects every failure as a
  `BridgeError`; it is built once as `BRIDGE_BACKUP_SOURCE`. The rail chip
  (`features/navigation/SyncStatusChip`) reads `GetSQLiteStatus` through `useBridgeQuery` gated on
  `backup` (no chip while it loads, the failure message in danger), and the backup panels
  (`features/backup/**`) run export, preview and confirm through `useBridgeMutation`, with their
  copy unchanged.
- Loading, empty and failure rendering per screen belongs to each context's page.

## Entry points

| Trigger | Entry |
|---|---|
| Process start | `main.go` → `desktop.Run` → `application.New` → `appLifecycle.ServiceStartup` → `App.startup` (`internal/desktop/shell.go`, `app.go`) |
| Process exit | `appLifecycle.ServiceShutdown` → `App.shutdown` (`internal/desktop/shell.go`, `app.go`) |
| Second launch | `App.onSecondInstanceLaunch` (`internal/desktop/app.go`) |
| Tray "Buscar actualizaciones" | `App.checkForUpdates`, set to `openUpdatesTab` by `Run` when the center is enabled (`internal/desktop/shell.go`, `app_updates.go`) |
| Update tab commands | `internal/desktop/app_updates.go` `GetUpdateStatus`, `CheckForUpdates`, `DownloadUpdate`, `RestartToUpdate` (handle `shell`), `GetAutoUpdateCheckEnabled`, `SetAutoUpdateCheckEnabled` (handle `settings`) |
| Automatic update check | `App.startUpdateAutoCheck` → `updates.Center.RunAutoCheck` (`internal/desktop/app.go` `startup`) |
| Updater swap helper | the same exe relaunched with `WAILS_UPDATER_HELPER=1`; `application.New` handles it first and exits |
| Readiness | `internal/desktop/app_readiness.go` `GetReadiness`, event `bridge.readiness` |
| Today schedule and day badges | `internal/desktop/app_runtime.go` `GetEpisodeSchedule`, `GetEpisodeDayCounts` (handle `episodes`) |
| Editor durations card (section, re-analysis, cancel, save) | `internal/desktop/app_episode_editor.go` `GetEpisodeDurationSection`, `ReanalyzeEpisodeDurations`, `CancelEpisodeReanalysis`, `SaveEpisodeDurations` (handle `episodes`) |
| Today row writes, Editor restore and repeat, Daily Board Ver hoy | `internal/desktop/app_runtime.go` `AdjustWatchedEpisodes`, `SetAnimeState`, `SetAnimeDays`, `SoftDeleteAnime`, `RestoreAnime`, `RepeatAnime`, `app_season_availability.go` `SendSeasonAnimesToVerHoy` (handle `episodes`); `../episodes/overview.md` |
| Devices page (pairing, paired devices, reconcile, pending syncs) | `internal/desktop/app_runtime.go` `GetEffectiveAddress` (handle `api`), `GetPairingToken`, `GetConnectedDevices`, `UnpairDevice` (handle `devices`), `TriggerReconcile`, `GetSyncingAnimeItems` (handle `sync`); `../devices/overview.md` |
| Rail SQLite status chip, backup export and import | `internal/desktop/app_runtime.go` `GetSQLiteStatus`, `app_backup.go` `ExportBackup`, `app_backup_import.go` `PreviewBackupImport`, `ConfirmBackupImport` (handle `backup`) |
| Frontend error report | `internal/desktop/app_frontend_errors.go` `ReportFrontendError` (handle `shell`) |
| Native pickers, MyAnimeList lookup, JDownloader limit | `internal/desktop/app_preferences.go` `PickFile`, `PickFolder`, `app_myanimelist.go` `SearchMyAnimeList`, `GetMyAnimeListDetail`, `app_download_concurrency.go` `GetJDMaxSimultaneousDownloads` (handle `shell`) |
| Settings (library root, auto-start, API address, episode rename, season check time) | `internal/desktop/app_preferences.go`, `app_library_root.go`, `app_api_address.go`, `app_download_rename.go`, `app_season_check_time.go` (handle `settings`); `../settings/overview.md` |
| Activity screen (feed, chart, drawer reads, pin) | `internal/desktop/app_activity_feed.go`, `app_activity_read.go`, `app_activity_pin.go` (handle `observability`); `../observability/overview.md` |
| Notification center and rail badge | `internal/desktop/app_notification_center.go` (handle `notifications`); `../notifications/overview.md` |
| Season screens (intake, matching, grading, selection, ordering, history) | `internal/desktop/app_season*.go`, `app_preferences.go` `GetSeasonMode` (handle `season`); `../season/overview.md` |
| Downloads screen, missed-day notice, auto-download chip | `internal/desktop/app_download*.go` (handle `downloads`); `../downloads/overview.md` |
| Any other Wails binding | the exported `App` method in `internal/desktop/app_<context>*.go` |

## Known drift

- None for the bindings: every exported `App` method answers through a module handle, and
  `tools/checkarchitecture/baseline.yaml` is `violations: []` (`go run ./tools/checkarchitecture`
  prints `binding baseline: 0 entries`).
- The pickers read through `BRIDGE_PICKER_SOURCE` (`infrastructure/picker-source/`): `""` is a
  cancel and a failed dialog rejects, which each picker shows as a danger toast with the bridge's
  message. `metadata-lookup-source` still turns a rejected lookup into the `error` outcome carrying
  the binding's message, which the lookup modal shows.
- ADR-018's field count (~110) predates this page; `App` grew by one field, `modules`.
