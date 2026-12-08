import { describe, expect, it } from 'vitest';
import type { UpdateStatus } from '../../../../../shared/contracts/updates.types';
import {
  buildUpdateFailureNotification,
  buildUpdateReadyNotification,
  formatUpdateFailureDescription,
  readUpdateStatus,
  type UpdateToastMemory,
} from '../update-toast.helpers';

/**
 * Builds a snapshot with the given overrides.
 * @param overrides Fields to change.
 * @returns The snapshot.
 */
function status(overrides: Partial<UpdateStatus> = {}): UpdateStatus {
  return {
    enabled: true,
    currentVersion: '2.12.0',
    state: 'idle',
    lastCheckedAt: '',
    release: null,
    progress: null,
    failure: null,
    ...overrides,
  };
}

/** A release that found 2.13.0. */
const RELEASE = { version: '2.13.0', notes: '', publishedAt: '', size: 0 };

/**
 * Builds the memory of a session that has read once.
 * @param overrides Fields to change.
 * @returns The memory.
 */
function memory(overrides: Partial<UpdateToastMemory> = {}): UpdateToastMemory {
  return { failureSeq: 0, state: 'idle', readyVersions: [], ...overrides };
}

describe('readUpdateStatus', () => {
  it.each([
    ['a failure that existed before mounting', status({ failure: { seq: 3, stage: 'download', message: 'x' } })],
    ['a ready version that existed before mounting', status({ state: 'ready', release: RELEASE })],
  ])('announces nothing on the first read: %s', (_name, first) => {
    const step = readUpdateStatus(null, first);

    expect(step.failure).toBeNull();
    expect(step.readyVersion).toBeNull();
    expect(step.memory.failureSeq).toBe(first.failure?.seq ?? 0);
  });

  it.each([
    ['grew', 2, 3, true],
    ['jumped', 2, 5, true],
    ['stayed', 2, 2, false],
    ['went down', 2, 1, false],
  ])('a failure sequence that %s (%i to %i) announces: %s', (_name, seen, now, announced) => {
    const failure = { seq: now, stage: 'verify' as const, message: 'bad signature' };

    const step = readUpdateStatus(memory({ failureSeq: seen }), status({ failure }));

    expect(step.failure).toEqual(announced ? failure : null);
    expect(step.memory.failureSeq).toBe(Math.max(seen, now));
  });

  it('keeps the highest sequence when the failure clears', () => {
    expect(readUpdateStatus(memory({ failureSeq: 4 }), status()).memory.failureSeq).toBe(4);
  });

  it.each([
    ['downloading to ready', 'downloading', [], 'ready', RELEASE, '2.13.0'],
    ['verifying to ready', 'verifying', [], 'ready', RELEASE, '2.13.0'],
    ['ready staying ready', 'ready', [], 'ready', RELEASE, null],
    ['a version already announced', 'verifying', ['2.13.0'], 'ready', RELEASE, null],
    ['a different version after one announced', 'verifying', ['2.12.9'], 'ready', RELEASE, '2.13.0'],
    ['ready without a release', 'verifying', [], 'ready', null, null],
    ['downloading', 'available', [], 'downloading', RELEASE, null],
  ] as const)('ready toast on %s', (_name, before, announced, now, release, expected) => {
    const step = readUpdateStatus(memory({ state: before, readyVersions: announced }), status({ state: now, release }));

    expect(step.readyVersion).toBe(expected);
    expect(step.memory.readyVersions).toEqual(expected === null ? announced : [...announced, expected]);
  });

  it.each([
    ['ready to idle', 'ready', 'idle', true],
    ['ready to ready', 'ready', 'ready', false],
    ['verifying to ready', 'verifying', 'ready', false],
    ['idle to idle', 'idle', 'idle', false],
  ] as const)('leftReady on %s is %s', (_name, before, now, left) => {
    expect(readUpdateStatus(memory({ state: before }), status({ state: now })).leftReady).toBe(left);
  });
});

describe('formatUpdateFailureDescription', () => {
  it.each([
    ['signature mismatch', 'signature mismatch. Bridge stays on 2.12.0.'],
    ['signature mismatch.', 'signature mismatch. Bridge stays on 2.12.0.'],
    ['  signature mismatch..  ', 'signature mismatch. Bridge stays on 2.12.0.'],
    ['', 'Bridge stays on 2.12.0.'],
  ])('turns %j into one clean description', (message, expected) => {
    expect(formatUpdateFailureDescription(message, '2.12.0')).toBe(expected);
  });
});

describe('update notifications', () => {
  it('builds an ephemeral danger toast keyed by the failure sequence', () => {
    const toast = buildUpdateFailureNotification({ seq: 4, stage: 'download', message: 'disk full' }, '2.12.0');

    expect(toast).toEqual({
      severity: 'error',
      title: 'The update could not be installed',
      description: 'disk full. Bridge stays on 2.12.0.',
      dedupeKey: 'update-failure-4',
    });
    expect(toast.persistent).toBeUndefined();
  });

  it('builds a persistent success toast whose only action is a primary Restart', () => {
    const restart = () => undefined;

    const toast = buildUpdateReadyNotification('2.13.0', restart);

    expect(toast).toMatchObject({
      severity: 'success',
      title: 'Update ready',
      description: 'Restart Bridge to finish installing 2.13.0.',
      persistent: true,
      dedupeKey: 'update-ready-2.13.0',
    });
    expect(toast.actions).toEqual([{ label: 'Restart', onPress: restart, variant: 'primary' }]);
  });
});

describe('buildUpdateFailureNotification title', () => {
  it.each([
    ['check', 'Bridge could not check for updates'],
    ['download', 'The update could not be installed'],
    ['verify', 'The update could not be installed'],
    ['install', 'The update could not be installed'],
  ] as const)('titles a %s failure %j', (stage, title) => {
    expect(buildUpdateFailureNotification({ seq: 1, stage, message: 'x' }, '2.12.0').title).toBe(title);
  });
});
