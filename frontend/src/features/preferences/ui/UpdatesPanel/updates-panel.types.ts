import type { SettingsSource } from '../../../../shared/contracts/settings.types';
import type { UpdatesSource } from '../../../../shared/contracts/updates.types';

/** The `settings` module calls the panel makes: read and save the automatic check preference. */
export type UpdatesSettingsSource = Pick<SettingsSource, 'getAutoUpdateCheckEnabled' | 'setAutoUpdateCheckEnabled'>;

/** Public props contract of the Settings › Updates panel; both ports default to the runtime adapters. */
export interface UpdatesPanelProps {
  /** Replaces the update commands port in tests. */
  readonly source?: UpdatesSource;
  /** Replaces the Settings port in tests. */
  readonly settingsSource?: UpdatesSettingsSource;
}

/** The update command the primary button runs. */
export type UpdatesAction = 'check' | 'download' | 'restart';

/** The primary button of the identity row for one update step. */
export interface UpdatesButton {
  /** The visible label. */
  readonly label: string;
  /** The command a press runs; `null` when the button does nothing (development build). */
  readonly action: UpdatesAction | null;
  /** A step is running: the button shows its spinner and ignores presses. */
  readonly isPending: boolean;
  /** The button cannot be pressed at all. */
  readonly isDisabled: boolean;
}

/** The icon of a status section, resolved to an icon module in the component. */
export type UpdatesSectionIcon = 'download' | 'shield' | 'code';

/** How a status section's disc is coloured. */
export type UpdatesSectionTone = 'accent' | 'success' | 'neutral';

/** The bar a status section shows under its copy. */
export type UpdatesProgressBar =
  | { readonly kind: 'determinate'; readonly value: number; readonly label: string }
  | { readonly kind: 'indeterminate'; readonly label: string };

/** The status section for one update step. */
export interface UpdatesSection {
  /** Heading of the section. */
  readonly title: string;
  /** Supporting copy under the heading. */
  readonly description: string;
  /** Icon on the disc. */
  readonly icon: UpdatesSectionIcon;
  /** Disc colour. */
  readonly tone: UpdatesSectionTone;
  /** The bar below the copy; `null` when the step has none. */
  readonly bar: UpdatesProgressBar | null;
  /** Whether the release notes sit below the copy. */
  readonly showNotes: boolean;
}

/** One group of release notes: a CHANGELOG heading and its bullets. */
export interface ReleaseNotesGroup {
  /** Heading text without Markdown markers; `''` for bullets that precede any heading. */
  readonly heading: string;
  /** Bullet text without Markdown markers. */
  readonly items: readonly string[];
}

/** What the panel renders for a loaded snapshot. */
export interface UpdatesPanelModel {
  /** Text of the version chip. */
  readonly version: string;
  /** The muted line under the name. */
  readonly checkedLine: string;
  /** The primary button. */
  readonly button: UpdatesButton;
  /** The status section; `null` for idle and checking. */
  readonly section: UpdatesSection | null;
  /** `true` when the up-to-date caught-up empty state is shown instead of a custom section. */
  readonly isUpToDate: boolean;
  /** Release notes groups; empty when there are none. */
  readonly notes: readonly ReleaseNotesGroup[];
  /** Whether the automatic-check switch is shown (hidden on development builds). */
  readonly showAutoCheck: boolean;
}
