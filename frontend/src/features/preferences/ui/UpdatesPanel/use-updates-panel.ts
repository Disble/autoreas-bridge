import { useCallback } from 'react';
import { toast } from '@heroui/react';
import { toAsyncView } from '../../../../shared/query/async-view/async-view.helpers';
import { BRIDGE_SETTINGS_SOURCE, BRIDGE_UPDATES_SOURCE } from '../../../../shared/query/bridge-runtime/bridge-runtime.constants';
import { useBridgeMutation } from '../../../../shared/query/use-bridge-mutation/use-bridge-mutation';
import { useBridgeQuery } from '../../../../shared/query/use-bridge-query/use-bridge-query';
import { useUpdateStatus } from '../../../../shared/updates/use-update-status/use-update-status';
import {
  AUTO_CHECK_ERROR_MESSAGE,
  AUTO_CHECK_SAVED_MESSAGE,
  AUTO_UPDATE_CHECK_QUERY_KEY,
  UPDATE_COMMAND_ERROR_MESSAGE,
} from './updates-panel.constants';
import { toUpdatesModel } from './updates-panel.helpers';
import type { UpdatesAction, UpdatesPanelProps } from './updates-panel.types';

/**
 * Reads the shared update snapshot, runs the step the primary button names and
 * reads and saves the automatic check preference.
 * @param props The panel props; the sources replace the runtime ports in tests.
 * @returns The status view, the automatic check view, and the actions.
 */
export function useUpdatesPanel(props: Readonly<UpdatesPanelProps> = {}) {
  // 1. Refs

  // 2. State

  // 3. Context/3rd Party Hooks
  const source = props.source ?? BRIDGE_UPDATES_SOURCE;
  const settingsSource = props.settingsSource ?? BRIDGE_SETTINGS_SOURCE;

  // 4. Queries/Mutations
  const statusQuery = useUpdateStatus(source);
  const { refetch: refetchStatus } = statusQuery;
  const autoCheckQuery = useBridgeQuery({
    queryKey: AUTO_UPDATE_CHECK_QUERY_KEY,
    queryFn: () => settingsSource.getAutoUpdateCheckEnabled(),
    module: 'settings',
  });
  const { refetch: refetchAutoCheck } = autoCheckQuery;
  const run = useBridgeMutation({
    mutationFn: async (action: UpdatesAction): Promise<void> => {
      if (action === 'restart') {
        await source.restart();
        return;
      }
      await (action === 'download' ? source.download() : source.check());
    },
    onSuccess: async () => {
      await refetchStatus();
    },
    onError: () => {
      toast.danger(UPDATE_COMMAND_ERROR_MESSAGE);
    },
  });
  const saveAutoCheck = useBridgeMutation({
    mutationFn: (enabled: boolean) => settingsSource.setAutoUpdateCheckEnabled(enabled),
    onSuccess: async () => {
      toast.success(AUTO_CHECK_SAVED_MESSAGE);
      await refetchAutoCheck();
    },
    onError: () => {
      toast.danger(AUTO_CHECK_ERROR_MESSAGE);
    },
  });

  // 5. Derived State
  const view = toAsyncView(statusQuery);
  const autoCheckView = toAsyncView(autoCheckQuery);
  const model = view.kind === 'ready' ? toUpdatesModel(view.data, Date.now()) : null;

  // 6. Callbacks (useCallback calling pure helpers)
  const { mutate: runAction } = run;
  const { mutate: saveAutoCheckValue } = saveAutoCheck;
  const onPress = useCallback(() => {
    if (model?.button.action != null) {
      runAction(model.button.action);
    }
  }, [model?.button.action, runAction]);
  const onAutoCheckChange = useCallback((enabled: boolean) => saveAutoCheckValue(enabled), [saveAutoCheckValue]);

  // 7. Effects

  return { view, model, autoCheckView, isSavingAutoCheck: saveAutoCheck.isPending, onPress, onAutoCheckChange };
}
