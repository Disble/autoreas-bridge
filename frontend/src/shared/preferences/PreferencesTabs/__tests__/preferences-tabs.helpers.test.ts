import { describe, expect, it } from 'vitest';
import { resolvePreferencesTab } from '../preferences-tabs.helpers';

describe('resolvePreferencesTab', () => {
  it.each([
    ['updates', 'updates'],
    ['backup', 'backup'],
    ['unknown', 'library'],
    ['', 'library'],
    [null, 'library'],
  ])('resolves %j to %s', (requested, expected) => {
    expect(resolvePreferencesTab(requested, ['library', 'backup', 'updates'])).toBe(expected);
  });
});
