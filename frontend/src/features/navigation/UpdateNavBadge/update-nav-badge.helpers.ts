import type { UpdateStatus } from '../../../shared/contracts/updates.types';
import { UPDATE_BADGE_STATES } from './update-nav-badge.constants';

/**
 * Decides whether the Settings rail item carries the "Update" chip.
 * @param status The update snapshot.
 * @returns `true` on a copy that updates itself while a version is found, downloading, verifying or ready.
 */
export function isUpdateBadgeVisible(status: UpdateStatus): boolean {
  return status.enabled && UPDATE_BADGE_STATES.has(status.state);
}
