import type { UpdateRelease, UpdateStatus } from '../../../../shared/contracts/updates.types';
import { formatRelativeTimeAgo } from '../../../../shared/datetime/datetime.helpers';
import {
  BULLET_LINE,
  BYTES_PER_MB,
  CHECK_BUTTON_LABEL,
  CHECKING_SECTION_DESCRIPTION,
  CHECKING_SECTION_TITLE,
  DEV_BUILD_LINE,
  DEV_SECTION_DESCRIPTION,
  DEV_SECTION_TITLE,
  DOWNLOAD_BAR_LABEL,
  DOWNLOADING_DESCRIPTION,
  HEADING_LINE,
  MONTH_ABBREVIATIONS,
  NEVER_CHECKED_LINE,
  READY_DESCRIPTION,
  SIGNATURE_NOTICE,
  UP_TO_DATE_TITLE,
  VERIFYING_DESCRIPTION,
  VERIFY_BAR_LABEL,
} from './updates-panel.constants';
import type { ReleaseNotesGroup, UpdatesButton, UpdatesPanelModel, UpdatesSection } from './updates-panel.types';

/**
 * Formats a byte count as megabytes with one decimal.
 * @param bytes The byte count.
 * @returns For example `50.0 MB`.
 */
export function formatMegabytes(bytes: number): string {
  return `${(bytes / BYTES_PER_MB).toFixed(1)} MB`;
}

/**
 * Formats an RFC 3339 time as `d MMM yyyy` (UTC, so the label never depends on the machine's zone).
 * @param value The RFC 3339 time.
 * @returns For example `2 Jan 2027`; `''` when the time is empty or unreadable.
 */
