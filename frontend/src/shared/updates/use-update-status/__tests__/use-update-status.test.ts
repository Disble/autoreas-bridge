import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { UpdateStatus, UpdatesSource } from '../../../contracts/updates.types';
import { createBridgeQueryTestWrapper } from '../../../query/test-support/bridge-query.test-support';
import { useUpdateStatus } from '../use-update-status';

/** A release copy that found 2.13.0. */
const STATUS: UpdateStatus = {
  enabled: true,
  currentVersion: '2.12.0',
  state: 'available',
  lastCheckedAt: '2027-01-14T10:00:00Z',
  release: { version: '2.13.0', notes: '', publishedAt: '', size: 0 },
  progress: null,
  failure: null,
};

/**
 * Builds a port whose status read answers `status`.
 * @param status The snapshot to answer.
 * @returns The port.
 */
function sourceAnswering(status: UpdateStatus): UpdatesSource {
  return { getStatus: vi.fn().mockResolvedValue(status), check: vi.fn(), download: vi.fn(), restart: vi.fn() };
}

describe('useUpdateStatus', () => {
  it('answers the snapshot the source reads', async () => {
    const source = sourceAnswering(STATUS);
    const { result } = renderHook(() => useUpdateStatus(source), { wrapper: createBridgeQueryTestWrapper().wrapper });

    await waitFor(() => expect(result.current.data).toEqual(STATUS));
    expect(source.getStatus).toHaveBeenCalledTimes(1);
  });
});
