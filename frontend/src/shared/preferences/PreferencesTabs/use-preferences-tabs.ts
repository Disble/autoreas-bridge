import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { PREFERENCES_TAB_PARAM } from './preferences-tabs.constants';
import { resolvePreferencesTab } from './preferences-tabs.helpers';

/**
 * Keeps the selected Settings tab in the URL (`?tab=`), so the tray and any
 * link can open a given tab and the address stays truthful after a change.
 * @param ids The ids of the tabs that exist.
 * @returns The selected tab id and the change handler.
 */
export function usePreferencesTabs(ids: readonly string[]) {
  // 1. Refs

  // 2. State

  // 3. Context/3rd Party Hooks
  const [searchParams, setSearchParams] = useSearchParams();

  // 4. Queries/Mutations

  // 5. Derived State
  const selectedId = resolvePreferencesTab(searchParams.get(PREFERENCES_TAB_PARAM), ids);

  // 6. Callbacks (useCallback calling pure helpers)
  const onSelectionChange = useCallback(
    (key: string | number) => setSearchParams({ [PREFERENCES_TAB_PARAM]: String(key) }, { replace: true }),
    [setSearchParams],
  );

  // 7. Effects

  return { selectedId, onSelectionChange };
}
