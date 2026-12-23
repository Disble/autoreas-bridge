import { describe, expect, it, vi } from 'vitest';
import { createEpisodeScheduleSource, dayBadge, episodeDayLabel, formatLongEpisodeChipLabel, formatLongEpisodeChipTooltip, getEpisodeEmptyStateCopy, getEpisodeEmptyStateNavigation, getEpisodeFilterOptions, getDefaultEpisodeDay, getDefaultLensSelection, getInitialEpisodeSelection, toEpisodeScheduleRows, toEpisodeViewLens } from '../episode-schedule-panel.helpers';
import type { EpisodeDayCount, EpisodeScheduleItem } from '../../../../../shared/contracts/episodes.types';
import type { EpisodeScheduleSource, CoverEntry } from '../episode-schedule-panel.types';
import { createBridgeError } from '../../../../../shared/query/bridge-error/bridge-error.helpers';
import { BRIDGE_ANIME_SOURCE, BRIDGE_SEASON_SOURCE } from '../../../../../shared/query/bridge-runtime/bridge-runtime.constants';

describe('toEpisodeScheduleRows', () => {
  it('preserves an explicitly injected source for isolated hook tests', () => {
    const source = {} as EpisodeScheduleSource;

    expect(createEpisodeScheduleSource(source)).toBe(source);
  });

  it('reads covers through the anime module and the open season through the season module by default', async () => {
    const getAnimeCover = vi.spyOn(BRIDGE_ANIME_SOURCE, 'getAnimeCover');
    vi.when(getAnimeCover)
      .calledWith('a1').thenResolve({ source: 'cover', dataUrl: 'data:image/png;base64,AA' })
      .calledWith('a2').thenResolve({ source: 'placeholder' });
    const readSeason = vi.spyOn(BRIDGE_SEASON_SOURCE, 'readSeason').mockResolvedValue(null);
    const source = createEpisodeScheduleSource();

    await expect(source.getAnimeCover('a1')).resolves.toEqual({ source: 'cover', dataUrl: 'data:image/png;base64,AA' });
    await expect(source.getAnimeCover('a2')).resolves.toEqual({ source: 'placeholder' });
    await expect(source.readSeason()).resolves.toBeNull();
    expect(getAnimeCover.mock.calls).toEqual([['a1'], ['a2']]);
    expect(readSeason).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it('rejects a cover read the anime module rejects', async () => {
    vi.spyOn(BRIDGE_ANIME_SOURCE, 'getAnimeCover').mockRejectedValue(createBridgeError('unavailable', 'anime is starting'));

    await expect(createEpisodeScheduleSource().getAnimeCover('a1')).rejects.toMatchObject({ code: 'unavailable' });
    vi.restoreAllMocks();
  });

  it('maps progress and remaining labels without hiding fractional progress', () => {
    const items: readonly EpisodeScheduleItem[] = [
      {
        animeId: 'anime-1',
        animeName: 'Frieren',
        day: 'Viernes',
        dayOrder: 1,
        status: 0,
        folderPath: '/anime/frieren',
        hasCover: false,
        modified_at: 1000,
        episodesWatched: 10.5,
        pageUrl: '',
        totalEpisodes: 28,
      },
    ];

    expect(toEpisodeScheduleRows(items)).toEqual([
      {
        id: 'anime-1',
        name: 'Frieren',
        stateLabel: 'Viendo',
        isProgressBlocked: false,
        watchedLabel: '10.5 watched',
        remainingLabel: '17.5 remaining',
        progressTitle: '10.5 watched of 28 · 17.5 remaining',
        totalLabel: 'of 28',
        modifiedAt: 1000,
        hasPage: false,
        hasFolder: true,
        folderPath: '/anime/frieren',
        pageUrl: '',
        coverDataUrl: undefined,
        showCoverPlaceholder: true,
      },
    ]);
  });

  it('clamps remaining episodes to zero while keeping fractional watched progress', () => {
    const items: readonly EpisodeScheduleItem[] = [
      {
        animeId: 'anime-1',
        animeName: 'Frieren',
        day: 'Viernes',
        dayOrder: 1,
        status: 0,
        hasCover: false,
        modified_at: 1000,
        episodesWatched: 12.5,
        totalEpisodes: 12,
      },
    ];

    expect(toEpisodeScheduleRows(items)[0]).toMatchObject({
      watchedLabel: '12.5 watched',
      remainingLabel: '0 remaining',
      progressTitle: '12.5 watched of 12 · 0 remaining',
    });
  });

  it('marks completed, paused, and dropped anime as blocked for direct progress changes', () => {
    const items: readonly EpisodeScheduleItem[] = [
      {
        animeId: 'anime-1',
        animeName: 'Paused',
        day: 'Viernes',
        dayOrder: 1,
        status: 3,
        hasCover: false,
        modified_at: 1000,
        episodesWatched: 4,
      },
    ];

    expect(toEpisodeScheduleRows(items)[0]?.isProgressBlocked).toBe(true);
    expect(toEpisodeScheduleRows(items)[0]?.remainingLabel).toBe('Unknown remaining');
  });

  it('derives hasPage/hasFolder from the literal path strings, defaulting to empty when absent', () => {
    const items: readonly EpisodeScheduleItem[] = [
      {
        animeId: 'anime-1',
        animeName: 'No paths',
        day: 'Viernes',
        dayOrder: 1,
        status: 0,
        hasCover: false,
        modified_at: 1000,
        episodesWatched: 1,
      },
      {
        animeId: 'anime-2',
        animeName: 'Both paths',
        day: 'Viernes',
        dayOrder: 1,
        status: 0,
        folderPath: '/anime/both',
        hasCover: false,
        modified_at: 1000,
        episodesWatched: 1,
        pageUrl: 'https://example.com/both',
      },
    ];

    const rows = toEpisodeScheduleRows(items);

    expect(rows[0]).toMatchObject({ folderPath: '', hasFolder: false, hasPage: false, pageUrl: '' });
    expect(rows[1]).toMatchObject({ folderPath: '/anime/both', hasFolder: true, hasPage: true, pageUrl: 'https://example.com/both' });
  });

  it('shows the placeholder when hasCover is false, regardless of any cover entry', () => {
    const items: readonly EpisodeScheduleItem[] = [
      { animeId: 'anime-1', animeName: 'No cover', day: 'Viernes', dayOrder: 1, status: 0, hasCover: false, modified_at: 1000, episodesWatched: 1 },
    ];
    const covers = new Map<string, CoverEntry>([['anime-1', { dataUrl: 'data:image/png;base64,abc', status: 'cover' }]]);

    expect(toEpisodeScheduleRows(items, covers)[0]).toMatchObject({ coverDataUrl: undefined, showCoverPlaceholder: true });
  });

  it('shows the placeholder while the cover is loading or missing from the map', () => {
    const items: readonly EpisodeScheduleItem[] = [
      { animeId: 'anime-1', animeName: 'Loading', day: 'Viernes', dayOrder: 1, status: 0, hasCover: true, modified_at: 1000, episodesWatched: 1 },
      { animeId: 'anime-2', animeName: 'Placeholder', day: 'Viernes', dayOrder: 1, status: 0, hasCover: true, modified_at: 1000, episodesWatched: 1 },
    ];
    const covers = new Map<string, CoverEntry>([
      ['anime-1', { status: 'loading' }],
      ['anime-2', { status: 'placeholder' }],
    ]);

    const rows = toEpisodeScheduleRows(items, covers);

    expect(rows[0]).toMatchObject({ coverDataUrl: undefined, showCoverPlaceholder: true });
    expect(rows[1]).toMatchObject({ coverDataUrl: undefined, showCoverPlaceholder: true });
  });

  it('shows the resolved cover once the entry resolves to a data URL', () => {
    const items: readonly EpisodeScheduleItem[] = [
      { animeId: 'anime-1', animeName: 'Resolved', day: 'Viernes', dayOrder: 1, status: 0, hasCover: true, modified_at: 1000, episodesWatched: 1 },
    ];
    const covers = new Map<string, CoverEntry>([['anime-1', { dataUrl: 'data:image/png;base64,abc', status: 'cover' }]]);

    expect(toEpisodeScheduleRows(items, covers)[0]).toMatchObject({ coverDataUrl: 'data:image/png;base64,abc', showCoverPlaceholder: false });
  });
});

describe('getDefaultEpisodeDay', () => {
  it('returns the current Spanish weekday name', () => {
    expect(getDefaultEpisodeDay(new Date('2026-07-03T12:00:00'))).toBe('Viernes');
  });
});

describe('episode filter selection', () => {
  it('uses season lenses and starts on Ver hoy when season mode is active', () => {
    expect(getEpisodeFilterOptions(true)).toEqual(['Sin ver', 'Visto', 'Ver hoy']);
    expect(getInitialEpisodeSelection({ isSeasonMode: true, today: new Date('2026-07-04T12:00:00') })).toBe('Ver hoy');
  });

  it('uses weekday lenses and starts on today when season mode is inactive', () => {
    expect(getEpisodeFilterOptions(false)).toContain('Sábado');
    expect(getInitialEpisodeSelection({ isSeasonMode: false, today: new Date('2026-07-04T12:00:00') })).toBe('Sábado');
  });
});

describe('getDefaultLensSelection', () => {
  it('opens the season lens on Ver hoy', () => {
    expect(getDefaultLensSelection('season', new Date('2026-07-04T12:00:00'))).toBe('Ver hoy');
  });

  it('opens the daily lens on the current weekday', () => {
    expect(getDefaultLensSelection('daily', new Date('2026-07-04T12:00:00'))).toBe('Sábado');
  });
});

describe('toEpisodeViewLens', () => {
  it('keeps supported keys and defaults unknown values to daily', () => {
    expect(toEpisodeViewLens('season')).toBe('season');
    expect(toEpisodeViewLens('daily')).toBe('daily');
    expect(toEpisodeViewLens('garbage')).toBe('daily');
  });
});

describe('dayBadge', () => {
  const counts: readonly EpisodeDayCount[] = [
    { count: 2, day: 'Lunes' },
    { count: 0, day: 'Martes' },
  ];

  it('returns the count for a matching day with a positive count', () => {
    expect(dayBadge('Lunes', counts)).toBe(2);
  });

  it('returns undefined for a day with a zero count', () => {
    expect(dayBadge('Martes', counts)).toBeUndefined();
  });

  it('returns undefined for a day absent from the counts list', () => {
    expect(dayBadge('Domingo', counts)).toBeUndefined();
  });
});

describe('episodeDayLabel', () => {
  it('returns the English weekday name for each Spanish weekday key', () => {
    expect(episodeDayLabel('Lunes')).toBe('Monday');
    expect(episodeDayLabel('Martes')).toBe('Tuesday');
    expect(episodeDayLabel('Miércoles')).toBe('Wednesday');
    expect(episodeDayLabel('Jueves')).toBe('Thursday');
    expect(episodeDayLabel('Viernes')).toBe('Friday');
    expect(episodeDayLabel('Sábado')).toBe('Saturday');
    expect(episodeDayLabel('Domingo')).toBe('Sunday');
  });

  it('leaves ADR-007 season status literals unchanged (not weekday keys)', () => {
    expect(episodeDayLabel('Ver hoy')).toBe('Ver hoy');
    expect(episodeDayLabel('Visto')).toBe('Visto');
    expect(episodeDayLabel('Sin ver')).toBe('Sin ver');
  });
});

describe('getEpisodeEmptyStateCopy', () => {
  it('names the selected weekday in both the daily title and description', () => {
    expect(getEpisodeEmptyStateCopy('daily', 'Viernes')).toEqual({
      title: 'Nothing scheduled for Friday',
      description: 'No active anime are scheduled for Friday. Create one to put it on your schedule.',
      kind: 'first-run',
      action: 'create',
    });
  });

  it.each([
    ['Ver hoy', 'Nothing being watched today', "Ver hoy is today's batch. Pick it from Sin ver in Season, Intake & Daily. Each anime leaves Ver hoy on its own as you watch its episodes."],
  ])('explains the empty %s season section without repeating its name in the title, and points to Season', (section, title, description) => {
    expect(getEpisodeEmptyStateCopy('season', section)).toEqual({ title, description, kind: 'waiting-on-step', action: 'season' });
  });
});

// The Today long-episode mark (ODD 4 U1c): the chip names the NEXT episode
// with its whole minutes as one label, beside the status chip, with the
// whole sentence as its tooltip; a row with no mark carries no chip at all.
describe('formatLongEpisodeChipLabel', () => {
  it('names the NEXT episode with its whole minutes as one label', () => {
    expect(formatLongEpisodeChipLabel({ episode: 7, minutes: 45 })).toBe('Ep. 7 · 45 min');
  });
});

describe('formatLongEpisodeChipTooltip', () => {
  it('carries the whole sentence with the measured minutes', () => {
    expect(formatLongEpisodeChipTooltip({ episode: 7, minutes: 45 })).toBe('El próximo capítulo dura 45 minutos');
  });
});

describe('toEpisodeScheduleRows long-episode mark', () => {
  it('maps a marked row to the NEXT-episode chip, never the current progress', () => {
    const items: readonly EpisodeScheduleItem[] = [
      {
        animeId: 'anime-1',
        animeName: 'Bleach',
        day: 'Lunes',
        dayOrder: 1,
        status: 0,
        hasCover: false,
        modified_at: 1000,
        episodesWatched: 6,
        longNextEpisode: { episode: 7, minutes: 45 },
      },
    ];

    expect(toEpisodeScheduleRows(items)[0]).toMatchObject({
      longEpisodeChip: { label: 'Ep. 7 · 45 min', tooltip: 'El próximo capítulo dura 45 minutos' },
    });
  });

  it('leaves no chip on a row with no mark', () => {
    const items: readonly EpisodeScheduleItem[] = [
      {
        animeId: 'anime-1',
        animeName: 'One Piece',
        day: 'Lunes',
        dayOrder: 1,
        status: 0,
        hasCover: false,
        modified_at: 1000,
        episodesWatched: 28,
      },
    ];

    expect(toEpisodeScheduleRows(items)[0]?.longEpisodeChip).toBeUndefined();
  });
});

describe('getEpisodeEmptyStateCopy neutral season sections', () => {
  it.each(['Sin ver', 'Visto'])('describes %s neutrally: its raw grouping differs from the Daily board, so it claims nothing about how it fills', (section) => {
    expect(getEpisodeEmptyStateCopy('season', section)).toEqual({
      title: 'Nothing here right now',
      description: `No anime are set to ${section} right now.`,
      kind: 'waiting-on-step',
      action: 'season',
    });
  });
});

describe('getEpisodeEmptyStateNavigation', () => {
  it.each([
    ['season', 'Go to Season', '/season'],
    ['create', 'Create an anime', '/editor/create'],
  ] as const)('sends the %s action to its label and route', (action, label, route) => {
    expect(getEpisodeEmptyStateNavigation(action)).toEqual({ label, route });
  });
});
