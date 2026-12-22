# Season — overview

The season context owns the seasonal premiere workflow: one open season at a time, its intake of
premiere names, matching each name to a provider page, availability checks, premiere grading, the
selection of which candidates become library animes, the weekday ordering of the approved ones, and
the closure snapshot kept for history. Its Wails bindings run through the `season` module handle
(ADR-032, `docs/adr/032-async-state-standard.md`).

For module readiness, failure codes and the `shared/query` layer, read
`../../cross-cutting/async-state.md`. For how the composition root wires it, read
`../desktop/overview.md`.

## Responsibility

- Owns: the `seasons` and `season_animes` tables, the season matching run and its
  `season.matching_*` events, the closure snapshot (`seasons.closure_json`).
- Does not own: the anime records a season creates or reorders (the `anime` context, reached through
  the `AnimeGateway` port), downloads of season animes (`internal/download`), notifications
  (`internal/notifications`), the daily availability check time (the settings store).

## Package map

| Package | Role |
|---|---|
| `internal/season` | the `Service` (lifecycle, intake reconcile, matching, recheck, grading, selection, ordering, provider search, restore), its ports (`ports.go`), the SQLite store (`sqlite_store.go`, `schema.go`), backup export and import |
| `internal/season/domain` | the `Season` and `SeasonAnime` aggregates, decisions and ordering rules |
| `internal/season/match` | name matching of an intake name against provider candidates |
| `internal/desktop/app_season*.go` | the Wails bindings, the board builders, the availability scheduler wiring |

## Ports and adapters

- Driving: the Wails bindings in `internal/desktop/app_season*.go` and `GetSeasonMode` in
  `app_preferences.go`; the HTTP rating route (`recordSeasonRating`).
- Driven (`internal/season/ports.go`): `Repository` (SQLite store), `NameSearcher` (provider
  searches), `AvailabilityReader` (provider episode availability), `AnimeGateway` (creates and
  updates library animes through the anime context).

## Readiness and failures

- Module handle: `modules.Handle[seasonServices]` (`internal/desktop/app_readiness.go`), holding the
  season service, the anime query the reads and boards use, and the settings store the create reads
  the library root from. `bindSeasonModule` (`app_season.go`) binds it after
  `wireSeasonMatchingEventBus`; `startup` then settles `season`: `ready` when the season service is
  wired, `failed` ("season service") when it is not. While `starting` every season binding returns
  `unavailable` ("season is starting"); after a failure, `failed_precondition` with the reason.
- Commands return `error`; reads return `(T, error)`. A refusal from the service (for example
  `season.ErrNoActiveSeason`, `ErrSeasonAlreadyOpen`, `ErrInvalidGrade`) is the binding's error and
  carries its message. A failed read is the binding's error, never an empty result.
- Outcomes that are results, not failures: no open season (`GetSeason` → `null`, `GetSeasonAnimes`
  → `[]`, `GetSeasonOrderingBoard` → an empty board, `GetSeasonMode` → `false`), an unknown past
  season (`GetPastSeason` → `null`, `GetSeasonOrderingSnapshot` → not recorded), a selection over
  quota (`ConfirmSeasonSelection` → `quotaExceeded: true`), and a recheck while a run is already in
  progress (`RecheckSeasonAvailability` → success).

## Events

| Event | Published when | Consumers |
|---|---|---|
| `season.matching_started` | a matching run opens, with its total | season source (`subscribeMatchingStarted`) |
| `season.matching_progress` | one intake row resolves, in its phase (`name_matching`, `availability_check`) | season source (`subscribeMatchingProgress`) |
| `season.matching_finished` | both phases of a run completed | season source (`subscribeMatchingFinished`); `BRIDGE_INVALIDATIONS` reads the open season's rows again (`SEASON_ANIMES_KEY`) |

## Storage

- `seasons`: `id`, `name`, `min_approval_grade` (default 4), `slots` (default 12), `status`
  (`'open'` or closed), `selection_confirmed_at`, `applied_at`, `closed_at`, `ordering_draft_json`,
  `closure_json` (SQL NULL when no board was captured), `created_at` (`internal/season/schema.go`).
