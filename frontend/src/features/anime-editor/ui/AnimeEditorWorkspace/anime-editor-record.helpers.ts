import type { AnimeEditorRecord } from '../../../../shared/contracts/anime.types';
import { createAnimeEditorDraft, toEditorErrorMessage } from './anime-editor-workspace.helpers';
import type { AnimeEditorCallOrigin, AnimeEditorDraft, AnimeEditorRecordQueryRead, AnimeEditorRecordState, AnimeEditorSettledRecordRead } from './anime-editor-workspace.types';

/** Builds the draft for a new record, keeping the fields edited between `base` and `current`. */
function rebaseAnimeEditorDraft(record: AnimeEditorRecord | undefined, base: AnimeEditorDraft, current: AnimeEditorDraft): AnimeEditorDraft {
  const edited = Object.entries(current).filter(([field, value]) => value !== base[field as keyof AnimeEditorDraft]);
  return { ...createAnimeEditorDraft(record), ...Object.fromEntries(edited) };
}

/**
 * Returns the draft a call's answer compares the form with: the draft it was
 * pressed on, or the open record's own draft once a read replaced the form.
 */
function toAnimeEditorRebaseDraft(state: AnimeEditorRecordState, origin: AnimeEditorCallOrigin): AnimeEditorDraft {
  return state.settledReads === origin.settledReads ? origin.draft : createAnimeEditorDraft(state.selectedRecord);
}

/**
 * Applies the record a successful save or deactivate answered with. An answer
 * for an anime that is no longer open changes nothing.
 */
export function applyAnimeEditorAnswer(state: AnimeEditorRecordState, origin: AnimeEditorCallOrigin, record: AnimeEditorRecord | undefined): AnimeEditorRecordState {
  if (state.selectedRecord?.animeId !== origin.animeId) return state;
  return { ...state, selectedRecord: record, draft: rebaseAnimeEditorDraft(record, toAnimeEditorRebaseDraft(state, origin), state.draft), retainsAttemptedDraft: false };
}

/** Keeps the attempted draft after a refused or failed call, unless another anime is open by then. */
export function retainAnimeEditorAttempt(state: AnimeEditorRecordState, animeId: string, record?: AnimeEditorRecord): AnimeEditorRecordState {
  if (state.selectedRecord?.animeId !== animeId) return state;
  return { ...state, selectedRecord: record ?? state.selectedRecord, retainsAttemptedDraft: true };
}

/** Marks the draft the coming reload rebases on, unless another anime is open by then. */
export function markAnimeEditorReload(state: AnimeEditorRecordState, origin: AnimeEditorCallOrigin): AnimeEditorRecordState {
  return state.selectedRecord?.animeId === origin.animeId ? { ...state, draftAtCall: toAnimeEditorRebaseDraft(state, origin) } : state;
}

/** Replaces the record and its draft from one settled read, keeping the edits made since a restore or repeat of that anime. */
export function applyAnimeEditorSettledRead(state: AnimeEditorRecordState, read: AnimeEditorSettledRecordRead): AnimeEditorRecordState {
  const isReload = state.selectedRecord?.animeId === read.selectedRecord?.animeId;
  return {
    ...state,
    selectedRecord: read.selectedRecord,
    draft: rebaseAnimeEditorDraft(read.selectedRecord, (isReload ? state.draftAtCall : undefined) ?? state.draft, state.draft),
    draftAtCall: undefined,
    settledReads: state.settledReads + 1,
    retainsAttemptedDraft: false,
    recordLoadError: read.recordLoadError,
  };
}

/**
 * Returns the record read that replaces the draft once it settles: undefined
 * while the read fetches, shows the previous anime's data, or has not answered
 * yet. A failed read carries its message and no record.
 */
export function toAnimeEditorSettledRecordRead(read: AnimeEditorRecordQueryRead): AnimeEditorSettledRecordRead | undefined {
  if (read.isFetching || read.isPlaceholderData || read.status === 'pending') return undefined;
  return {
    stamp: `${read.status}:${read.dataUpdatedAt}:${read.errorUpdatedAt}`,
    selectedRecord: read.status === 'success' ? read.data?.record : undefined,
    recordLoadError: read.status === 'error' ? toEditorErrorMessage(read.error) : undefined,
  };
}

/** Returns the record read failure to show: none while the record reads again. */
export function toShownRecordLoadError(isLoadingRecord: boolean, recordLoadError: string | undefined): string | undefined {
  return isLoadingRecord ? undefined : recordLoadError;
}
