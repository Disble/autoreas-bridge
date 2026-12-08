import { describe, expect, it } from 'vitest';
import type { UpdateState, UpdateStatus } from '../../../../shared/contracts/updates.types';
import { isUpdateBadgeVisible } from '../update-nav-badge.helpers';

/**
 * Builds a snapshot.
 * @param state The step.
 * @param enabled Whether the copy updates itself.
 * @returns The snapshot.
 */
function status(state: UpdateState, enabled = true): UpdateStatus {
  return { enabled, currentVersion: '2.12.0', state, lastCheckedAt: '', release: null, progress: null, failure: null };
}

describe('isUpdateBadgeVisible', () => {
  it.each([
    ['idle', true, false],
    ['checking', true, false],
    ['up-to-date', true, false],
    ['available', true, true],
    ['downloading', true, true],
    ['verifying', true, true],
    ['ready', true, true],
    ['ready', false, false],
    ['available', false, false],
  ] as const)('step %s with enabled=%s shows the chip: %s', (state, enabled, visible) => {
    expect(isUpdateBadgeVisible(status(state, enabled))).toBe(visible);
  });
});
