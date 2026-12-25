/**
 * Games live here, beside the chats, each in an element of its own. The chat a game was opened in
 * takes that element in; in any other chat the game stays as it is, paused, until you come back.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { lazy, Suspense, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";

import { gameKey, useTaikoStore, type ChatGame, type OpenGame } from "./store";

const TaikoStage = lazy(() => import("./TaikoStage"));
const DoomStage = lazy(() => import("../doom/DoomStage"));
const LilyfallStage = lazy(() => import("../lilyfall/LilyfallStage"));

interface Slot {
  readonly element: HTMLElement;
  readonly onClosed: () => void;
}
const useSlots = create<Readonly<Record<string, Slot>>>(() => ({}));

/** The place in a chat where its game shows. */
export function GameSlot({
  threadRef,
  game,
  composerHeight,
  onClosed,
}: {
  threadRef: ScopedThreadRef;
  game: ChatGame;
  composerHeight: number;
  onClosed: () => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const key = gameKey(threadRef, game);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the host, outside this tree, which element shows the game
  useLayoutEffect(() => {
    const slot = { element: place.current!, onClosed };
    useSlots.setState({ [key]: slot });
    return () => {
      if (useSlots.getState()[key] !== slot) return;
      const { [key]: _gone, ...rest } = useSlots.getState();
      useSlots.setState(rest, true);
    };
  }, [key, onClosed]);
  return (
    <div
      ref={place}
      className="contents"
      style={{ "--taiko-composer": `${composerHeight}px` } as CSSProperties}
    />
  );
}

/** Comes before the game, so the game is on the page again when it takes the keyboard back. */
function Attach({ element, place }: { element: HTMLElement; place: HTMLElement | undefined }) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves the game's element into the chat that is on screen
  useLayoutEffect(() => {
    if (place === undefined) return;
    place.append(element);
    return () => element.remove();
  }, [element, place]);
  return null;
}

function HostedGame({ id, game }: { id: string; game: OpenGame }) {
  const slot = useSlots((slots) => slots[id]);
  const [element] = useState(() => {
    const made = document.createElement("div");
    made.style.display = "contents";
    return made;
  });
  const place = slot?.element;
  const shared = {
    threadRef: game.threadRef,
    away: place === undefined,
    onClosed: () => slot?.onClosed(),
  };
  return (
    <>
      <Attach element={element} place={place} />
      {createPortal(
        <Suspense fallback={null}>
          {game.game === "lilyfall" ? (
            <LilyfallStage {...shared} />
          ) : game.game === "doom" ? (
            <DoomStage {...shared} />
          ) : (
            <TaikoStage {...shared} game={game.game} />
          )}
        </Suspense>,
        element,
      )}
    </>
  );
}

export function GameHost() {
  const games = useTaikoStore((state) => state.games);
  return Object.entries(games).map(([id, game]) => <HostedGame key={id} id={id} game={game} />);
}
