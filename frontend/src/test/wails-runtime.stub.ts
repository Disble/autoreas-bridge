// @ts-expect-error TS7016: the package ships declarations for its entry point only, not for dist/create.js
import * as CreateModule from '../../node_modules/@wailsio/runtime/dist/create.js';
import { wailsHostRegistry } from './wails-host.test-support';

/** The `WailsEvent` shape the real runtime hands to an `Events.On` listener. */
interface StubWailsEvent {
  readonly name: string;
  readonly data: unknown;
}

/**
 * Test stand-in for `@wailsio/runtime`, selected by `test.alias` in `vite.config.ts`. The model
 * classes the generated bindings define need the real `Create` helpers, so those are the package's
 * own. Event subscription and `Browser.OpenURL` route to the registry `installWailsEvents` and
 * `installWailsBrowser` fill, so a test drives exactly the calls production code makes.
 */
export const Create = CreateModule as typeof import('@wailsio/runtime').Create;

/** Mirrors the `Events` namespace members the application uses. */
export const Events = {
  /**
   * Attaches `callback` through the installed events seam and returns its unsubscribe; inert until
   * a test installs one.
   */
  On(eventName: string, callback: (event: StubWailsEvent) => void): () => void {
    const eventsOn = wailsHostRegistry().eventsOn;

    return eventsOn === null ? () => {} : eventsOn(eventName, (data) => callback({ name: eventName, data }));
  },
};

/** Mirrors the `Browser` namespace members the application uses. */
export const Browser = {
  /** Hands `url` to the installed browser seam; resolves like the real call once handled. */
  OpenURL(url: string): Promise<void> {
    wailsHostRegistry().openUrl?.(url);

    return Promise.resolve();
  },
};
