import { describe, expect, it } from 'vitest';
import type { UpdateState, UpdateStatus } from '../../../../../shared/contracts/updates.types';
import {
  formatMegabytes,
  formatReleaseDate,
  formatReleaseLine,
  parseReleaseNotes,
  toCheckedLine,
  toUpdatesButton,
  toUpdatesModel,
  toUpdatesSection,
} from '../updates-panel.helpers';

/** A fixed clock for relative times. */
const NOW = Date.parse('2027-01-14T12:00:00Z');

/**
 * Builds a snapshot, a release copy that found 2.13.0 unless overridden.
 * @param overrides The fields a test spells out.
 * @returns The snapshot.
 */
function snapshot(overrides: Partial<UpdateStatus> = {}): UpdateStatus {
  return {
    enabled: true,
    currentVersion: '2.12.0',
    state: 'idle',
    lastCheckedAt: '',
    release: { version: '2.13.0', notes: '', publishedAt: '2027-01-02T12:00:00Z', size: 52_428_800 },
    progress: null,
    failure: null,
    ...overrides,
  };
}

describe('toUpdatesButton', () => {
  it.each<[UpdateState, string, string | null, boolean]>([
    ['idle', 'Check for updates', 'check', false],
    ['checking', 'Checking…', 'check', true],
    ['up-to-date', 'Check for updates', 'check', false],
    ['available', 'Download and install', 'download', false],
    ['downloading', 'Downloading…', 'download', true],
    ['verifying', 'Verifying…', 'download', true],
    ['ready', 'Restart now', 'restart', false],
  ])('%s shows "%s" running %s (pending %s)', (state, label, action, isPending) => {
    expect(toUpdatesButton(snapshot({ state }))).toEqual({ label, action, isPending, isDisabled: false });
  });

  it('disables the check button on a development build whatever its step', () => {
    expect(toUpdatesButton(snapshot({ enabled: false, state: 'available' }))).toEqual({
      label: 'Check for updates',
      action: null,
      isPending: false,
      isDisabled: true,
    });
  });
});

describe('toCheckedLine', () => {
  it.each([
    ['nothing ran since Bridge started', '', true, 'Not checked since Bridge started'],
    ['an unreadable time', 'yesterday', true, 'Not checked since Bridge started'],
    ['a check 5 minutes ago', '2027-01-14T11:55:00Z', true, 'Checked 5m ago'],
    ['a check just now', '2027-01-14T11:59:50Z', true, 'Checked just now'],
    ['a development build', '2027-01-14T11:55:00Z', false, 'Development build'],
  ])('answers for %s', (_name, lastCheckedAt, enabled, expected) => {
    expect(toCheckedLine(snapshot({ enabled, lastCheckedAt }), NOW)).toBe(expected);
  });
});

describe('formatting', () => {
  it.each([
    [0, '0.0 MB'],
    [1_572_864, '1.5 MB'],
    [52_428_800, '50.0 MB'],
  ])('formats %d bytes as %s', (bytes, expected) => {
    expect(formatMegabytes(bytes)).toBe(expected);
  });

  it.each([
    ['2027-01-02T12:00:00Z', '2 Jan 2027'],
    ['2026-09-30T00:00:00Z', '30 Sep 2026'],
    ['', ''],
    ['not a date', ''],
  ])('formats the release date %j as %j', (value, expected) => {
    expect(formatReleaseDate(value)).toBe(expected);
  });

  it.each([
    ['both parts', '2027-01-02T12:00:00Z', 52_428_800, 'Released 2 Jan 2027 · 50.0 MB'],
    ['no size', '2027-01-02T12:00:00Z', 0, 'Released 2 Jan 2027'],
    ['no date', '', 52_428_800, '50.0 MB'],
    ['neither', '', 0, ''],
  ])('builds the release line with %s', (_name, publishedAt, size, expected) => {
    expect(formatReleaseLine({ version: '2.13.0', notes: '', publishedAt, size })).toBe(expected);
  });
});

