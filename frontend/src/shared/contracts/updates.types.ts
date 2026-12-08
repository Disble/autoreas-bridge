/**
 * The update step Bridge reports. A failure is not a step: the status goes
 * back to the previous one and `failure` records what went wrong.
 */
export type UpdateState = 'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'verifying' | 'ready';

/** The version an update check found. */
export interface UpdateRelease {
  /** The new version, `X.Y.Z`. */
  readonly version: string;
  /** The release's CHANGELOG section as Markdown; `''` when the manifest carries none. */
  readonly notes: string;
  /** RFC 3339 publication time; `''` when unknown. */
  readonly publishedAt: string;
  /** Download size in bytes; `0` when unknown. */
  readonly size: number;
}

/** How much of the download has arrived. */
export interface UpdateProgress {
  /** Bytes written so far. */
  readonly written: number;
  /** Total bytes; `0` when the server did not say. */
  readonly total: number;
}

/** The last failed update action. */
export interface UpdateFailure {
  /** Grows by one on every failure, so a consumer can tell a new failure from one it already showed. */
  readonly seq: number;
  /** The step that failed. */
  readonly stage: 'check' | 'download' | 'verify' | 'install';
  /** The updater's reason. */
  readonly message: string;
}

/** The update snapshot Settings › Updates renders. */
export interface UpdateStatus {
  /** `false` on a development build or a copy that cannot update itself. */
  readonly enabled: boolean;
  /** The running version (`dev` on a development build). */
  readonly currentVersion: string;
  /** The current step. */
  readonly state: UpdateState;
  /** RFC 3339 time of the last finished check; `''` when none ran since Bridge started. */
  readonly lastCheckedAt: string;
  /** The version found; `null` until a check finds one. */
  readonly release: UpdateRelease | null;
  /** Download progress; `null` outside a download. */
  readonly progress: UpdateProgress | null;
  /** The last failure; `null` when none happened since Bridge started. */
  readonly failure: UpdateFailure | null;
}

/**
 * Port of the update commands (Go `App` bindings on the shell handle). Check
 * and download start the work and answer at once; the `updates.changed` event
 * reports every later step.
 */
export interface UpdatesSource {
  /** Reads the current snapshot. */
  readonly getStatus: () => Promise<UpdateStatus>;
  /** Starts a check; ignored when one does not fit the current step. */
  readonly check: () => Promise<UpdateStatus>;
  /** Starts downloading the version found; ignored without one. */
  readonly download: () => Promise<UpdateStatus>;
  /** Closes Bridge and opens the downloaded version. */
  readonly restart: () => Promise<void>;
}
