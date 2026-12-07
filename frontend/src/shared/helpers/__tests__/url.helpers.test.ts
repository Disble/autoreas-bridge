import { afterEach, describe, expect, it, vi } from 'vitest';
import { installWailsBrowser, resetWailsHost } from '../../../test/wails-host.test-support';
import { isValidDownloadPageUrl, openInDefaultBrowser } from '../url.helpers';

describe('isValidDownloadPageUrl', () => {
  it('accepts http and https URLs', () => {
    expect(isValidDownloadPageUrl('https://jkanime.net/frieren/')).toBe(true);
    expect(isValidDownloadPageUrl('http://example.test/a')).toBe(true);
    expect(isValidDownloadPageUrl('  https://example.test/a  ')).toBe(true);
  });

  it('rejects blank, non-URL text, and non-http(s) schemes', () => {
    expect(isValidDownloadPageUrl('')).toBe(false);
    expect(isValidDownloadPageUrl('   ')).toBe(false);
    expect(isValidDownloadPageUrl('jkanime.net/frieren')).toBe(false);
    expect(isValidDownloadPageUrl('not a url')).toBe(false);
    expect(isValidDownloadPageUrl('ftp://example.test/a')).toBe(false);
    expect(isValidDownloadPageUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('openInDefaultBrowser', () => {
  afterEach(() => {
    resetWailsHost();
    vi.unstubAllGlobals();
  });

  it('hands the URL to the Wails host, which opens the default browser', () => {
    const openUrl = vi.fn();
    vi.stubGlobal('window', {});
    installWailsBrowser(openUrl);

    openInDefaultBrowser('https://www.mediafire.com/file/a');

    expect(openUrl).toHaveBeenCalledExactlyOnceWith('https://www.mediafire.com/file/a');
  });

  it('opens nothing for a blank URL', () => {
    const openUrl = vi.fn();
    vi.stubGlobal('window', {});
    installWailsBrowser(openUrl);

    openInDefaultBrowser('');

    expect(openUrl).not.toHaveBeenCalled();
  });

  it('opens nothing outside a Wails host', () => {
    const openUrl = vi.fn();
    vi.stubGlobal('window', {});
    installWailsBrowser(openUrl);
    Reflect.deleteProperty(window, '_wails');

    expect(() => openInDefaultBrowser('https://example.test/a')).not.toThrow();
    expect(openUrl).not.toHaveBeenCalled();
  });
});
