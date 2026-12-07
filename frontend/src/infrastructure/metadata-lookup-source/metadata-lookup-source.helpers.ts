import { GetMyAnimeListDetail, SearchMyAnimeList } from '../../../bindings/autoreas-bridge/internal/desktop/app';
import type {
  AnimeMetadataLookupSource,
  MyAnimeListDetailResultDTO,
  MyAnimeListSearchResultDTO,
} from '../../shared/metadata-lookup/ui/AnimeMetadataLookupModal/use-anime-metadata-lookup';
import { METADATA_LOOKUP_SOURCE_RUNTIME_UNAVAILABLE_MESSAGE, METADATA_LOOKUP_SOURCE_STATE } from './metadata-lookup-source.constants';
import { withBridgeErrors } from '../bridge-error/bridge-error.helpers';
import { hasWailsHost } from '../../shared/helpers/wails-host.helpers';
import { waitForBindings } from '../wails-bindings.helpers';

/**
 * Creates the singleton runtime-backed metadata lookup source with safe
 * degraded defaults. Every call waits
 * for the Wails host to announce itself -- `SearchMyAnimeList`/
 * `GetMyAnimeListDetail` are generated bindings, so calling them outside
 * the host rejects; a feature must never import them directly for exactly
 * that reason.
 *
 * The degraded default reports `outcome: 'error'`, never a silent empty
 * candidate list -- `useAnimeMetadataLookup` maps an `'error'` outcome to its
 * own `'failed'` state, and a zero-candidate search is a distinct, legitimate
 * outcome (`AnimePatchOutcomeNoOp`) this source must not be confused with.
 * A failed lookup rejects with a coded error since the shell slice; this source
 * reports it as the same `'error'` outcome carrying the binding's message.
 */
export function createMetadataLookupSource(): AnimeMetadataLookupSource {
  if (METADATA_LOOKUP_SOURCE_STATE.sharedSource !== null) {
    return METADATA_LOOKUP_SOURCE_STATE.sharedSource;
  }

  METADATA_LOOKUP_SOURCE_STATE.sharedSource = {
    SearchMyAnimeList(query: string): Promise<MyAnimeListSearchResultDTO> {
      return waitForBindings(hasWailsHost).then((isReady): Promise<MyAnimeListSearchResultDTO> => {
        return isReady
          ? withBridgeErrors(SearchMyAnimeList(query)).catch((error: Error) => ({ outcome: 'error', message: error.message, candidates: [] }))
          : Promise.resolve({ outcome: 'error', message: METADATA_LOOKUP_SOURCE_RUNTIME_UNAVAILABLE_MESSAGE, candidates: [] });
      });
    },
    GetMyAnimeListDetail(malId: number): Promise<MyAnimeListDetailResultDTO> {
      return waitForBindings(hasWailsHost).then((isReady): Promise<MyAnimeListDetailResultDTO> => {
        return isReady
          ? withBridgeErrors(GetMyAnimeListDetail(malId)).catch((error: Error) => ({ outcome: 'error', message: error.message }))
          : Promise.resolve({ outcome: 'error', message: METADATA_LOOKUP_SOURCE_RUNTIME_UNAVAILABLE_MESSAGE });
      });
    },
  };

  return METADATA_LOOKUP_SOURCE_STATE.sharedSource;
}

/** Shared metadata lookup source singleton used across features. */
export const metadataLookupSource = createMetadataLookupSource(); // eslint-disable-line dharness/role-file-shape
