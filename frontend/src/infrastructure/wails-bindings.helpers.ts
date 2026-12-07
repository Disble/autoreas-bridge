import { Events } from '@wailsio/runtime';
import { hasWailsHost } from '../shared/helpers/wails-host.helpers';
import type { RuntimeEventSource } from '../shared/query/invalidation-bridge/invalidation-bridge.types';

/** Poll interval (ms) while waiting for the Wails host to announce itself. */
export const WAILS_BINDINGS_POLL_MS = 50; // eslint-disable-line dharness/role-file-shape

/** Maximum time (ms) to wait for the Wails host before degrading safely. */
export const WAILS_BINDINGS_TIMEOUT_MS = 5000; // eslint-disable-line dharness/role-file-shape

/**
 * Polls an injected readiness predicate until it succeeds or the timeout is
 * reached. The predicate keeps adapter-specific readiness decisions at the
 * call site while this helper owns only the shared timing behavior.
 */
export function waitForBindings(
  isReady: () => boolean,
  pollMs = WAILS_BINDINGS_POLL_MS,
  timeoutMs = WAILS_BINDINGS_TIMEOUT_MS,
): Promise<boolean> {
  if (isReady()) {
    return Promise.resolve(true);
  }

  return new Promise<boolean>((resolve) => {
    const startedAt = Date.now();
    const intervalId = window.setInterval(() => {
      const isTimedOut = Date.now() - startedAt >= timeoutMs;

      if (isReady()) {
        window.clearInterval(intervalId);
        resolve(true);
        return;
      }

      if (isTimedOut) {
        window.clearInterval(intervalId);
        resolve(false);
      }
    }, pollMs);
  });
}

/**
 * Invokes a generated Go binding once the Wails host is present and otherwise
 * delegates the degraded result to the calling adapter's explicit fallback.
 * Generated v3 bindings are plain HTTP calls to the host, so readiness is the
 * host's own announcement (`hasWailsHost`), not a per-binding global.
 */
export function invokeGoBinding<T>(invoke: () => Promise<T>, fallback: () => T | Promise<T>): Promise<T> {
  return waitForBindings(hasWailsHost).then((isReady) => {
    return isReady ? invoke() : fallback();
  });
}

/**
 * Narrows a generated binding's result to the type an adapter's port declares. The v3 generator types
 * a Go pointer field `T | null` (and returns a `CancellablePromise`) where the v2 bindings typed it
 * optional; the JSON on the wire is the same one the contracts were written against, so adapters keep
 * their contracts' optionality here instead of widening every consumer. Use it only where the
 * generated type and the contract differ in null-ness.
 *
 * @param call The generated binding's pending result.
 * @returns A plain promise of the contract type.
 */
export function narrowBinding<T>(call: PromiseLike<unknown>): Promise<T> {
  return Promise.resolve(call) as Promise<T>;
}

/**
 * Reads a generated optional string map as the plain record the contracts use. The v3 generator types
 * a Go `map[string]string` as `{ [_ in string]?: string }` (every value possibly absent); JSON never
 * carries an absent value, so dropping them changes nothing at runtime.
 *
 * @param map The generated map, or undefined when the field was omitted.
 * @returns The same entries as a record of strings, or undefined.
 */
export function toStringRecord(map: { readonly [key in string]?: string } | undefined): Readonly<Record<string, string>> | undefined {
  if (map === undefined) {
    return undefined;
  }

  return Object.fromEntries(Object.entries(map).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

/**
 * Subscribes to a backend event and hands the listener the event's payload. The v3 runtime delivers
 * a `WailsEvent` whose `data` is the single argument the Go side emitted; the listener sees only
 * that, which is what every adapter parses.
 *
 * The payload type is the caller's claim about the Go emit;
 * adapters still validate what they do not trust.
 *
 * @param eventName The Go event name from `app_runtime_event_names.go`.
 * @param listener Receives the payload of each delivery.
 * @returns The function that removes this listener.
 */
export function onWailsEvent<T = unknown>(eventName: string, listener: (payload: T) => void): () => void {
  return Events.On(eventName, (event) => listener(event.data as T));
}

/**
 * Shares one Wails runtime listener across consumers and releases its runtime
 * subscriptions once the final consumer unsubscribes. Sources supply only the
 * event-specific attachment while this helper preserves the shared lifecycle.
 */
export function createRuntimeSubscription<T>(
  attachRuntime: (emit: (payload: T) => void) => (() => void) | readonly (() => void)[],
) {
  const listeners = new Set<(payload: T) => void>();
  let runtimeUnsubscribes: readonly (() => void)[] = [];

  const emit = (payload: T) => {
    for (const listener of listeners) {
      listener(payload);
    }
  };

  const releaseRuntimeListeners = () => {
    if (runtimeUnsubscribes.length === 0) {
      return;
    }

    const unsubscribes = runtimeUnsubscribes;
    runtimeUnsubscribes = [];
    for (const unsubscribe of unsubscribes) {
      unsubscribe();
    }
  };

  const ensureRuntimeListeners = () => {
    void waitForBindings(hasWailsHost).then((isReady) => {
      if (!isReady || runtimeUnsubscribes.length > 0 || listeners.size === 0) {
        return;
      }

      const unsubscribe = attachRuntime(emit);
      runtimeUnsubscribes = typeof unsubscribe === 'function' ? [unsubscribe] : unsubscribe;
    });
  };

  return {
    subscribe(listener: (payload: T) => void) {
      listeners.add(listener);
      ensureRuntimeListeners();

      let subscribed = true;

      return () => {
        if (!subscribed) {
          return;
        }

        subscribed = false;
        listeners.delete(listener);

        if (listeners.size === 0) {
          releaseRuntimeListeners();
        }
      };
    },
  };
}

/**
 * The Wails adapter of the `RuntimeEventSource` port the invalidation bridge
 * (`shared/query`) listens through. Each event name gets one shared
 * `createRuntimeSubscription`, so StrictMode double mounts and several
 * subscribers attach one runtime listener, released after the last one leaves.
 */
export function createRuntimeEventSource(): RuntimeEventSource {
  const subscriptions = new Map<string, ReturnType<typeof createRuntimeSubscription<unknown>>>();

  return {
    subscribe(eventName, listener) {
      let subscription = subscriptions.get(eventName);
      if (subscription === undefined) {
        subscription = createRuntimeSubscription<unknown>((emit) => onWailsEvent(eventName, emit));
        subscriptions.set(eventName, subscription);
      }

      return subscription.subscribe(() => listener());
    },
  };
}
