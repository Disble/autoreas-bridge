import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasWailsHost } from '../wails-host.helpers';

describe('hasWailsHost', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is true once the host has injected its environment', () => {
    vi.stubGlobal('window', { _wails: { environment: { OS: 'windows', Arch: 'amd64', Debug: false } } });

    expect(hasWailsHost()).toBe(true);
  });

  it('is false when only the runtime package created its empty global, which proves no host', () => {
    vi.stubGlobal('window', { _wails: {} });

    expect(hasWailsHost()).toBe(false);
  });

  it.each([
    ['no _wails global', {}],
    ['a null environment', { _wails: { environment: null } }],
    ['a non-object environment', { _wails: { environment: 'windows' } }],
  ])('is false with %s', (_label, fakeWindow) => {
    vi.stubGlobal('window', fakeWindow);

    expect(hasWailsHost()).toBe(false);
  });

  it('is false where there is no window at all', () => {
    vi.stubGlobal('window', undefined);

    expect(hasWailsHost()).toBe(false);
  });
});