export function formatReleaseDate(value: string): string {
  const date = new Date(value);
  if (value === '' || Number.isNaN(date.getTime())) {
    return '';
  }
  return `${date.getUTCDate()} ${MONTH_ABBREVIATIONS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/**
 * Builds the release facts line, leaving out the parts the manifest did not carry.
 * @param release The release found.
 * @returns `Released <date> · <size>`, a shorter form, or `''` when nothing is known.
 */
export function formatReleaseLine(release: UpdateRelease): string {
  const date = formatReleaseDate(release.publishedAt);
  const size = release.size > 0 ? formatMegabytes(release.size) : '';
  if (date === '') {
    return size;
  }
  return size === '' ? `Released ${date}` : `Released ${date} · ${size}`;
}

/**
 * Chooses the primary button of the version row for the snapshot's step.
 * @param status The update snapshot.
 * @returns The label, the command a press runs, and whether it is pending or disabled.
 */
export function toUpdatesButton(status: UpdateStatus): UpdatesButton {
  if (!status.enabled) {
    return { label: CHECK_BUTTON_LABEL, action: null, isPending: false, isDisabled: true };
  }
  switch (status.state) {
    case 'checking':
      return { label: 'Checking…', action: 'check', isPending: true, isDisabled: false };
    case 'available':
      return { label: 'Download and install', action: 'download', isPending: false, isDisabled: false };
    case 'downloading':
      return { label: 'Downloading…', action: 'download', isPending: true, isDisabled: false };
    case 'verifying':
      return { label: 'Verifying…', action: 'download', isPending: true, isDisabled: false };
    case 'ready':
      return { label: 'Restart now', action: 'restart', isPending: false, isDisabled: false };
    default:
      return { label: CHECK_BUTTON_LABEL, action: 'check', isPending: false, isDisabled: false };
  }
}

/**
 * Builds the muted last-check line under the app name.
 * @param status The update snapshot.
 * @param now The current time in epoch milliseconds.
 * @returns The line to show.
 */
export function toCheckedLine(status: UpdateStatus, now: number): string {
  if (!status.enabled) {
    return DEV_BUILD_LINE;
  }
  const checkedAt = Date.parse(status.lastCheckedAt);
  if (status.lastCheckedAt === '' || Number.isNaN(checkedAt)) {
    return NEVER_CHECKED_LINE;
  }
  return `Checked ${formatRelativeTimeAgo(checkedAt, now)}`;
}

/**
 * Builds the status section of the snapshot's step.
 * @param status The update snapshot.
 * @returns The section, or `null` while idle (and for a release step without a release).
 */
export function toUpdatesSection(status: UpdateStatus): UpdatesSection | null {
  if (!status.enabled) {
    return { title: DEV_SECTION_TITLE, description: DEV_SECTION_DESCRIPTION, icon: 'code', tone: 'neutral', bar: null, showNotes: false };
  }
  if (status.state === 'checking') {
    return { title: CHECKING_SECTION_TITLE, description: CHECKING_SECTION_DESCRIPTION, icon: 'spinner', tone: 'neutral', bar: null, showNotes: false };
  }
  if (status.state === 'up-to-date') {
    return {
      title: UP_TO_DATE_TITLE,
      description: `${status.currentVersion} is the newest release on GitHub.`,
      icon: 'check',
      tone: 'success',
      bar: null,
      showNotes: false,
    };
  }
  const release = status.release;
  if (release === null) {
    return null;
  }
  switch (status.state) {
    case 'available': {
      const facts = formatReleaseLine(release);
      return {
        title: `Version ${release.version} is available`,
        description: facts === '' ? SIGNATURE_NOTICE : `${facts}. ${SIGNATURE_NOTICE}`,
        icon: 'download',
        tone: 'accent',
        bar: null,
        showNotes: true,
      };
    }
    case 'downloading':
      return { title: `Downloading ${release.version}`, description: DOWNLOADING_DESCRIPTION, icon: 'download', tone: 'accent', bar: toDownloadBar(status), showNotes: true };
    case 'verifying':
      return {
        title: `Verifying ${release.version}`,
        description: VERIFYING_DESCRIPTION,
        icon: 'shield',
        tone: 'accent',
        bar: { kind: 'indeterminate', label: VERIFY_BAR_LABEL },
        showNotes: true,
      };
    case 'ready':
      return { title: `Version ${release.version} is ready`, description: READY_DESCRIPTION, icon: 'shield', tone: 'success', bar: null, showNotes: true };
    default:
      return null;
  }
}

/**
 * Builds the download bar: real progress when the total is known, indeterminate otherwise.
 * @param status The update snapshot in the downloading step.
 * @returns The bar.
 */
function toDownloadBar(status: UpdateStatus): UpdatesSection['bar'] {
  const written = status.progress?.written ?? 0;
  const total = status.progress?.total ?? 0;
  if (total <= 0) {
    return { kind: 'indeterminate', label: formatMegabytes(written) };
  }
  return {
    kind: 'determinate',
    value: Math.min(100, (written / total) * 100),
    label: `${(written / BYTES_PER_MB).toFixed(1)} of ${formatMegabytes(total)}`,
  };
}

/**
 * Removes inline Markdown markers (bold, inline code, links) so the text can render as plain text.
 * @param text One Markdown line.
 * @returns The plain text.
 */
function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .trim();
}

/**
 * Turns a CHANGELOG section's Markdown into groups of plain-text bullets. Prose
 * lines are ignored, an indented line continues the bullet above it, and a
 * heading without bullets is dropped.
 * @param markdown The release notes.
 * @returns The groups, empty when the notes hold no bullets.
 */
export function parseReleaseNotes(markdown: string): readonly ReleaseNotesGroup[] {
  const groups: { heading: string; items: string[] }[] = [];
  let current: { heading: string; items: string[] } | null = null;
  let lastIsBullet = false;

  for (const line of markdown.split(/\r?\n/)) {
    const heading = HEADING_LINE.exec(line);
    if (heading !== null) {
      current = { heading: stripInlineMarkdown(heading[1]), items: [] };
      groups.push(current);
      lastIsBullet = false;
      continue;
    }
    const bullet = BULLET_LINE.exec(line);
    if (bullet !== null) {
      if (current === null) {
        current = { heading: '', items: [] };
        groups.push(current);
      }
      current.items.push(stripInlineMarkdown(bullet[1]));
      lastIsBullet = true;
      continue;
    }
    if (lastIsBullet && current !== null && /^\s+\S/.test(line)) {
      current.items[current.items.length - 1] += ` ${stripInlineMarkdown(line)}`;
      continue;
    }
    lastIsBullet = false;
  }

  return groups.filter((group) => group.items.length > 0);
}

/**
 * Assembles everything the panel renders for a loaded snapshot.
 * @param status The update snapshot.
 * @param now The current time in epoch milliseconds.
 * @returns The panel model.
 */
export function toUpdatesModel(status: UpdateStatus, now: number): UpdatesPanelModel {
  const section = toUpdatesSection(status);
  return {
    version: status.currentVersion,
    checkedLine: toCheckedLine(status, now),
    button: toUpdatesButton(status),
    section,
    notes: section?.showNotes === true && status.release !== null ? parseReleaseNotes(status.release.notes) : [],
    showAutoCheck: status.enabled,
  };
}
