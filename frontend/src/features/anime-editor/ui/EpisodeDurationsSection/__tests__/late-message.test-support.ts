import { act, renderHook } from '@testing-library/react';
import { useLayoutEffect, useState } from 'react';
import { vi } from 'vitest';
import { createBridgeQueryTestWrapper } from '../../../../../shared/query/test-support/bridge-query.test-support';

/**
 * Renders a card hook for `anime-1` and lets a test move it to `anime-2` while
 * a host message lands right after the commit that shows it, before React runs
 * the passive effects. `act` flushes both together, so the move runs outside it.
 * @param useCard The card hook, given the open anime.
 * @returns The hook result and the move.
 */
export function renderCardWithLateMessage<TCard>(useCard: (animeId: string) => TCard) {
  let select: (animeId: string) => void = () => undefined;
  let onShown: () => void = () => undefined;
  const { result } = renderHook(() => {
    const [animeId, setAnimeId] = useState('anime-1');
    select = setAnimeId;
    const card = useCard(animeId);
    useLayoutEffect(() => onShown(), [animeId]);
    return card;
  }, { wrapper: createBridgeQueryTestWrapper().wrapper });

  /**
   * Opens `anime-2` and delivers the message in the gap.
   * @param deliver Sends the message of the anime left behind.
   */
  const openOtherAnime = async (deliver: () => void): Promise<void> => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    try {
      await new Promise<void>((resolve) => {
        onShown = () => { setImmediate(() => { deliver(); resolve(); }); };
        select('anime-2');
      });
    } finally {
      vi.unstubAllGlobals();
    }
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  };

  return { result, openOtherAnime };
}