describe('toUpdatesSection', () => {
  it('has no section while idle', () => {
    expect(toUpdatesSection(snapshot({ state: 'idle' }))).toBeNull();
  });

  it('describes the check while it runs, with or without a known release', () => {
    const checking = {
      title: 'Checking for updates…',
      description: 'Asking GitHub for the newest release.',
      icon: 'spinner',
      tone: 'neutral',
      bar: null,
      showNotes: false,
    };

    expect(toUpdatesSection(snapshot({ state: 'checking' }))).toEqual(checking);
    expect(toUpdatesSection(snapshot({ state: 'checking', release: null }))).toEqual(checking);
  });

  it('has no section for a release step without a release', () => {
    expect(toUpdatesSection(snapshot({ state: 'available', release: null }))).toBeNull();
  });

  it('describes an available version with its release line and the signature notice', () => {
    expect(toUpdatesSection(snapshot({ state: 'available' }))).toEqual({
      title: 'Version 2.13.0 is available',
      description: 'Released 2 Jan 2027 · 50.0 MB. Bridge checks the download’s signature before installing it.',
      icon: 'download',
      tone: 'accent',
      bar: null,
      showNotes: true,
    });
  });

  it('keeps only the signature notice when the release facts are unknown', () => {
    const release = { version: '2.13.0', notes: '', publishedAt: '', size: 0 };

    expect(toUpdatesSection(snapshot({ state: 'available', release }))?.description).toBe('Bridge checks the download’s signature before installing it.');
  });

  it('shows real download progress with one decimal', () => {
    const section = toUpdatesSection(snapshot({ state: 'downloading', progress: { written: 1_572_864, total: 3_145_728 } }));

    expect(section).toMatchObject({
      title: 'Downloading 2.13.0',
      description: 'You can keep using Bridge while it downloads.',
      icon: 'download',
      tone: 'accent',
      bar: { kind: 'determinate', value: 50, label: '1.5 of 3.0 MB' },
      showNotes: true,
    });
  });

  it('shows an indeterminate bar while the download size is unknown', () => {
    const section = toUpdatesSection(snapshot({ state: 'downloading', progress: { written: 1_572_864, total: 0 } }));

    expect(section?.bar).toEqual({ kind: 'indeterminate', label: '1.5 MB' });
  });

  it('shows an indeterminate bar before the first progress report', () => {
    expect(toUpdatesSection(snapshot({ state: 'downloading', progress: null }))?.bar).toEqual({ kind: 'indeterminate', label: '0.0 MB' });
  });

  it('describes verification with an indeterminate bar', () => {
    expect(toUpdatesSection(snapshot({ state: 'verifying' }))).toEqual({
      title: 'Verifying 2.13.0',
      description: 'Checking the signature against the key built into Bridge.',
      icon: 'shield',
      tone: 'accent',
      bar: { kind: 'indeterminate', label: 'Verifying the download' },
      showNotes: true,
    });
  });

  it('describes a ready version on the success disc', () => {
    expect(toUpdatesSection(snapshot({ state: 'ready' }))).toEqual({
      title: 'Version 2.13.0 is ready',
      description: 'Downloaded and verified. Restart Bridge to start using it. If you quit Bridge first, the download is discarded and runs again next time.',
      icon: 'shield',
      tone: 'success',
      bar: null,
      showNotes: true,
    });
  });

  it('describes up to date with the running version as the newest release', () => {
    expect(toUpdatesSection(snapshot({ state: 'up-to-date' }))).toEqual({
      title: 'You’re on the latest version',
      description: '2.12.0 is the newest release on GitHub.',
      icon: 'check',
      tone: 'success',
      bar: null,
      showNotes: false,
    });
  });

  it.each<UpdateState>(['idle', 'available', 'ready', 'up-to-date'])('shows the neutral development section whatever the step (%s)', (state) => {
    expect(toUpdatesSection(snapshot({ enabled: false, currentVersion: 'dev', state }))).toEqual({
      title: 'Updates are off in development builds',
      description: 'Only copies installed from a GitHub release update themselves. Install a release to try updates.',
      icon: 'code',
      tone: 'neutral',
      bar: null,
      showNotes: false,
    });
  });
});

