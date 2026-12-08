import type { ComponentType } from 'react';

/** One Settings tab: its id (the `?tab=` value), tab label, card description and panel. */
export interface PreferencesTab {
  /** Stable id, also the `?tab=` value. */
  readonly id: string;
  /** Tab and card title. */
  readonly label: string;
  /** Card description. */
  readonly description: string;
  /** The panel the tab shows. */
  readonly Panel: ComponentType;
}

/** Props of the Settings tab workspace. */
export interface PreferencesTabsProps {
  /** The tabs to show, in order. */
  readonly tabs: readonly PreferencesTab[];
}
