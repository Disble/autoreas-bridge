import { createBridgeError, isBridgeError, isBridgeErrorCode } from '../../shared/query/bridge-error/bridge-error.helpers';
import type { BridgeError } from '../../shared/query/bridge-error/bridge-error.types';

/**
 * Reads the coded failure a Wails v3 call rejection carries. The desktop `MarshalError`
 * (`internal/desktop/app_readiness.go`) sends a coded failure as the JSON
 * `{"code":…,"message":…}`, which the runtime delivers, already parsed, as the `cause` of the
 * call error. Anything else is `internal` with its original text: an uncoded plain message, an
 * argument error, a call timeout, an unknown code or a non-Error rejection. It never invents a
 * fallback value.
 */
export function parseBridgeError(rejection: unknown): BridgeError {
  if (isBridgeError(rejection)) {
    return rejection;
  }
  if (!(rejection instanceof Error)) {
    return createBridgeError('internal', String(rejection));
  }

  return parseCodedCause(rejection.cause) ?? createBridgeError('internal', rejection.message);
}

/** Reads the marshaled failure from a call error's cause; null when the cause is not a coded failure. */
function parseCodedCause(cause: unknown): BridgeError | null {
  if (typeof cause !== 'object' || cause === null) {
    return null;
  }

  const { code, message } = cause as { code?: unknown; message?: unknown };
  return isBridgeErrorCode(code) && typeof message === 'string' ? createBridgeError(code, message) : null;
}

/**
 * Wraps a binding call so its rejection is always a `BridgeError`. Infrastructure
 * sources call bindings through this; `shared/query` then reads the code.
 */
export function withBridgeErrors<T>(call: Promise<T>): Promise<T> {
  return call.catch((rejection: unknown) => {
    throw parseBridgeError(rejection);
  });
}
