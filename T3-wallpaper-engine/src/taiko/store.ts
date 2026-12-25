import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";

// [cheesecake] the only part of the game in the main bundle
const STORAGE_KEY = "t3code:surprise-me:v1";
const STYLE_KEY = "t3code:surprise-me:style";
const WIDE_KEY = "t3code:surprise-me:wide";
const COVER_KEY = "t3code:surprise-me:cover";
const EVIL_KEY = "t3code:surprise-me:evil";

/** The drum game, the one where notes come down the lanes of a floor, Doom, or the popup of a mod. */
export type ChatGame = "taiko" | "chunithm" | "doom" | `mod:${string}`;
/** The games that play songs. */
export type SongGame = Exclude<ChatGame, "doom" | `mod:${string}`>;

/** Colored dots, or the same picture as fine square pixels. */
export type TaikoStyle = "ascii" | "blocks";

function readEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

function readStyle(): TaikoStyle {
  try {
    return window.localStorage.getItem(STYLE_KEY) === "blocks" ? "blocks" : "ascii";
  } catch {
    return "ascii";
  }
}

function readOn(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "on";
  } catch {
    return false;
  }
}

export interface OpenGame {
  readonly game: ChatGame;
  readonly threadRef: ScopedThreadRef;
}

/** Each holds a whole decoded song, so the one left alone the longest makes room for a new one. */
const MOST_GAMES = 3;

interface TaikoState {
  /** By chat, the newest last. */
  readonly games: Readonly<Record<string, OpenGame>>;
  /** A song is running, so everything else on screen rests. */
  readonly playing: boolean;
  readonly enabled: boolean;
  readonly style: TaikoStyle;
  /** The game fills the chat area instead of matching the message box. */
  readonly wide: boolean;
  /** While the game is open, new replies show only as notes are hit; see evil.ts. */
  readonly evil: boolean;
  /** The song's picture as it is, instead of made of characters. */
  readonly plainCover: boolean;
}

export const useTaikoStore = create<TaikoState>(() => ({
  games: {},
  playing: false,
  enabled: readEnabled(),
  style: readStyle(),
  wide: readOn(WIDE_KEY),
  evil: readOn(EVIL_KEY),
  plainCover: readOn(COVER_KEY),
}));

export function setTaikoStyle(style: TaikoStyle): void {
  useTaikoStore.setState({ style });
  try {
    window.localStorage.setItem(STYLE_KEY, style);
  } catch {
    // The choice still holds until the window closes.
  }
}

export function setTaikoWide(wide: boolean): void {
  useTaikoStore.setState({ wide });
  try {
    window.localStorage.setItem(WIDE_KEY, wide ? "on" : "off");
  } catch {
    // The choice still holds until the window closes.
  }
}

export function setTaikoEvil(evil: boolean): void {
  useTaikoStore.setState({ evil });
  try {
    window.localStorage.setItem(EVIL_KEY, evil ? "on" : "off");
  } catch {
    // The choice still holds until the window closes.
  }
}

export function setTaikoPlainCover(plainCover: boolean): void {
  useTaikoStore.setState({ plainCover });
  try {
    window.localStorage.setItem(COVER_KEY, plainCover ? "on" : "off");
  } catch {
    // The choice still holds until the window closes.
  }
}

export const setTaikoPlaying = (playing: boolean): void => useTaikoStore.setState({ playing });
export const gameKey = ({ environmentId, threadId }: ScopedThreadRef, game: ChatGame) =>
  `${environmentId}:${threadId} ${game}`;

/** The games open in one chat, the newest last. */
export const gamesIn = (
  games: TaikoState["games"],
  { environmentId, threadId }: ScopedThreadRef,
): readonly ChatGame[] =>
  Object.values(games).flatMap(({ game, threadRef }) =>
    threadRef.environmentId === environmentId && threadRef.threadId === threadId ? [game] : [],
  );

export function openTaiko(threadRef: ScopedThreadRef, game: ChatGame): void {
  const key = gameKey(threadRef, game);
  const others = Object.entries(useTaikoStore.getState().games).filter(([id]) => id !== key);
  const games = Object.fromEntries(others.slice(1 - MOST_GAMES));
  useTaikoStore.setState({ games: { ...games, [key]: { game, threadRef } } });
}

export function closeTaiko(threadRef: ScopedThreadRef, game: ChatGame): void {
  const { [gameKey(threadRef, game)]: _closed, ...games } = useTaikoStore.getState().games;
  useTaikoStore.setState({ games });
}

export function setTaikoEnabled(enabled: boolean): void {
  // mods have switches of their own
  const mods = Object.entries(useTaikoStore.getState().games).filter(([, { game }]) =>
    game.startsWith("mod:"),
  );
  useTaikoStore.setState(enabled ? { enabled } : { enabled, games: Object.fromEntries(mods) });
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // The choice still holds until the window closes.
  }
}