- `season_animes`: one intake row per premiere name: `raw_name`, `match_status`, `matched_slug`,
  `match_candidates_json`, `availability`, `available_episodes`, `anime_id`, the grade columns,
  `skip_grading`, `consideration`, `metadata_json`, `last_checked_at`, `created_at`.

## Invariants

- At most one open season: the partial unique index `idx_seasons_single_open`.
- A closure stores a snapshot only from a successful board read; a failed read leaves the season open
  (`captureSeasonClosure`, `app_season_ordering.go`).
- Every season binding reads its services through the `season` handle
  (`TestSeasonBindingsFollowTheirModule`, `internal/desktop/app_season_module_test.go`).

## Frontend

- Screens and features: `frontend/src/features/season/ui/...` (intake, evaluation, selection,
  ordering, Daily board, history).
- Ordering board and closure snapshot: the ordering board reads the live board through
  `useBridgeQuery` (`seasonKeys.key('ordering-board')`, module `season`, no cache kept after unmount)
  and the closure snapshot through `frontend/src/shared/season/use-season-ordering-snapshot.ts`
  (`seasonKeys.key('ordering-snapshot', seasonId)`), the one snapshot query the ordering board, the
  Daily board history and the Overview lineup share. Both use the port's rejecting reads
  (`fetchOrderingBoard`, `fetchSeasonOrderingSnapshot`), so a module that is starting or failed, or a
  failed read, is a loading or failure state, never an empty board or an unrecorded season.
  `saveOrderingDraft`, `applySchedule` and `reopenOrdering` run through `useBridgeMutation`, and each
  command then re-reads the live board; the 600 ms draft autosave is unchanged. While an apply or a
  reset runs, the cards, Reset draft and Apply schedule are locked (`isEditingLocked`), because that
  re-read replaces the board. A rejected apply
  shows its message on the season banner (fallback `Failed to apply the schedule`) and the board
  still reloads, since the anime written before the failure stay written; a successful apply clears
  the banner.
- Provider search: an intake row's "Find on provider" lookup
  (`features/season/ui/IntakePanel/IntakeProviderLookup/`) reads through `useBridgeQuery` on
  `BRIDGE_SEASON_SOURCE` (module `season`, no cache kept for a superseded search). Each settled
  300 ms debounce is a new search, keyed `seasonKeys.key('provider-search', query, seq)`, so only the
  newest search is shown and retyping a settled query searches again. It uses the port's rejecting
  read `fetchProviderSearch`: while the module starts the lookup shows its loading state, and a failed
  module or search shows the modal's failure Alert with the reason, never a stand-in result.
- Source port: `SeasonSource` in `frontend/src/shared/contracts/season.types.ts`. Adapter:
  `frontend/src/infrastructure/season-source/season-source.helpers.ts`. A status command (create,
  slots, reconcile, matching, grading, discard and restore, create animes, the ordering draft) still
  resolves to `'ok'` or the failure's message, and to `'runtime unavailable'` when its binding never
  attaches; the season store reads that string. The `fetch*` reads (`fetchOrderingBoard`,
  `fetchSeasonOrderingSnapshot`, `fetchProviderSearch`) reject with a `BridgeError`. The outcome commands `sendToVerHoy`, `confirmSelection` and `applySchedule`, and
  the download pair `triggerSeasonDownloads` / `downloadSeasonAnimes`, reject instead with a
  `BridgeError` (`unavailable` when the binding never attaches), so their `useBridgeMutation`'s
  `onError` reports the failure: the Daily board's send and the ordering board's apply on the season
  banner, the selection's confirmation in a danger toast. Their results carry only outcomes:
  `ApplyScheduleResult.status` is `ok` or `partial`, `ConfirmSelectionResult.status` is `ok` or the
  quota overflow's reason (`quotaExceeded`), and `SendToVerHoyResult` is the download window alone.
  Season mode outside the Season screens is `useSeasonMode` (`shared/season/season-mode/`), the
  open-season query (`SEASON_CURRENT_KEY`) every Season screen reads.
