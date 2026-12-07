/** A stubbed `desktop.App` binding, keyed by its Go method name. */
export type WailsAppStubs = Readonly<Record<string, unknown>>;

/** The subscription seam: attaches `listener` to `eventName` and returns the unsubscribe function. */
export type WailsEventsOn = (eventName: string, listener: (data: unknown) => void) => () => void;

/** What the mocked Wails modules delegate to. One instance per worker, shared across module resets. */
interface WailsHostRegistry {
  app: WailsAppStubs;
  eventsOn: WailsEventsOn | null;
  openUrl: ((url: string) => void) | null;
}

/** Key of the registry on `globalThis`, so a `vi.resetModules()` never splits it in two. */
const REGISTRY_KEY = Symbol.for('autoreas.test.wails-host');

/** The registry the mocks in `setup.ts` read; created on first use. */
export function wailsHostRegistry(): WailsHostRegistry {
  const holder = globalThis as unknown as Record<symbol, WailsHostRegistry | undefined>;
  holder[REGISTRY_KEY] ??= { app: {}, eventsOn: null, openUrl: null };

  return holder[REGISTRY_KEY];
}

/** Writes the environment the real host injects, which is the signal `hasWailsHost` reads. */
function announceWailsHost(): void {
  if (typeof window === 'undefined') {
    return;
  }

  const holder = window as unknown as { _wails?: Record<string, unknown> };
  holder._wails = { ...holder._wails, environment: { OS: 'windows', Arch: 'amd64', Debug: false } };
}

/**
 * Makes the page look like it runs inside a Wails host and routes every generated `desktop.App`
 * call to `app`. A binding with no stub rejects, so a test never silently reaches a method it did
 * not set up. This is the single seam standing in for the Go side: tests call it instead of
 * assigning globals.
 *
 * @param app The stubbed bindings by Go method name; merged over any earlier call.
 */
export function installWailsHost(app: WailsAppStubs = {}): void {
  const registry = wailsHostRegistry();
  registry.app = { ...registry.app, ...app };
  announceWailsHost();
}

/**
 * Routes `Events.On` to `eventsOn`, the way the host would deliver a backend event, and marks the
 * host present. The listener the production code registers receives a `WailsEvent`-shaped object
 * whose `data` is what `eventsOn`'s caller emits.
 *
 * @param eventsOn Attaches a listener for one event name and returns its unsubscribe.
 */
export function installWailsEvents(eventsOn: WailsEventsOn): void {
  wailsHostRegistry().eventsOn = eventsOn;
  announceWailsHost();
}

/**
 * Routes `Browser.OpenURL` to `openUrl` and marks the host present.
 *
 * @param openUrl Called with the URL the page asked the host to open.
 */
export function installWailsBrowser(openUrl: (url: string) => void): void {
  wailsHostRegistry().openUrl = openUrl;
  announceWailsHost();
}

/**
 * Removes the host's injected environment but keeps every installed stub reachable. A test uses it
 * to prove an adapter checks for the host before it calls a binding that would otherwise answer.
 */
export function withdrawWailsHost(): void {
  if (typeof window !== 'undefined') {
    Reflect.deleteProperty(window, '_wails');
  }
}

/** Returns the page to "no host": no stubs, no events, no browser, no injected environment. */
export function resetWailsHost(): void {
  const registry = wailsHostRegistry();
  registry.app = {};
  registry.eventsOn = null;
  registry.openUrl = null;

  if (typeof window !== 'undefined') {
    Reflect.deleteProperty(window, '_wails');
  }
}

/**
 * Calls the stub for `name`, or rejects when the test installed none. Used by the mocked
 * `desktop.App` module for every generated binding.
 */
export function callWailsAppStub(name: string, args: readonly unknown[]): Promise<unknown> {
  const stub = wailsHostRegistry().app[name];
  if (typeof stub !== 'function') {
    return Promise.reject(new Error(`no stub installed for the ${name} binding`));
  }

  return Promise.resolve((stub as (...stubArgs: readonly unknown[]) => unknown)(...args));
}

/**
 * Builds the rejection a failed v3 binding call produces for a coded failure: an Error whose message
 * is the Go error text and whose `cause` is the `MarshalError` JSON the runtime already parsed.
 *
 * @param code The ADR-032 failure code.
 * @param message The Go error text.
 * @returns The value a stubbed binding rejects with.
 */
export function codedBindingFailure(code: string, message: string): Error {
  return new Error(message, { cause: { code, message } });
}

/**
 * Same as `codedBindingFailure`, for a table row that carries the failure as text: a coded failure
 * is the JSON `{"code":…,"message":…}` the Go `MarshalError` produces, anything else is a plain
 * uncoded Go error message.
 *
 * @param text The marshaled failure, or a plain error message.
 * @returns The value a stubbed binding rejects with.
 */
export function wireFailure(text: string): Error {
  try {
    const parsed = JSON.parse(text) as { code?: unknown; message?: unknown } | null;
    if (typeof parsed?.code === 'string' && typeof parsed.message === 'string') {
      return codedBindingFailure(parsed.code, parsed.message);
    }
  } catch {
    // Not JSON: an uncoded failure carries only its message.
  }

  return new Error(text);
}