describe('parseReleaseNotes', () => {
  it('groups bullets under their heading and strips inline Markdown', () => {
    const markdown = ['### Added', '- **Updates tab** with `Check` button', '- See [the docs](https://x.test/a)', '', '### Changed', '* Faster start'].join('\n');

    expect(parseReleaseNotes(markdown)).toEqual([
      { heading: 'Added', items: ['Updates tab with Check button', 'See the docs'] },
      { heading: 'Changed', items: ['Faster start'] },
    ]);
  });

  it('accepts CRLF line endings', () => {
    expect(parseReleaseNotes('### Fixed\r\n- One\r\n- Two\r\n')).toEqual([{ heading: 'Fixed', items: ['One', 'Two'] }]);
  });

  it('keeps bullets before any heading in a group without a heading', () => {
    expect(parseReleaseNotes('- Loose')).toEqual([{ heading: '', items: ['Loose'] }]);
  });

  it('joins an indented continuation line to its bullet', () => {
    expect(parseReleaseNotes('### Added\n- First line\n  second line')).toEqual([{ heading: 'Added', items: ['First line second line'] }]);
  });

  it('does not join an indented line that follows a blank line to the bullet above', () => {
    expect(parseReleaseNotes('### Added\n- One\n\n  stray prose')).toEqual([{ heading: 'Added', items: ['One'] }]);
  });

  it('drops a heading without bullets and ignores prose lines', () => {
    expect(parseReleaseNotes('## 2.13.0\nSome prose\n### Added\n- One')).toEqual([{ heading: 'Added', items: ['One'] }]);
  });

  it('never keeps markup as HTML text', () => {
    expect(parseReleaseNotes('- <b>bold</b> **x**')).toEqual([{ heading: '', items: ['<b>bold</b> x'] }]);
  });

  it.each(['', '   \n\n'])('answers no groups for empty notes %j', (notes) => {
    expect(parseReleaseNotes(notes)).toEqual([]);
  });
});

describe('toUpdatesModel', () => {
  it('assembles the version row, section and notes of an available release', () => {
    const release = { version: '2.13.0', notes: '### Added\n- One', publishedAt: '', size: 0 };
    const model = toUpdatesModel(snapshot({ state: 'available', release, lastCheckedAt: '2027-01-14T11:55:00Z' }), NOW);

    expect(model).toMatchObject({
      version: '2.12.0',
      checkedLine: 'Checked 5m ago',
      notes: [{ heading: 'Added', items: ['One'] }],
      showAutoCheck: true,
    });
    expect(model.section?.title).toBe('Version 2.13.0 is available');
  });

  it('omits the notes block when the release has none', () => {
    expect(toUpdatesModel(snapshot({ state: 'available' }), NOW).notes).toEqual([]);
  });

  it('keeps the notes out of steps that do not show them', () => {
    const release = { version: '2.13.0', notes: '- One', publishedAt: '', size: 0 };

    expect(toUpdatesModel(snapshot({ state: 'idle', release }), NOW).notes).toEqual([]);
    expect(toUpdatesModel(snapshot({ state: 'up-to-date', release }), NOW).notes).toEqual([]);
    expect(toUpdatesModel(snapshot({ state: 'checking', release }), NOW).notes).toEqual([]);
  });

  it('gives up to date its own line', () => {
    const model = toUpdatesModel(snapshot({ state: 'up-to-date' }), NOW);

    expect(model.section?.title).toBe('You’re on the latest version');
  });

  it('shows the dev chip and hides the automatic check on a development build', () => {
    const model = toUpdatesModel(snapshot({ enabled: false, currentVersion: 'dev', state: 'idle' }), NOW);

    expect(model).toMatchObject({ version: 'dev', checkedLine: 'Development build', showAutoCheck: false });
    expect(model.section?.title).toBe('Updates are off in development builds');
  });

  it('does not call a development build up to date', () => {
    expect(toUpdatesModel(snapshot({ enabled: false, state: 'up-to-date' }), NOW).section?.title).toBe('Updates are off in development builds');
  });
});
