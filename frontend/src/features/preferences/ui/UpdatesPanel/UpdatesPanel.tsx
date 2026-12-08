import { Alert, Skeleton } from '@heroui/react';
import { UpdatesAutoCheckSwitch } from './UpdatesAutoCheckSwitch';
import { UpdatesIdentityRow } from './UpdatesIdentityRow';
import { UpdatesStatusSection } from './UpdatesStatusSection';
import { UPDATES_LOADING_LABEL, UPDATES_UNAVAILABLE_TITLE } from './updates-panel.constants';
import type { UpdatesPanelProps } from './updates-panel.types';
import { useUpdatesPanel } from './use-updates-panel';

/**
 * Renders Settings › Updates: the identity row with the one primary button, the
 * status section of the current step with its release notes, and the automatic
 * check switch. The loading, failure and ready states are exclusive.
 */
export function UpdatesPanel(props: Readonly<UpdatesPanelProps>) {
  const { view, model, autoCheckView, isSavingAutoCheck, onPress, onAutoCheckChange } = useUpdatesPanel(props);

  if (view.kind === 'failure') {
    return (
      <Alert status="danger">
        <Alert.Content>
          <Alert.Title>{UPDATES_UNAVAILABLE_TITLE}</Alert.Title>
          <Alert.Description>{view.message}</Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }

  if (model === null) {
    return (
      <div aria-labelledby="updates-loading-label" aria-live="polite" className="flex flex-wrap items-center justify-between gap-4" role="status">
        <span className="sr-only" id="updates-loading-label">{UPDATES_LOADING_LABEL}</span>
        <div className="flex items-center gap-3">
          <Skeleton className="size-12 shrink-0 rounded-xl" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-5 w-40 rounded" />
            <Skeleton className="h-4 w-56 rounded" />
          </div>
        </div>
        <Skeleton className="h-10 w-44 rounded-full" />
      </div>
    );
  }

  return (
    <div aria-busy={view.kind === 'ready' && view.isRefreshing} className="flex flex-col gap-6">
      <UpdatesIdentityRow button={model.button} checkedLine={model.checkedLine} version={model.version} onPress={onPress} />
      {model.section === null ? null : <UpdatesStatusSection isUpToDate={model.isUpToDate} notes={model.notes} section={model.section} />}
      {model.showAutoCheck ? <UpdatesAutoCheckSwitch isSaving={isSavingAutoCheck} view={autoCheckView} onChange={onAutoCheckChange} /> : null}
    </div>
  );
}