- Ports from other contexts, all built once in `shared/query/bridge-runtime/bridge-runtime.constants.ts`:
  - Covers: every season list resolves covers through `BRIDGE_ANIME_SOURCE` (`SeasonCoverSource` is
    the shared `AnimeCoverSource`, `shared/anime-cover/anime-cover.types.ts`).
  - Desktop actions: the ordering cards and the selection rows open or copy an anime's page or
    folder through `BRIDGE_ANIME_DESKTOP_ACTIONS_SOURCE` (`features/season/desktop-actions/`,
    `useSeasonDesktopActions`, one `useBridgeMutation`). A rejected action (the anime module starting
    or failed included) or a non-ok result shows a danger toast with the bridge's message; a copy
    that worked shows its success toast, an open that worked stays silent.
  - Intake check time: `IntakeCheckTime` reads the daily check time through `BRIDGE_SETTINGS_SOURCE`
    (`useBridgeQuery`, `SETTINGS_SEASON_CHECK_TIME_KEY`, module `settings`) and saves it through
    `useBridgeMutation`, re-reading it on success. While the settings module starts the control is a
    labelled skeleton of its trigger, a failed module or read shows a compact danger Alert with the
    bridge's message, and a rejected save keeps the popover open and shows the message in a danger
    toast; an incomplete field is refused under the field without a call.
  - Intake library root: `useIntakePanel` reads it through `BRIDGE_SETTINGS_SOURCE.getLibraryRoot`
    under `settingsKeys.key('library-root')` (module `settings`), the cache entry the anime create
    form shares. Until it is read, or after its read failed, the root is `''`, which turns the default
    folder previews off.
  - Intake MyAnimeList lookup: `BRIDGE_METADATA_LOOKUP_SOURCE`.
  - Intake folder override: a row's folder picker opens through `BRIDGE_PICKER_SOURCE`
    (`useIntakeCreationCallbacks`). A cancelled dialog (`''`) records nothing; a failed one records
    nothing and shows a danger toast with the bridge's message.
- Query reads (`shared/query`): the port `SeasonQuerySource` (same file) holds the reads the queries
  call, `readSeason`, `readSeasonAnimes`, `readSeasons`, `readPastSeason` and `readPastSeasonAnimes`;
  each rejects with a `BridgeError` (`unavailable` while the module starts or the binding never
  attaches), never a fallback. The adapter is built once as `BRIDGE_SEASON_SOURCE`
  (`shared/query/bridge-runtime/bridge-runtime.constants.ts`). Keys: `seasonKeys`
  (`shared/query/query-keys/query-keys.constants.ts`): `current`, `animes` (`SEASON_ANIMES_KEY`,
  invalidated by `season.matching_finished`), `list`, `past/<id>`, `past-animes/<id>`,
  `ordering-snapshot/<id>`.
- `frontend/src/shared/season/` is the season state the screens share:
  - `useDisplayedSeason` and `useDisplayedSeasonAnimes` read the season and the rows the screens show:
    the open season's, or the past season's that the store's `viewSeasonId` names. Each caller picks
    when its read fetches: `mount` (Workspace, Overview: on every mount while stale), `once` (the
    Episodes-card rate action and the ordering board: only while nothing is cached), `never` (the
    Season nav badge, the Today banner and the rate action's season: cache only, so a Today-first
    start shows no season until the Season route loaded it). Season reads stay cached for the session
    (`gcTime: Infinity`); a viewed past season never goes stale.
  - `useSeasonList` reads the past-seasons history, only while no season is open.
  - `useSeasonLifecycleCommands` runs `createSeason` and `closeSeason` through `useBridgeMutation`; a
    success clears the banner and resolves after the season was read again.
  - `usePastSeasonView` enters a past season only once its season and rows both loaded (the live view
    stays meanwhile and after a failure) and leaves it by reading the live season again.
  - `useSeasonBannerSync` reports a read's new outcomes on the store's shared banner (`errorMessage`):
    a failure's message (the intake-rows reads that only need the rows loaded show the fixed
    `Failed to load intake rows`), and a success clears it where the read refreshes the screen. A
    failed refetch keeps the loaded data on screen next to the banner.
- The evaluation panel, the rate-anime modal, the selection board and the Daily board read through
  `shared/query` (`useDisplayedSeasonAnimes`, or `useDisplayedSeason` beside it) and write through
  `useBridgeMutation`; a successful mutation refreshes the season keys it moved, so no screen keeps
  its own copy of the rows. The Daily board history reads a closed season's stored board through the
  ordering-snapshot query (`useSeasonOrderingSnapshot`, one cached read per closed season under
  `ordering-snapshot/<id>`, so any other reader of that closure snapshot shares it).
