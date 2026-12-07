/** The slice of the `window._wails` global that only a Wails host populates. */
interface WailsHostWindow {
  readonly _wails?: { readonly environment?: unknown };
}

/**
 * Reports whether the page runs inside a Wails host. The `@wailsio/runtime` package creates an empty
 * `window._wails` on import, so that object proves nothing; the host injects `_wails.environment`
 * (`{ OS, Arch, Debug }`) after the page loads, and nothing else ever sets it. Tests, a plain browser
 * and the render smoke never have it, which is when adapters take their explicit fallback.
 */
export function hasWailsHost(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  const environment = (window as WailsHostWindow)._wails?.environment;

  return typeof environment === 'object' && environment !== null;
}
