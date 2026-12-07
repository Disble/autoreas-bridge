import { afterEach, beforeEach, vi } from 'vitest';
import { resetWailsHost } from '../../test/wails-host.test-support';

/**
 * Installs the Wails host isolation every infrastructure adapter suite
 * needs: a fresh module registry and fake timers per test, with the stubbed
 * host reset before and after so no test observes bindings another test
 * installed.
 *
 * Call it as the first statement inside a `describe` block. The module
 * registry reset is why each test imports its adapter's `*.helpers` module
 * dynamically inside its own body rather than at the top of the file.
 *
 * This lives in one place because the block is shared by several suites;
 * repeating it in each would be a clone group.
 */
export function useIsolatedWailsRuntime(): void {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    resetWailsHost();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetWailsHost();
  });
}
