import { createActivityRecorderSource } from '../../../infrastructure/activity-recorder-source/activity-recorder-source.helpers';
import { ANIME_CHANGED_EVENT_NAME } from '../../../infrastructure/anime-runtime-source/anime-runtime-source.constants';
import {
  DEVICE_ACKNOWLEDGED_EVENT_NAME,
  PAIRING_TOKEN_CONSUMED_EVENT_NAME,
} from '../../../infrastructure/bridge-runtime-source/bridge-runtime-source.constants';
import { backupSource } from '../../../infrastructure/backup-source/backup-source.helpers';
import { createActivityFeedSource } from '../../../infrastructure/bridge-runtime-source/activity-feed-source.helpers';
import { createActivityWailsSource } from '../../../infrastructure/bridge-runtime-source/activity-source.helpers';
import { createAnimeSource } from '../../../infrastructure/bridge-runtime-source/anime-source.helpers';
import { createAnimeDesktopActionsSource, createAnimeEditorSource } from '../../../infrastructure/bridge-runtime-source/anime-editor-source.helpers';
import { createDevicesSource } from '../../../infrastructure/bridge-runtime-source/devices-source.helpers';
import {
  DOWNLOAD_RUN_EVENT_NAMES,
  MISSED_SCHEDULE_SETTLED_EVENT_NAME,
} from '../../../infrastructure/download-runtime-source/download-runtime-source.constants';
import { createDownloadsSource } from '../../../infrastructure/download-runtime-source/downloads-source.helpers';
import { createEpisodeDurationRuntimeSource } from '../../../infrastructure/bridge-runtime-source/episode-duration-runtime-source.helpers';
import { createEpisodesSource } from '../../../infrastructure/bridge-runtime-source/episodes-source.helpers';
import { frontendErrorReporter } from '../../../infrastructure/error-reporting/frontend-error-source.helpers';
import { metadataLookupSource } from '../../../infrastructure/metadata-lookup-source/metadata-lookup-source.helpers';
import { createNotificationCenterSource } from '../../../infrastructure/notification-center-source/notification-center-source.helpers';
import { NOTIFICATION_ARCHIVED_EVENT_NAME, NOTIFICATION_EVENT_NAME } from '../../../infrastructure/notification-source/notification-source.constants';
import { createNotificationSource } from '../../../infrastructure/notification-source/notification-source.helpers';
import { createPickerSource } from '../../../infrastructure/picker-source/picker-source.helpers';
import { createReadinessSource } from '../../../infrastructure/readiness/readiness-source.helpers';
import { SEASON_MATCHING_FINISHED_EVENT_NAME } from '../../../infrastructure/season-source/season-source.constants';
import { createSeasonSource } from '../../../infrastructure/season-source/season-source.helpers';
import { createSettingsSource } from '../../../infrastructure/settings-source/settings-source.helpers';
import { UPDATES_CHANGED_EVENT_NAME } from '../../../infrastructure/updates-source/updates-source.constants';
import { createUpdatesSource } from '../../../infrastructure/updates-source/updates-source.helpers';
import { createRuntimeEventSource } from '../../../infrastructure/wails-bindings.helpers';
import { createInvalidationRegistry } from '../invalidation-bridge/invalidation-bridge.helpers';
import { createBridgeQueryClient } from '../query-client/query-client.helpers';
import {
  ANIME_LIST_KEY,
  animeKeys,
  DEVICES_CONNECTED_KEY,
  DEVICES_PAIRING_TOKEN_KEY,
  DOWNLOADS_RUNS_KEY,
  DOWNLOADS_SCHEDULE_KEY,
  episodesKeys,
  NOTIFICATIONS_UNREAD_COUNT_KEY,
  notificationsKeys,
  SEASON_ANIMES_KEY,
  updatesKeys,
} from '../query-keys/query-keys.constants';
import { createReadinessGate } from '../readiness-gate/readiness-gate.helpers';

// The one composition module of `shared/query` (ADR-032 §4): the only file here
// that imports `infrastructure/**`. Every other `shared/query` file depends on
// ports; `src/app` only mounts `BridgeQueryProvider` with these values, and
// feature hooks read each context's source from here.

/** The app's one query client, with the Bridge IPC defaults. */
export const BRIDGE_QUERY_CLIENT = createBridgeQueryClient();

/** The app's one readiness gate, over the Wails `GetReadiness` + `bridge.readiness` adapter. */
export const BRIDGE_READINESS_GATE = createReadinessGate(createReadinessSource());

/**
 * The app's one frontend error reporter, over the `ReportFrontendError` adapter
 * (served by the always-ready shell handle); `shared/error-reporting` reads it here.
 */
export const BRIDGE_FRONTEND_ERROR_REPORTER = frontendErrorReporter;

/**
 * The backup module's bindings: the SQLite status the rail chip reads and the
 * backup export and import commands of Settings.
 */
export const BRIDGE_BACKUP_SOURCE = backupSource;

/** The Wails runtime events the invalidation bridge listens through. */
export const BRIDGE_EVENT_SOURCE = createRuntimeEventSource();

/** The episodes module's reads (`GetEpisodeSchedule`, `GetEpisodeDayCounts`) and commands (progress, state, restore, repeat), for Today and the Editor. */
export const BRIDGE_EPISODES_SOURCE = createEpisodesSource();

/** The Editor durations card's reads and commands, served by the episodes module. */
export const BRIDGE_EPISODE_DURATIONS_SOURCE = createEpisodeDurationRuntimeSource();
/**
 * The anime module's reads (`GetAnimes`, `GetAnimeDetail`, the two watch-history
 * pages, `GetAnimeCover`), for the Catalog, the anime detail page and History,
 * and the cover preview (`PreviewAnimeCover`) of the Editor and the create form.
 */
