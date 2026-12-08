import { Chip } from '@heroui/react';
import { useUpdateNavBadge } from './use-update-nav-badge';

/**
 * Renders a small "Update" chip next to the Settings nav item while an
 * update is found, downloading, verifying or ready, and nothing otherwise.
 */
export function UpdateNavBadge() {
  const isUpdatePending = useUpdateNavBadge();

  if (!isUpdatePending) {
    return null;
  }

  return (
    <Chip color="accent" size="sm" variant="soft">
      <Chip.Label>Update</Chip.Label>
    </Chip>
  );
}
