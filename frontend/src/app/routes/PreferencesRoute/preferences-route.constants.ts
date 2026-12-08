import { BackupPanel } from '../../../features/backup/ui/BackupPanel/BackupPanel';
import { AutoStartPanel } from '../../../features/preferences/ui/AutoStartPanel/AutoStartPanel';
import { LibraryRootPanel } from '../../../features/preferences/ui/LibraryRootPanel/LibraryRootPanel';
import { UpdatesPanel } from '../../../features/preferences/ui/UpdatesPanel/UpdatesPanel';
import { KeymapPanel } from '../../../shared/keyboard/ui/KeymapPanel/KeymapPanel';

/** Options category registry rendered by the Preferences route tab workspace. */
export const PREFERENCES_ROUTE_TABS = [
  {
    id: 'library',
    label: 'Library',
    description: 'Set where your anime library lives on this computer.',
    Panel: LibraryRootPanel,
  },
  {
    id: 'backup',
    label: 'Backup',
    description: 'Export your anime catalog and seasons to a portable backup file.',
    Panel: BackupPanel,
  },
  {
    id: 'startup',
    label: 'Startup',
    description: 'Control whether Bridge launches when you sign in to Windows.',
    Panel: AutoStartPanel,
  },
  {
    id: 'shortcuts',
    label: 'Shortcuts',
    description: 'View and customize keyboard shortcuts.',
    Panel: KeymapPanel,
  },
  {
    id: 'updates',
    label: 'Updates',
    description: 'Check for new versions of Bridge and install them.',
    Panel: UpdatesPanel,
  },
] as const;
