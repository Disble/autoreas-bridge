import { describe, expect, it } from 'vitest';
import { UpdateStatus as UpdateStatusModel } from '../../../bindings/autoreas-bridge/internal/desktop/models';
import { toUpdateStatus } from '../updates-source/updates-source.helpers';

describe('toUpdateStatus', () => {
  it('copies every field of a snapshot with a release, progress and failure', () => {
    const model = UpdateStatusModel.createFrom({
      enabled: true,
      currentVersion: '2.12.0',
      state: 'downloading',
      lastCheckedAt: '2027-01-14T10:00:00Z',
      release: { version: '2.13.0', notes: '- Fix', publishedAt: '2027-01-14T09:00:00Z', size: 18_400_000 },
      progress: { written: 9_200_000, total: 18_400_000 },
      failure: { seq: 2, stage: 'verify', message: 'signature mismatch' },
    });

    expect(toUpdateStatus(model)).toEqual({
      enabled: true,
      currentVersion: '2.12.0',
      state: 'downloading',
      lastCheckedAt: '2027-01-14T10:00:00Z',
      release: { version: '2.13.0', notes: '- Fix', publishedAt: '2027-01-14T09:00:00Z', size: 18_400_000 },
      progress: { written: 9_200_000, total: 18_400_000 },
      failure: { seq: 2, stage: 'verify', message: 'signature mismatch' },
    });
  });

  it('answers null for a missing release, progress and failure', () => {
    const model = UpdateStatusModel.createFrom({ enabled: false, currentVersion: 'dev', state: 'idle', lastCheckedAt: '' });

    expect(toUpdateStatus(model)).toMatchObject({ enabled: false, currentVersion: 'dev', release: null, progress: null, failure: null });
  });
});
