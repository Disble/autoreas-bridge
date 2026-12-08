import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UpdateState, UpdateStatus } from '../../../../shared/contracts/updates.types';
import { BRIDGE_UPDATES_SOURCE } from '../../../../shared/query/bridge-runtime/bridge-runtime.constants';
import { createBridgeQueryTestWrapper } from '../../../../shared/query/test-support/bridge-query.test-support';
import { UpdateNavBadge } from '../UpdateNavBadge';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/**
 * Renders the chip on a status read that answers `read`.
 * @param read What the status read does.
 */
function renderChip(read: () => Promise<UpdateStatus>) {
  vi.spyOn(BRIDGE_UPDATES_SOURCE, 'getStatus').mockImplementation(read);
  render(<UpdateNavBadge />, { wrapper: createBridgeQueryTestWrapper().wrapper });
}

/**
 * Builds a snapshot.
 * @param state The step.
 * @param enabled Whether the copy updates itself.
 * @returns The snapshot.
 */
function status(state: UpdateState, enabled = true): UpdateStatus {
  return { enabled, currentVersion: '2.12.0', state, lastCheckedAt: '', release: null, progress: null, failure: null };
}

describe('UpdateNavBadge', () => {
  it.each(['available', 'downloading', 'verifying', 'ready'] as const)('shows the Update chip while the step is %s', async (state) => {
    const read = vi.fn().mockResolvedValue(status(state));
    renderChip(read);

    expect(await screen.findByText('Update')).toBeTruthy();
  });

  it.each([
    ['a development build', status('available', false)],
    ['an idle copy', status('idle')],
  ])('shows nothing on %s', async (_name, snapshot) => {
    const read = vi.fn().mockResolvedValue(snapshot);
    renderChip(read);

    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(screen.queryByText('Update')).toBeNull();
  });

  it('shows nothing while the status loads', () => {
    renderChip(() => new Promise(() => undefined));

    expect(screen.queryByText('Update')).toBeNull();
  });

  it('shows nothing after the status read fails', async () => {
    const read = vi.fn().mockRejectedValue(new Error('boom'));
    renderChip(read);

    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(screen.queryByText('Update')).toBeNull();
  });
});
