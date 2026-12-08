import type { UpdatesSource } from '../../../shared/contracts/updates.types';
import { toAsyncView } from '../../../shared/query/async-view/async-view.helpers';
import { BRIDGE_UPDATES_SOURCE } from '../../../shared/query/bridge-runtime/bridge-runtime.constants';
import { useUpdateStatus } from '../../../shared/updates/use-update-status/use-update-status';
import { isUpdateBadgeVisible } from './update-nav-badge.helpers';

/**
 * Returns whether the Settings rail item shows the "Update" chip. Reads the
 * shared update status, so it shows nothing while that loads or when it
 * could not be read.
 * @param source The updates port; the runtime adapter by default.
 * @returns Whether the chip shows.
 */
export function useUpdateNavBadge(source: UpdatesSource = BRIDGE_UPDATES_SOURCE): boolean {
  // 4. Queries/Mutations
  const view = toAsyncView(useUpdateStatus(source));

  return view.kind === 'ready' && isUpdateBadgeVisible(view.data);
}
