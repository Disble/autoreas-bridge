import { CheckForUpdates, DownloadUpdate, GetUpdateStatus, RestartToUpdate } from '../../../bindings/autoreas-bridge/internal/desktop/app';
import type { UpdateStatus as UpdateStatusModel } from '../../../bindings/autoreas-bridge/internal/desktop/models';
import type { UpdateFailure, UpdateState, UpdateStatus, UpdatesSource } from '../../shared/contracts/updates.types';
import { createBridgeError } from '../../shared/query/bridge-error/bridge-error.helpers';
import { withBridgeErrors } from '../bridge-error/bridge-error.helpers';
import { invokeGoBinding } from '../wails-bindings.helpers';

/**
 * Calls one update binding: its rejection becomes a `BridgeError`, and a
 * binding that never attaches rejects as `unavailable`.
 * @param bindingName The `App` method name.
 * @param call The generated binding call.
 * @returns What the binding answered.
 */
function callUpdatesBinding<T>(bindingName: string, call: () => Promise<T>): Promise<T> {
  return withBridgeErrors(
    invokeGoBinding(call, () => Promise.reject(createBridgeError('unavailable', `the ${bindingName} binding is not attached`))),
  );
}

/**
 * Copies the generated model into the port's plain shape.
 * @param model The status as the binding answered it.
 * @returns The status.
 */
export function toUpdateStatus(model: UpdateStatusModel): UpdateStatus {
  return {
    enabled: model.enabled,
    currentVersion: model.currentVersion,
    state: model.state as UpdateState,
    lastCheckedAt: model.lastCheckedAt,
    release: model.release
      ? { version: model.release.version, notes: model.release.notes, publishedAt: model.release.publishedAt, size: model.release.size }
      : null,
    progress: model.progress ? { written: model.progress.written, total: model.progress.total } : null,
    failure: model.failure
      ? { seq: model.failure.seq, stage: model.failure.stage as UpdateFailure['stage'], message: model.failure.message }
      : null,
  };
}

/**
 * The Wails adapter of the `UpdatesSource` port, built once in
 * `shared/query/bridge-runtime/bridge-runtime.constants.ts`.
 * @returns The source.
 */
export function createUpdatesSource(): UpdatesSource {
  return {
    getStatus: () => callUpdatesBinding('GetUpdateStatus', () => GetUpdateStatus()).then(toUpdateStatus),
    check: () => callUpdatesBinding('CheckForUpdates', () => CheckForUpdates()).then(toUpdateStatus),
    download: () => callUpdatesBinding('DownloadUpdate', () => DownloadUpdate()).then(toUpdateStatus),
    restart: () => callUpdatesBinding('RestartToUpdate', () => RestartToUpdate()),
  };
}
