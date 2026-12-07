import { describe, expect, it, vi } from 'vitest';
import { useIsolatedWailsRuntime } from './bridge-runtime-source.test-support';
import { installWailsHost, wireFailure } from '../../test/wails-host.test-support';

/** A coded internal failure exactly as the desktop error formatter sends it. */
const codedFailure = '{"code":"internal","message":"open file dialog: dialog crashed"}';

/** Builds a Wails binding that rejects with the coded internal failure. */
function rejectingBinding() {
  return vi.fn().mockRejectedValue(wireFailure(codedFailure));
}

describe('shell binding adapters', () => {
  useIsolatedWailsRuntime();

  it('metadata lookup reports a failed search and detail as the error outcome carrying the binding message', async () => {
    installWailsHost({ SearchMyAnimeList: rejectingBinding(), GetMyAnimeListDetail: rejectingBinding() });
    const { createMetadataLookupSource } = await import('../metadata-lookup-source/metadata-lookup-source.helpers');
    const source = createMetadataLookupSource();

    await expect(source.SearchMyAnimeList('Bleach')).resolves.toEqual({ outcome: 'error', message: 'open file dialog: dialog crashed', candidates: [] });
    await expect(source.GetMyAnimeListDetail(1)).resolves.toEqual({ outcome: 'error', message: 'open file dialog: dialog crashed' });
  });

  it('downloads rejects a failed JDownloader limit read with its plain message', async () => {
    installWailsHost({ GetJDMaxSimultaneousDownloads: rejectingBinding() });
    const { createDownloadsSource } = await import('../download-runtime-source/downloads-source.helpers');

    await expect(createDownloadsSource().getJDMaxSimultaneousDownloads()).rejects.toMatchObject({
      name: 'BridgeError',
      code: 'internal',
      message: 'open file dialog: dialog crashed',
    });
  });
});
