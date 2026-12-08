import { Alert, Skeleton, Switch } from '@heroui/react';
import type { AsyncView } from '../../../../shared/query/async-view/async-view.types';
import { AUTO_CHECK_HELP, AUTO_CHECK_LABEL } from './updates-panel.constants';

/** Props of the automatic check switch. */
interface UpdatesAutoCheckSwitchProps {
  /** The stored preference, as the settings read resolved it. */
  readonly view: AsyncView<boolean>;
  /** A save is running. */
  readonly isSaving: boolean;
  /** Saves a new preference. */
  readonly onChange: (enabled: boolean) => void;
}

/** Renders the "Check for updates automatically" switch with its help line; a read failure shows the surface Alert. */
export function UpdatesAutoCheckSwitch({ view, isSaving, onChange }: Readonly<UpdatesAutoCheckSwitchProps>) {
  if (view.kind === 'failure') {
    return (
      <Alert status="danger">
        <Alert.Content>
          <Alert.Description>{view.message}</Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {view.kind === 'ready' ? (
        <Switch isDisabled={isSaving} isSelected={view.data} onChange={onChange}>
          <Switch.Content>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            {AUTO_CHECK_LABEL}
          </Switch.Content>
        </Switch>
      ) : (
        <Skeleton className="h-5 w-64 rounded" />
      )}
      <p className="text-sm text-muted">{AUTO_CHECK_HELP}</p>
    </div>
  );
}
