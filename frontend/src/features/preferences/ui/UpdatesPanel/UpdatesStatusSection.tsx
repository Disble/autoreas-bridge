import { Icon } from '@iconify/react';
import { Alert, ProgressBar, Spinner } from '@heroui/react';
import checkIcon from '@iconify-icons/solar/check-circle-bold';
import codeIcon from '@iconify-icons/solar/code-square-bold-duotone';
import downloadIcon from '@iconify-icons/solar/download-minimalistic-bold-duotone';
import shieldIcon from '@iconify-icons/solar/shield-check-bold-duotone';
import { UpdatesNotes } from './UpdatesNotes';
import { DOWNLOAD_BAR_LABEL } from './updates-panel.constants';
import type { ReleaseNotesGroup, UpdatesSection, UpdatesSectionIcon, UpdatesSectionTone } from './updates-panel.types';

/** Props of the status line. */
interface UpdatesStatusSectionProps {
  /** The line to render. */
  readonly section: UpdatesSection;
  /** Release notes shown below the line; empty for none. */
  readonly notes: readonly ReleaseNotesGroup[];
}

/** Icon module of each icon; the spinner has none. */
const SECTION_ICONS: Readonly<Record<Exclude<UpdatesSectionIcon, 'spinner'>, typeof codeIcon>> = {
  check: checkIcon,
  code: codeIcon,
  download: downloadIcon,
  shield: shieldIcon,
};

/** Alert status of each tone. */
const ALERT_STATUS: Readonly<Record<UpdatesSectionTone, 'accent' | 'success' | 'default'>> = {
  accent: 'accent',
  success: 'success',
  neutral: 'default',
};

/** Icon colour of each tone. */
const ICON_CLASS: Readonly<Record<UpdatesSectionTone, string>> = {
  accent: 'size-[18px] text-accent',
  success: 'size-[18px] text-success',
  neutral: 'size-[18px] text-muted',
};

/** Renders the update step as one Alert line, with its bar inside and the release notes below it. */
export function UpdatesStatusSection({ section, notes }: Readonly<UpdatesStatusSectionProps>) {
  return (
    <>
      <Alert aria-live="polite" role="status" status={ALERT_STATUS[section.tone]}>
        <Alert.Indicator>
          {section.icon === 'spinner' ? (
            <Spinner aria-hidden="true" color="current" size="sm" />
          ) : (
            <Icon aria-hidden="true" className={ICON_CLASS[section.tone]} icon={SECTION_ICONS[section.icon]} />
          )}
        </Alert.Indicator>
        <Alert.Content>
          <Alert.Title>{section.title}</Alert.Title>
          {section.description === '' ? null : <Alert.Description>{section.description}</Alert.Description>}
          {section.bar === null ? null : (
            <ProgressBar
              aria-label={DOWNLOAD_BAR_LABEL}
              className="mt-2 max-w-xl"
              isIndeterminate={section.bar.kind === 'indeterminate'}
              size="sm"
              value={section.bar.kind === 'determinate' ? section.bar.value : undefined}
            >
              <ProgressBar.Output>{section.bar.label}</ProgressBar.Output>
              <ProgressBar.Track>
                <ProgressBar.Fill />
              </ProgressBar.Track>
            </ProgressBar>
          )}
        </Alert.Content>
      </Alert>
      <UpdatesNotes groups={notes} />
    </>
  );
}
