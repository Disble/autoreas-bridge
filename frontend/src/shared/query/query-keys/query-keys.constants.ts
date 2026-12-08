import { defineQueryKeys } from './query-keys.helpers';

// Each migrated context's key factory lives here, in `shared/query`, because the
// invalidation rules in `bridge-runtime.constants.ts` name its prefix and shared
// code cannot import features (ADR-032 §4).

/**
 * Keys of the episodes module's reads (Today): `episodesKeys.key('schedule', day)`
 * and `episodesKeys.key('day-counts')`; `episodesKeys.all` is their common prefix.
 */
export const episodesKeys = defineQueryKeys('episodes');

/**
 * Keys of the anime module's reads: `animeKeys.key('list')` (the catalog the
 * Catalog page and the History filters share), `animeKeys.key('detail', animeId)`,
 * `animeKeys.key('cover', animeId)`, `animeKeys.key('watch-history', request)` and
 * `animeKeys.key('anime-watch-history', request)`; `animeKeys.all` is their common
 * prefix.
 */
export const animeKeys = defineQueryKeys('anime');

/** Key of the catalog list, shared by the Catalog page, the History status/type filters, the Editor rail and the create name check. */
export const ANIME_LIST_KEY = animeKeys.key('list');

/**
 * The Editor's anime-module reads: one anime's editable record and the schedule
 * board. Their own prefix keeps the catalog's invalidations from reloading a
 * record the Editor holds a draft over.
 */
export const animeEditorKeys = defineQueryKeys('anime-editor');

/**
 * Keys of the Devices page's reads, served by the `api`, `devices` and `sync`
 * modules: `devicesKeys.key('effective-address')`, `devicesKeys.key('pairing-token')`,
 * `devicesKeys.key('connected')` and `devicesKeys.key('syncing-anime', refreshToken)`;
 * `devicesKeys.all` is their common prefix.
 */
export const devicesKeys = defineQueryKeys('devices');

/** Key of the live pairing token; a consumed token invalidates it (`BRIDGE_INVALIDATIONS`). */
export const DEVICES_PAIRING_TOKEN_KEY = devicesKeys.key('pairing-token');

/** Key of the paired-device list; a pairing or a device acknowledgment invalidates it (`BRIDGE_INVALIDATIONS`). */
export const DEVICES_CONNECTED_KEY = devicesKeys.key('connected');

/**
 * Keys of the Activity screen's reads, served by the `observability` module:
 * `activityKeys.key('feed', query)`, `activityKeys.key('overview', ...inputs)` and
 * one by-id read per detail, `activityKeys.key(<read>, id)`; `activityKeys.all` is
 * their common prefix.
 */
export const activityKeys = defineQueryKeys('activity');

/**
 * Keys of the backup module's reads: `backupKeys.key('sqlite-status')`, the rail
 * chip's database ping; `backupKeys.all` is their common prefix.
 */
export const backupKeys = defineQueryKeys('backup');

/**
 * Keys of the settings module's reads (Settings page): `settingsKeys.key('library-root')`
 * and `settingsKeys.key('auto-start')`; `settingsKeys.all` is their common prefix.
 */
export const settingsKeys = defineQueryKeys('settings');

/** Key of the daily season check time, read by the season intake panel and written by its time field. */
export const SETTINGS_SEASON_CHECK_TIME_KEY = settingsKeys.key('season-check-time');

/**
 * Keys of the notifications module's reads: `notificationsKeys.key('unread-count')`
 * (the rail badge and the center header), `notificationsKeys.key('list', filters)`
 * (the center's first page) and `notificationsKeys.key('detail', id)` (the open
 * record); `notificationsKeys.all` is their common prefix.
 */
export const notificationsKeys = defineQueryKeys('notifications');

/** Key of the unread count; an archive invalidates it (`BRIDGE_INVALIDATIONS`). */
export const NOTIFICATIONS_UNREAD_COUNT_KEY = notificationsKeys.key('unread-count');

/** Keys of the season module's reads; `seasonKeys.all` is their common prefix. */
export const seasonKeys = defineQueryKeys('season');

/** Key of the open season's intake rows; a finished matching run invalidates it (`BRIDGE_INVALIDATIONS`). */
export const SEASON_ANIMES_KEY = seasonKeys.key('animes');
/**
 * Keys of the downloads module's reads (Downloads screen, the missed-day notice
 * and the Daily board's auto-download chip); `downloadsKeys.all` is their common prefix.
 */
export const downloadsKeys = defineQueryKeys('downloads');

/** Key of the schedule config; run events and a settled missed day invalidate it (`BRIDGE_INVALIDATIONS`). */
export const DOWNLOADS_SCHEDULE_KEY = downloadsKeys.key('schedule');

/** Key of the run history; run events invalidate it (`BRIDGE_INVALIDATIONS`). */
export const DOWNLOADS_RUNS_KEY = downloadsKeys.key('runs');

/** Key of the download config (rename opt-in, hoster priority); no event invalidates it. */
export const DOWNLOADS_CONFIG_KEY = downloadsKeys.key('config');

/** Key of the per-anime download readiness the schedule panel and the solo download share; no event invalidates it. */
export const DOWNLOADS_READINESS_KEY = downloadsKeys.key('readiness');

/** Keys of the update reads; `updates.changed` invalidates their prefix `updatesKeys.all` (`BRIDGE_INVALIDATIONS`). */
export const updatesKeys = defineQueryKeys('updates');

/** Key of the update snapshot Settings › Updates, the update toasts and the Settings rail chip share. */
export const UPDATES_STATUS_KEY = updatesKeys.key('status');
