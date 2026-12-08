import { DEFAULT_PREFERENCES_TAB } from './preferences-tabs.constants';

/**
 * Picks the tab a `?tab=` value names.
 * @param requested The raw search parameter, `null` when absent.
 * @param ids The ids of the tabs that exist.
 * @returns The requested id when it exists, the library tab otherwise.
 */
export function resolvePreferencesTab(requested: string | null, ids: readonly string[]): string {
  return requested !== null && ids.includes(requested) ? requested : DEFAULT_PREFERENCES_TAB;
}
