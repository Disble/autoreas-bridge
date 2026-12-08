import { settingsKeys } from '../../../../shared/query/query-keys/query-keys.constants';

/** Query key of the stored automatic update check preference, served by the `settings` module. */
export const AUTO_UPDATE_CHECK_QUERY_KEY = settingsKeys.key('auto-update-check');

/** Bytes in one MB as the panel reports sizes. */
export const BYTES_PER_MB = 1024 * 1024;

/** Month abbreviations of the release date, indexed by `Date#getUTCMonth`. */
export const MONTH_ABBREVIATIONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Last-check line of a development build. */
export const DEV_BUILD_LINE = 'Development build';

/** Last-check line before any check ran since Bridge started. */
export const NEVER_CHECKED_LINE = 'Not checked since Bridge started';

/** Label of the idle and up-to-date primary button. */
export const CHECK_BUTTON_LABEL = 'Check for updates';

/** Signature sentence closing the available description. */
export const SIGNATURE_NOTICE = 'Bridge checks the download’s signature before installing it.';

/** Title of the development build section. */
export const DEV_SECTION_TITLE = 'Updates are off in development builds';

/** Description of the development build section. */
export const DEV_SECTION_DESCRIPTION = 'Only copies installed from a GitHub release update themselves. Install a release to try updates.';

/** Title of the checking step. */
export const CHECKING_SECTION_TITLE = 'Checking for updates…';

/** Description of the checking step. */
export const CHECKING_SECTION_DESCRIPTION = 'Asking GitHub for the newest release.';

/** Description of the downloading step. */
export const DOWNLOADING_DESCRIPTION = 'You can keep using Bridge while it downloads.';

/** Title of the up-to-date step. */
export const UP_TO_DATE_TITLE = 'You’re on the latest version';

/** Description of the verifying step. */
export const VERIFYING_DESCRIPTION = 'Checking the signature against the key built into Bridge.';

/** Description of the ready step. */
export const READY_DESCRIPTION =
  'Downloaded and verified. Restart Bridge to start using it. If you quit Bridge first, the download is discarded and runs again next time.';

/** Accessible name of the download progress bar. */
export const DOWNLOAD_BAR_LABEL = 'Download progress';

/** Accessible name of the verification bar. */
export const VERIFY_BAR_LABEL = 'Verifying the download';

/** Heading of the release notes block. */
export const NOTES_HEADING = 'What’s new';

/** Screen-reader label of the loading status region. */
export const UPDATES_LOADING_LABEL = 'Loading update status';

/** Title of the Alert shown when the update status cannot be read. */
export const UPDATES_UNAVAILABLE_TITLE = 'Updates unavailable';

/** Label of the automatic check switch. */
export const AUTO_CHECK_LABEL = 'Check for updates automatically';

/** Help text under the automatic check switch. */
export const AUTO_CHECK_HELP = 'Bridge checks when it starts and once a day. It never downloads or installs without you.';

/** Toast after the automatic check preference is saved. */
export const AUTO_CHECK_SAVED_MESSAGE = 'Automatic update check preference saved.';

/** Toast when the automatic check preference cannot be saved. */
export const AUTO_CHECK_ERROR_MESSAGE = 'Unable to update the automatic update check.';

/** Toast when an update command is rejected. */
export const UPDATE_COMMAND_ERROR_MESSAGE = 'Unable to start the update step.';

/** Heading line of a CHANGELOG section (`### Added`). */
export const HEADING_LINE = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;

/** Bullet line of a CHANGELOG section (`- item` or `* item`). */
export const BULLET_LINE = /^\s*[-*+]\s+(.*)$/;
