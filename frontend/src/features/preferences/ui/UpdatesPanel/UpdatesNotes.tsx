import { Typography } from '@heroui/react';
import { NOTES_HEADING } from './updates-panel.constants';
import type { ReleaseNotesGroup } from './updates-panel.types';

/** Props of the release notes block. */
interface UpdatesNotesProps {
  /** The notes groups to show; the block renders nothing when empty. */
  readonly groups: readonly ReleaseNotesGroup[];
}

/** Renders the "What’s new" block of a release as plain text; nothing when there are no notes. */
export function UpdatesNotes({ groups }: Readonly<UpdatesNotesProps>) {
  if (groups.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2">
      <Typography type="h6">{NOTES_HEADING}</Typography>
      {groups.map((group) => (
        <div key={group.heading} className="flex flex-col gap-1">
          {group.heading === '' ? null : <Typography color="muted" type="body-sm">{group.heading}</Typography>}
          <ul className="flex max-w-2xl list-disc flex-col gap-1 pl-5 text-sm">
            {group.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
