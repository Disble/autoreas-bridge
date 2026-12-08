import { useEffect, useRef } from 'react';
import type { AppNotification } from '../../../../shared/contracts/app-notification.types';
import type { UpdatesSource } from '../../../../shared/contracts/updates.types';
import { BRIDGE_UPDATES_SOURCE } from '../../../../shared/query/bridge-runtime/bridge-runtime.constants';
import { toAsyncView } from '../../../../shared/query/async-view/async-view.helpers';
import { useBridgeMutation } from '../../../../shared/query/use-bridge-mutation/use-bridge-mutation';
import { useUpdateStatus } from '../../../../shared/updates/use-update-status/use-update-status';
import { UPDATE_READY_TOAST_ID_PREFIX } from './notification-resolver.constants';
import {
  buildUpdateFailureNotification,
  buildUpdateReadyNotification,
  readUpdateStatus,
  type UpdateToastMemory,
} from './update-toast.helpers';

/**
 * Drives the update toasts from the shared update status: a danger toast for
 * every new failure and a persistent "Update ready" toast with a Restart
 * action when a version finishes downloading. The first status read only sets
 * the baseline, so what already happened before this mounted is not announced.
 * @param push Pushes a notification through the pipeline.
 * @param remove Closes a tracked toast by its key.
 * @param source The updates port; the runtime adapter by default.
 */
export function useUpdateToastResolver(
  push: (notification: AppNotification) => void,
  remove: (key: string | number) => void,
  source: UpdatesSource = BRIDGE_UPDATES_SOURCE,
): void {
  // 1. Refs
  const pushRef = useRef(push);
  const removeRef = useRef(remove);
  const memoryRef = useRef<UpdateToastMemory | null>(null);
  // 4. Queries/Mutations
  const view = toAsyncView(useUpdateStatus(source));
  const restart = useBridgeMutation({ mutationFn: () => source.restart() });
  const restartRef = useRef(restart.mutateAsync);
  const status = view.kind === 'ready' ? view.data : null;

  // 7. Effects
  // Refreshed in an effect rather than during render, like the missed-schedule resolver.
  useEffect(() => {
    pushRef.current = push;
    removeRef.current = remove;
    restartRef.current = restart.mutateAsync;
  });

  useEffect(() => {
    if (status === null) {
      return;
    }
    const step = readUpdateStatus(memoryRef.current, status);
    const previous = memoryRef.current;
    memoryRef.current = step.memory;

    if (step.failure !== null) {
      pushRef.current(buildUpdateFailureNotification(step.failure, status.currentVersion));
    }
    if (step.readyVersion !== null) {
      pushRef.current(
        buildUpdateReadyNotification(step.readyVersion, () => {
          restartRef.current().catch((error: unknown) => {
            pushRef.current({
              severity: 'error',
              title: 'Bridge could not restart',
              description: error instanceof Error ? error.message : String(error),
            });
          });
        }),
      );
    }
    if (step.leftReady) {
      for (const version of previous?.readyVersions ?? []) {
        removeRef.current(`${UPDATE_READY_TOAST_ID_PREFIX}${version}`);
      }
    }
  }, [status]);
}
