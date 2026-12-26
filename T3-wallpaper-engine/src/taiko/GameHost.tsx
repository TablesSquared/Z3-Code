/**
 * Games live here, beside the chats, each in an element of its own. The chat a game was opened in
 * takes that element in; in any other chat the game stays as it is, paused, until you come back.
 */
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { lazy, Suspense, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";

import type { TakeOff } from "../../flight";
import { useMods } from "../../store";
import { gameKey, useTaikoStore, type ChatGame, type OpenGame } from "./store";

const TaikoStage = lazy(() => import("./TaikoStage"));
const DoomStage = lazy(() => import("../doom/DoomStage"));
const ModStage = lazy(() => import("../../ModStage"));

interface Slot {
  readonly element: HTMLElement;
  readonly onClosed: () => void;
  readonly takeOff: TakeOff | undefined;
}
const useSlots = create<Readonly<Record<string, Slot>>>(() => ({}));

function dropSlot(key: string): void {
  const { [key]: _gone, ...rest } = useSlots.getState();
  useSlots.setState(rest, true);
}

/** A frame that leaves the page starts over, so mods of other chats wait in here. */
const parked = document.createElement("div");
parked.hidden = true;

function move(element: Element, into: HTMLElement): void {
  if (!parked.isConnected) document.body.append(parked);
  if (element.isConnected && into.isConnected && "moveBefore" in into) {
    (into as { moveBefore: (node: Element, before: null) => void }).moveBefore(element, null);
  } else into.append(element);
}

/** The place in a chat where its game shows. */
export function GameSlot({
  threadRef,
  game,
  composerHeight,
  takeOff,
  onClosed,
}: {
  threadRef: ScopedThreadRef;
  game: ChatGame;
  composerHeight: number;
  /** For a mod that lies over the chat. */
  takeOff?: TakeOff;
  onClosed: () => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const key = gameKey(threadRef, game);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the host, outside this tree, which element shows the game
  useLayoutEffect(() => {
    const slot = { element: place.current!, onClosed, takeOff };
    useSlots.setState({ [key]: slot });
    return () => {
      // [cheesecake] now, while the chat is still on the page
      for (const mod of slot.element.querySelectorAll(":scope > [data-mod]")) move(mod, parked);
      if (useSlots.getState()[key] !== slot) return;
      dropSlot(key);
    };
  }, [key, onClosed, takeOff]);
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
    move(element, place);
    return () => {
      if (element.dataset.mod === undefined) element.remove();
    };
  }, [element, place]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a closed game's element is not React's to remove
  useLayoutEffect(() => () => element.remove(), [element]);
  return null;
}

function HostedGame({ id, game }: { id: string; game: OpenGame }) {
  const slot = useSlots((slots) => slots[id]);
  const [element] = useState(() => {
    const made = document.createElement("div");
    made.style.display = "contents";
    if (game.game.startsWith("mod:")) made.dataset.mod = "";
    return made;
  });
  const mod = useMods((state) => state.mods.find(({ id: own }) => `mod:${own}` === game.game));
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
          {game.game === "doom" ? (
            <DoomStage {...shared} />
          ) : game.game === "taiko" || game.game === "chunithm" ? (
            <TaikoStage {...shared} game={game.game} />
          ) : mod === undefined ? null : (
            <ModStage {...shared} mod={mod} takeOff={slot?.takeOff} />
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
