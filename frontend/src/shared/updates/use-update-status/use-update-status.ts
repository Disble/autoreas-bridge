import type { UpdatesSource } from '../../contracts/updates.types';
import { BRIDGE_UPDATES_SOURCE } from '../../query/bridge-runtime/bridge-runtime.constants';
import { UPDATES_STATUS_KEY } from '../../query/query-keys/query-keys.constants';
import { useBridgeQuery } from '../../query/use-bridge-query/use-bridge-query';

/**
 * Reads the update snapshot every update surface shares (Settings › Updates,
 * the update toasts, the Settings rail chip). The bindings sit on the
 * always-ready shell handle, so the read names no module. Every
 * `updates.changed` event reads it again (`BRIDGE_INVALIDATIONS`).
 * @param source The updates port; the runtime adapter by default.
 * @returns The query; callers derive their view with `toAsyncView`.
 */
export function useUpdateStatus(source: UpdatesSource = BRIDGE_UPDATES_SOURCE) {
  // 4. Queries/Mutations
  return useBridgeQuery({
    queryKey: UPDATES_STATUS_KEY,
    queryFn: () => source.getStatus(),
  });
}
