import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AppNotification } from '../../../../../shared/contracts/app-notification.types';
import type { UpdateStatus, UpdatesSource } from '../../../../../shared/contracts/updates.types';
import { UPDATES_STATUS_KEY } from '../../../../../shared/query/query-keys/query-keys.constants';
import { createBridgeQueryTestWrapper } from '../../../../../shared/query/test-support/bridge-query.test-support';
import { useUpdateToastResolver } from '../use-update-toast-resolver';

/** A snapshot of a copy with nothing happening. */
const IDLE: UpdateStatus = {
  enabled: true,
  currentVersion: '2.12.0',
  state: 'idle',
  lastCheckedAt: '',
  release: null,
  progress: null,
  failure: null,
};

/** The same copy once 2.13.0 is downloaded and verified. */
const READY: UpdateStatus = { ...IDLE, state: 'ready', release: { version: '2.13.0', notes: '', publishedAt: '', size: 0 } };

/**
 * Mounts the resolver on a status that the test can change afterwards.
 * @param first The snapshot the first read answers.
 * @param restart The restart command.
 * @returns The spies, a way to publish the next snapshot, and the render result.
 */
async function mount(first: UpdateStatus, restart: () => Promise<void> = vi.fn().mockResolvedValue(undefined)) {
  const source: UpdatesSource = { getStatus: vi.fn().mockResolvedValue(first), check: vi.fn(), download: vi.fn(), restart };
  const push = vi.fn<(notification: AppNotification) => void>();
  const remove = vi.fn();
  const { client, wrapper } = createBridgeQueryTestWrapper();
  renderHook(() => useUpdateToastResolver(push, remove, source), { wrapper });
  await waitFor(() => expect(client.getQueryData(UPDATES_STATUS_KEY)).toEqual(first));
  /** Publishes the next snapshot as the `updates.changed` invalidation would, and lets the cache notify the hook. */
  const publish = (next: UpdateStatus) =>
    act(async () => {
      client.setQueryData(UPDATES_STATUS_KEY, next);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  return { push, remove, publish, restart };
}

describe('useUpdateToastResolver', () => {
  it('announces nothing for what already existed at the first read', async () => {
    const { push } = await mount({ ...READY, failure: { seq: 2, stage: 'install', message: 'old' } });

    expect(push).not.toHaveBeenCalled();
  });

  it('pushes the danger toast with the exact copy for a new failure, once', async () => {
    const { push, publish } = await mount(IDLE);

    await publish({ ...IDLE, failure: { seq: 1, stage: 'download', message: 'connection reset' } });
    await publish({ ...IDLE, state: 'available', failure: { seq: 1, stage: 'download', message: 'connection reset' } });

    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0]?.[0]).toMatchObject({
      severity: 'error',
      title: 'The update could not be installed',
      description: 'connection reset. Bridge stays on 2.12.0.',
    });
  });

  it('pushes the persistent ready toast with a Restart action that calls the source', async () => {
    const { push, publish, restart } = await mount(IDLE);

    await publish({ ...READY, state: 'verifying' });
    await publish(READY);

    expect(push).toHaveBeenCalledTimes(1);
    const toast = push.mock.calls[0]?.[0];
    expect(toast).toMatchObject({
      severity: 'success',
      title: 'Update ready',
      description: 'Restart Bridge to finish installing 2.13.0.',
      persistent: true,
    });
    expect(toast?.actions?.map(({ label, variant }) => [label, variant])).toEqual([['Restart', 'primary']]);
    toast?.actions?.[0]?.onPress();
    await waitFor(() => expect(restart).toHaveBeenCalledTimes(1));
  });

  it('turns a failed restart into a danger toast with the reason', async () => {
    const { push, publish } = await mount(IDLE, vi.fn().mockRejectedValue(new Error('no installer')));
    await publish({ ...READY, state: 'verifying' });
    await publish(READY);

    push.mock.calls[0]?.[0].actions?.[0]?.onPress();

    await waitFor(() => expect(push).toHaveBeenCalledTimes(2));
    expect(push.mock.calls[1]?.[0]).toMatchObject({ severity: 'error', title: 'Bridge could not restart', description: 'no installer' });
  });

  it('closes the ready toast when the update leaves ready', async () => {
    const { remove, publish } = await mount(IDLE);
    await publish({ ...READY, state: 'verifying' });
    await publish(READY);

    await publish({ ...IDLE, failure: { seq: 1, stage: 'install', message: 'x' } });

    expect(remove).toHaveBeenCalledWith('update-ready-2.13.0');
  });
});
