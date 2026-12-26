import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useLayoutEffect } from "react";

import { useMusic } from "../music/store";
import {
  selectThreadPanelOpen,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../../../rightPanelStore";

/** How many games of a chat want quiet, and what puts its panels back after the last one. */
const quieted = new Map<string, { games: number; readonly restore: () => void }>();

function shutPanels(ref: ScopedThreadRef): () => void {
  const panels = useRightPanelStore.getState();
  const right = selectThreadRightPanelState(panels.byThreadKey, ref).isOpen;
  const cards = (["inline", "popover"] as const).filter((card) =>
    selectThreadPanelOpen(panels.threadPanelVisibilityByThreadKey, ref, card),
  );
  if (right) panels.close(ref);
  for (const card of cards) panels.setThreadPanelOpen(ref, card, false);
  return () => {
    const next = useRightPanelStore.getState();
    if (right) next.show(ref);
    for (const card of cards) next.setThreadPanelOpen(ref, card, true);
  };
}

/** Shuts the right panel and the details card for the game, and puts them back after. */
export function useQuietPanels(threadRef: ScopedThreadRef, quiet: boolean) {
  const { environmentId, threadId } = threadRef;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the panels live in their own store and must be put back when the stage goes
  useLayoutEffect(() => {
    if (!quiet) return;
    const key = `${environmentId}:${threadId}`;
    const state = quieted.get(key) ?? {
      games: 0,
      restore: shutPanels({ environmentId, threadId }),
    };
    state.games += 1;
    quieted.set(key, state);
    useMusic.setState({ quiet: true });
    return () => {
      state.games -= 1;
      if (state.games > 0) return;
      quieted.delete(key);
      useMusic.setState({ quiet: quieted.size > 0 });
      state.restore();
    };
  }, [environmentId, threadId, quiet]);
}