export const BRIDGE_ANIME_SOURCE = createAnimeSource();

/**
 * The anime module's Editor and create bindings: the record, its save and
 * deactivate, the schedule board and its apply, and the batch create, with the
 * strict catalog list of `BRIDGE_ANIME_SOURCE`.
 */
export const BRIDGE_ANIME_EDITOR_SOURCE = createAnimeEditorSource(BRIDGE_ANIME_SOURCE);

/** The anime module's four desktop actions: open or copy an anime's page or folder. */
export const BRIDGE_ANIME_DESKTOP_ACTIONS_SOURCE = createAnimeDesktopActionsSource();

/** The Devices page's bindings: the `api`, `devices` and `sync` modules' reads and commands. */
export const BRIDGE_DEVICES_SOURCE = createDevicesSource();

/** The Activity screen's pin and detail reads, served by the `observability` module. */
export const BRIDGE_ACTIVITY_SOURCE = createActivityWailsSource();

/** The Activity feed's page, overview and drawer reads, served by the `observability` module. */
export const BRIDGE_ACTIVITY_FEED_SOURCE = createActivityFeedSource();

/**
 * The live recorder stream (`activity.recorder`), served by the `observability`
 * module: the Activity feed's and the run story's debounced refreshes subscribe
 * to it (sanctioned exceptions in `frontend/async-state-exceptions.json`).
 */
export const BRIDGE_ACTIVITY_RECORDER_SOURCE = createActivityRecorderSource();

/** The `settings` module's bindings: the library root, auto-start, keymap and daily season check time reads and commands. */
export const BRIDGE_SETTINGS_SOURCE = createSettingsSource();

/** The update commands of Settings › Updates, served by the always-ready shell handle. */
export const BRIDGE_UPDATES_SOURCE = createUpdatesSource();

/** The notification center's reads and commands, served by the `notifications` module. */
export const BRIDGE_NOTIFICATION_CENTER_SOURCE = createNotificationCenterSource();

/**
 * The `notifications` module's push stream (`notification.push`, `.archived`,
 * `.navigate`), for the UI projections the registry cannot express: toasts, the
 * center's in-place archive and the navigation command.
 */
export const BRIDGE_NOTIFICATION_PUSH_SOURCE = createNotificationSource();

/** The native folder and image-file pickers, served by the always-ready shell module; `''` is a cancel, a failed dialog rejects. */
export const BRIDGE_PICKER_SOURCE = createPickerSource();

/** The MyAnimeList search and detail lookups, served by the shell's metadata client. */
export const BRIDGE_METADATA_LOOKUP_SOURCE = metadataLookupSource;

/** The season screens' reads and commands, served by the `season` module: the one shared season adapter. */
export const BRIDGE_SEASON_SOURCE = createSeasonSource();

/** The Downloads screen's reads and commands, served by the `downloads` module (the rename opt-in by `settings`, the JDownloader limit by the shell). */
export const BRIDGE_DOWNLOADS_SOURCE = createDownloadsSource();

/**
 * Every context's event→invalidation rules, the one place a context registers
 * them as it migrates (ADR-032, task T4 onward). Episodes: every committed anime
 * change (`anime.changed`, from any writer: this window, mobile, the REST API,
 * downloads) can move a row between days or change a day count. Anime: the same
 * change edits what the catalog list, an anime's detail and the watch histories
 * show; covers stay cached (one change would re-read every cover on screen), and
 * the Editor's `animeEditorKeys` record is never invalidated under its draft. Devices: a
 * consumed pairing token means a new device paired, so the token is spent and
 * the device list grew; a device acknowledgment advances that device's last sync.
 * Notifications: every pushed notification is a new unread record (the badge and
 * the center's first page read again); an archive lowers the unread count.
 * Season: a finished matching run is the one authoritative reload of the open
 * season's intake rows.
 * Downloads: every run event (started, progress, an episode, a failure, the
 * settled run) re-reads the schedule and the run history; a settled missed day
 * re-reads only the schedule, since settling a day is not a run. A refetch
 * cancels the one in flight, so only the latest read's answer applies.
 */
export const BRIDGE_INVALIDATIONS = createInvalidationRegistry([
  {
    event: ANIME_CHANGED_EVENT_NAME,
    queryKeys: [
      episodesKeys.all,
      ANIME_LIST_KEY,
      animeKeys.key('detail'),
      animeKeys.key('watch-history'),
      animeKeys.key('anime-watch-history'),
    ],
  },
  { event: PAIRING_TOKEN_CONSUMED_EVENT_NAME, queryKeys: [DEVICES_PAIRING_TOKEN_KEY, DEVICES_CONNECTED_KEY] },
  { event: DEVICE_ACKNOWLEDGED_EVENT_NAME, queryKeys: [DEVICES_CONNECTED_KEY] },
  { event: NOTIFICATION_EVENT_NAME, queryKeys: [notificationsKeys.all] },
  { event: NOTIFICATION_ARCHIVED_EVENT_NAME, queryKeys: [NOTIFICATIONS_UNREAD_COUNT_KEY] },
  { event: SEASON_MATCHING_FINISHED_EVENT_NAME, queryKeys: [SEASON_ANIMES_KEY] },
  ...DOWNLOAD_RUN_EVENT_NAMES.map((event) => ({ event, queryKeys: [DOWNLOADS_SCHEDULE_KEY, DOWNLOADS_RUNS_KEY] })),
  { event: MISSED_SCHEDULE_SETTLED_EVENT_NAME, queryKeys: [DOWNLOADS_SCHEDULE_KEY] },
  { event: UPDATES_CHANGED_EVENT_NAME, queryKeys: [updatesKeys.all] },
]);