- Intake reads displayed rows through `useDisplayedSeasonAnimes` (module `season`), overlays event-fed
  per-row matching progress in `intake-matching-overlay.helpers.ts`, and keeps cached rows visible
  with a banner on a failed refetch. Its commands run through `useBridgeMutation` and await the rows
  refetch before resolving; matching refreshes only when no run started. The discard notice follows
  the refresh. The global Undo toast restores through `useIntakeRestore`, waits for the live rows
  refetch and only then closes; its key includes the discard sequence.
- The season Zustand store (`shared/store/season-store/`) keeps UI state only: `viewSeasonId`,
  `readOnly`, `lastDiscard` with its sequence, the banner (`errorMessage`), `busyMessage`, and the
  matching run with its per-row event progress, cleared together with the run. It holds no season,
  no rows and no past-seasons list, and declares no command that fetches or refreshes them: those
  are `shared/query` reads (`useDisplayedSeason`, `useDisplayedSeasonAnimes`, `useSeasonList`) and
  mutations. The one backend subscription left (`connectSeasonMatchingStore`, on
  `BRIDGE_SEASON_SOURCE` by default) feeds the run state; the rows reload through the invalidation
  for the finished event. The long commands set
  `busyMessage` while they run: intake matching, anime creation and availability recheck, and the
  Daily board's recheck and send to Ver hoy.
- Viewing a past season switches `viewSeasonId` and `readOnly` only, and only once both past reads
  succeeded; the past season and its rows stay in the query cache the screens read them from. A read
  that settles after the user moved on is dropped, and a viewed past season is never refreshed live.
- Migrated to `shared/season`: `SeasonWorkspace`, `OverviewPanel/use-overview-panel.ts`,
  `OrderingBoard/use-ordering-board-store-bindings.ts`, `SeasonRateAction`, `TodaySeasonBanner`,
  `EvaluationPanel`, `RateAnimeModal`, `SelectionBoard`, `DailyBoard`,
  `features/navigation/SeasonNavBadge`.

## Entry points

| Trigger | Entry |
|---|---|
| Wails binding | `internal/desktop/app_season.go`, `app_season_availability.go` (`SendSeasonAnimesToVerHoy`, `TriggerSeasonDownloads`, `DownloadSeasonAnimes`), `app_season_check_time.go` (`GetSeasonCheckTime`, `SetSeasonCheckTime`, settings handle), `app_season_history.go`, `app_season_ordering.go`, `app_season_runtime.go`, `app_season_searcher.go`; `app_preferences.go` `GetSeasonMode` |
| Daily availability check | `internal/desktop/app_season_availability.go` (`startSeasonAvailability`) |
| REST | the season rating route (`recordSeasonRating`, `internal/desktop/app_season.go`) |

## Known drift

- None for the bindings: the season bindings that call other contexts answer through that
  context's module handle: `DownloadSeasonAnimes`, `TriggerSeasonDownloads` (downloads; a refusal
  such as a run already in progress is the binding's error, shown on the Daily Board banner),
  `SendSeasonAnimesToVerHoy` (episodes), `GetSeasonCheckTime`, `SetSeasonCheckTime` (settings).
- Every season screen reads and writes through `shared/query` ports, and the season store holds UI
  state only; no season file is left in `frontend/async-state-baseline.json`. The store's three
  matching subscriptions stay direct source subscriptions rather than `BRIDGE_INVALIDATIONS`
  entries: they are sanctioned in `frontend/async-state-exceptions.json` (per-row progress is a UI
  projection of each event, not stored data a query could re-read).
- `SeasonSource` no longer carries a fallback reader, a folder picker or the check time: the reads
  are `SeasonQuerySource` and the `fetch*` members, the picker is `BRIDGE_PICKER_SOURCE` and the
  check time is `BRIDGE_SETTINGS_SOURCE` (`app_season_check_time.go`, settings handle). The status
  commands keep their `'ok'`-or-message string, the one legacy shape left.
- `GetSeasonMode` (`app_preferences.go`) has no frontend caller: season mode is read from the
  open-season query.
