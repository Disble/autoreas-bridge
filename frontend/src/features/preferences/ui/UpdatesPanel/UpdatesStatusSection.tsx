import { Icon } from '@iconify/react';
import { ProgressBar, Typography } from '@heroui/react';
import codeIcon from '@iconify-icons/solar/code-square-bold-duotone';
import downloadIcon from '@iconify-icons/solar/download-minimalistic-bold-duotone';
import shieldIcon from '@iconify-icons/solar/shield-check-bold-duotone';
import { AirisEmptyState } from '../../../../shared/ui/AirisEmptyState/AirisEmptyState';
import {
  AIRIS_ICON_DISC_CLASS,
  AIRIS_SECTION_SHELL_CLASS,
  AIRIS_SPLIT_CLASS,
} from '../../../../shared/ui/AirisEmptyState/airis-empty-state.constants';
import { UpdatesNotes } from './UpdatesNotes';
import { DOWNLOAD_BAR_LABEL } from './updates-panel.constants';
import type { ReleaseNotesGroup, UpdatesSection, UpdatesSectionIcon, UpdatesSectionTone } from './updates-panel.types';

/** Props of the status section. */
interface UpdatesStatusSectionProps {
  /** The section to render. */
  readonly section: UpdatesSection;
  /** `true` for the caught-up empty state of an up-to-date copy. */
  readonly isUpToDate: boolean;
  /** Release notes shown below the copy; empty for none. */
  readonly notes: readonly ReleaseNotesGroup[];
}

/** Icon module of each section icon. */
const SECTION_ICONS: Readonly<Record<UpdatesSectionIcon, typeof codeIcon>> = { code: codeIcon, download: downloadIcon, shield: shieldIcon };

/** Disc classes of each tone; success and neutral reuse the empty-state discs. */
const DISC_CLASS: Readonly<Record<UpdatesSectionTone, string>> = {
  accent: 'flex size-12 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent',
  success: AIRIS_ICON_DISC_CLASS['caught-up'],
  neutral: AIRIS_ICON_DISC_CLASS.filtered,
};

/** Renders the update step's section: the caught-up empty state, or the disc, copy, bar and notes of the step. */
export function UpdatesStatusSection({ section, isUpToDate, notes }: Readonly<UpdatesStatusSectionProps>) {
  if (isUpToDate) {
    return <AirisEmptyState description={section.description} kind="caught-up" size="section" title={section.title} />;
  }
  return (
    <div className={AIRIS_SECTION_SHELL_CLASS}>
      <div className={AIRIS_SPLIT_CLASS}>
        <span className={DISC_CLASS[section.tone]}>
          <Icon aria-hidden="true" className="size-6" icon={SECTION_ICONS[section.icon]} />
        </span>
        <div className="flex min-w-0 flex-col items-start gap-2 @xs:col-start-2">
          <Typography type="h3">{section.title}</Typography>
          {section.description === '' ? null : <Typography className="max-w-xl" color="muted" type="body-sm">{section.description}</Typography>}
        </div>
        {section.bar === null && notes.length === 0 ? null : (
          <div className="flex w-full min-w-0 flex-col gap-4 @xs:col-start-2">
            {section.bar === null ? null : (
              <ProgressBar
                aria-label={DOWNLOAD_BAR_LABEL}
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
            <UpdatesNotes groups={notes} />
          </div>
        )}
      </div>
    </div>
  );
}
