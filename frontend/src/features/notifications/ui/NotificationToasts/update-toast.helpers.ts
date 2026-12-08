import type { AppNotification } from '../../../../shared/contracts/app-notification.types';
import type { UpdateFailure, UpdateState, UpdateStatus } from '../../../../shared/contracts/updates.types';
import { UPDATE_FAILURE_TOAST_ID_PREFIX, UPDATE_READY_TOAST_ID_PREFIX } from './notification-resolver.constants';

/** What the update toast resolver remembers between two status reads of one session. */
export interface UpdateToastMemory {
  /** The highest failure sequence already seen (shown, or present before the first read). */
  readonly failureSeq: number;
  /** The step the previous read reported. */
  readonly state: UpdateState;
  /** Every version a ready toast was shown for, or that was already ready at the first read. */
  readonly readyVersions: readonly string[];
}

/** What one status read asks the resolver to do. */
export interface UpdateToastStep {
  /** The memory to carry into the next read. */
  readonly memory: UpdateToastMemory;
  /** The failure to toast; `null` when none is new. */
  readonly failure: UpdateFailure | null;
  /** The version to toast as ready; `null` when none became ready. */
  readonly readyVersion: string | null;
  /** Whether the update left `ready`, so the ready toasts should close. */
  readonly leftReady: boolean;
}

/**
 * Decides which update toasts one status read calls for. The first read only
 * sets the baseline: a failure or a ready version that already existed before
 * the resolver mounted is not announced. After that a failure is new when its
 * sequence grew, and a version is ready when the step moved into `ready` and
 * no ready toast was shown for that version.
 * @param memory What the previous reads left; `null` for the first read.
 * @param status The snapshot just read.
 * @returns The toasts to show and the memory to keep.
 */
export function readUpdateStatus(memory: UpdateToastMemory | null, status: UpdateStatus): UpdateToastStep {
  const failureSeq = status.failure?.seq ?? 0;
  const releaseVersion = status.release?.version ?? null;

  if (memory === null) {
    const baselineReady = status.state === 'ready' && releaseVersion !== null ? [releaseVersion] : [];
    return { memory: { failureSeq, state: status.state, readyVersions: baselineReady }, failure: null, readyVersion: null, leftReady: false };
  }

  const failure = status.failure !== null && failureSeq > memory.failureSeq ? status.failure : null;
  const becameReady =
    status.state === 'ready' && memory.state !== 'ready' && releaseVersion !== null && !memory.readyVersions.includes(releaseVersion);
  const readyVersion = becameReady ? releaseVersion : null;

  return {
    memory: {
      failureSeq: Math.max(memory.failureSeq, failureSeq),
      state: status.state,
      readyVersions: readyVersion === null ? memory.readyVersions : [...memory.readyVersions, readyVersion],
    },
    failure,
    readyVersion,
    leftReady: memory.state === 'ready' && status.state !== 'ready',
  };
}

/**
 * Builds the failure toast's body: the updater's reason followed by where
 * Bridge stays. A reason that already ends with a period does not double it.
 * @param message The updater's reason.
 * @param currentVersion The installed version.
 * @returns The description.
 */
export function formatUpdateFailureDescription(message: string, currentVersion: string): string {
  const reason = message.trim().replace(/\.+$/, '');
  const stays = `Bridge stays on ${currentVersion}.`;
  return reason === '' ? stays : `${reason}. ${stays}`;
}

/**
 * Builds the danger toast for a failed update action.
 * @param failure The failure to announce.
 * @param currentVersion The installed version.
 * @returns The notification; ephemeral, because nothing on it needs an answer.
 */
export function buildUpdateFailureNotification(failure: UpdateFailure, currentVersion: string): AppNotification {
  return {
    severity: 'error',
    title: failure.stage === 'check' ? 'Bridge could not check for updates' : 'The update could not be installed',
    description: formatUpdateFailureDescription(failure.message, currentVersion),
    dedupeKey: `${UPDATE_FAILURE_TOAST_ID_PREFIX}${failure.seq}`,
  };
}

/**
 * Builds the success toast for a downloaded and verified update. It stays on
 * screen until the user restarts or the update leaves `ready`: it asks for a
 * decision, and a four-second timer must not decide for the user.
 * @param version The version that is ready.
 * @param restart Starts the restart.
 * @returns The notification.
 */
export function buildUpdateReadyNotification(version: string, restart: () => void): AppNotification {
  return {
    severity: 'success',
    title: 'Update ready',
    description: `Restart Bridge to finish installing ${version}.`,
    actions: [{ label: 'Restart', onPress: restart, variant: 'primary' }],
    persistent: true,
    dedupeKey: `${UPDATE_READY_TOAST_ID_PREFIX}${version}`,
  };
}
