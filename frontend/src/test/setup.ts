import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { callWailsAppStub, resetWailsHost } from './wails-host.test-support';

/**
 * Unmounts every rendered tree between tests.
 *
 * Testing Library only registers this for you when Vitest runs with
 * `globals: true`, and this project runs with `globals: false`, so until now a
 * suite kept its DOM unless it remembered `afterEach(cleanup)` itself — 19 of
 * 115 component suites did not. Leaked DOM does not merely fail loudly with
 * "found multiple elements"; it can also make a test pass on an element the
 * PREVIOUS test rendered. Registering it once here is the deterministic guard;
 * a per-file `afterEach(cleanup)` is discipline, and discipline is what these
 * 19 files already lost. Calling it twice is harmless.
 */
afterEach(cleanup);

/**
 * The one seam standing in for the Wails host. Adapters reach the Go side through the generated
 * `desktop.App` module and the `@wailsio/runtime` package. The package resolves to
 * `wails-runtime.stub.ts` (see `test.alias` in `vite.config.ts`); this mock answers every
 * generated binding from the stubs a test installs with `installWailsHost`. Nothing is stubbed on
 * `window`; the host signal is the real `_wails.environment` the host injects.
 */
vi.mock('../../bindings/autoreas-bridge/internal/desktop/app', () => {
    const stubs = new Map<string, (...args: readonly unknown[]) => Promise<unknown>>();

    return new Proxy({} as Record<string, unknown>, {
        has: (_target, name) => typeof name === 'string' && name !== 'then',
        get: (_target, name) => {
            if (typeof name !== 'string' || name === 'then' || name === '__esModule') {
                return undefined;
            }
            let stub = stubs.get(name);
            if (stub === undefined) {
                stub = (...args) => callWailsAppStub(name, args);
                stubs.set(name, stub);
            }
            return stub;
        },
    });
});

/** Returns every test to "no Wails host" so one suite never observes what another installed. */
afterEach(resetWailsHost);

/** jsdom does not implement ResizeObserver; every component under test gets a no-op stub instead. */
class ResizeObserverMock {
    observe() {
        // Deliberately inert: jsdom has no layout, so nothing can ever be observed.
    }

    unobserve() {
        // Deliberately inert: nothing was ever observed.
    }

    disconnect() {
        // Deliberately inert: there is no observation to tear down.
    }
}

Object.defineProperty(globalThis, 'ResizeObserver', {
    writable: true,
    configurable: true,
    value: ResizeObserverMock,
});

/**
 * jsdom does not implement IntersectionObserver either, and HeroUI's
 * `Table.LoadMore` sentinel (react-aria's `useLoadMoreSentinel`) constructs a
 * real one on mount, which otherwise throws and aborts the render. Unlike
 * the ResizeObserver stub above, this one is controllable: tests that need
 * to simulate a load-more sentinel entering the viewport import
 * `triggerIntersectionObservers` and call it after the sentinel has mounted.
 */
class IntersectionObserverMock implements IntersectionObserver {
    // NOSONAR typescript:S1444 -- reassigned on disconnect and by the reset helper
    // below, so readonly would not compile.
    static instances: IntersectionObserverMock[] = [];

    readonly root: Element | Document | null = null;
    readonly rootMargin: string = '';
    readonly scrollMargin: string = '';
    readonly thresholds: readonly number[] = [];
    private target: Element | null = null;

    constructor(private readonly callback: IntersectionObserverCallback) {
        IntersectionObserverMock.instances.push(this);
    }

    observe(target: Element) {
        this.target = target;
    }

    unobserve() {
        this.target = null;
    }

    disconnect() {
        this.target = null;
        IntersectionObserverMock.instances = IntersectionObserverMock.instances.filter((instance) => instance !== this);
    }

    takeRecords(): IntersectionObserverEntry[] {
        return [];
    }

    /** Test-only trigger: reports the currently-observed target's intersection state. */
    reportIntersection(isIntersecting: boolean) {
        if (!this.target) {
            return;
        }

        this.callback(
            [{ isIntersecting, target: this.target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
        );
    }
}

Object.defineProperty(globalThis, 'IntersectionObserver', {
    writable: true,
    configurable: true,
    value: IntersectionObserverMock,
});

/**
 * Simulates every currently-observed IntersectionObserver sentinel becoming
 * (or stopping being) visible. Used by tests exercising `Table.LoadMore`'s
 * near-bottom trigger, since jsdom never fires a real intersection.
 */
export function triggerIntersectionObservers(isIntersecting = true): void {
    for (const instance of IntersectionObserverMock.instances) {
        instance.reportIntersection(isIntersecting);
    }
}

// The registry is static, so it outlives any one test and every test file
// sharing a worker. A component that unmounts without disconnecting leaves its
// observer behind, and the next test's trigger then fires a callback belonging
// to a component that no longer exists -- which is exactly how the load-more
// windowing test came to pass alone and fail inside the full suite.
afterEach(() => {
    IntersectionObserverMock.instances = [];
});

if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'ResizeObserver', {
        writable: true,
        configurable: true,
        value: ResizeObserverMock,
    });

    Object.defineProperty(window, 'IntersectionObserver', {
        writable: true,
        configurable: true,
        value: IntersectionObserverMock,
    });

    // jsdom does not implement the Web Animations API; HeroUI's Tabs indicator
    // calls `element.getAnimations()` during its layout-effect transition, which
    // otherwise throws and aborts the whole render in every Tabs-based test.
    if (typeof Element.prototype.getAnimations !== 'function') {
        Object.defineProperty(Element.prototype, 'getAnimations', {
            writable: true,
            configurable: true,
            value: () => [],
        });
    }

    if (typeof window.matchMedia !== 'function') {
        Object.defineProperty(window, 'matchMedia', {
            writable: true,
            configurable: true,
            value: (query: string) => ({
                matches: false,
                media: query,
                onchange: null,
                addListener: () => {},
                removeListener: () => {},
                addEventListener: () => {},
                removeEventListener: () => {},
                dispatchEvent: () => false,
            }),
        });
    }
}
