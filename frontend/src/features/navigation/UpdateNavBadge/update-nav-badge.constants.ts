import type { UpdateState } from '../../../shared/contracts/updates.types';

/** The steps that tell the user an update is waiting on them or on its way. */
export const UPDATE_BADGE_STATES: ReadonlySet<UpdateState> = new Set(['available', 'downloading', 'verifying', 'ready']);
