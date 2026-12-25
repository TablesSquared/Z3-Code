/**
 * Evil mode: while the game is open, a new reply shows a few characters more with each note that is
 * hit. The model works as always and nothing is lost: the whole reply shows once the song is over.
 */
import { useEffect } from "react";
import { create } from "zustand";

import type { HitResult } from "./judge";

const REVEALS: Record<HitResult, number> = {
  good: 16,
  ok: 9,
  bad: 0,
  roll: 4,
  balloon: 4,
  pop: 16,
};
/** Hits are shown together this often, so drawing the reply does not slow the game down. */
const SHOW_MS = 120;

interface EvilState {
  /** When the holding began, or `null` while nothing is held back. */
  readonly since: number | null;
  /** How many characters of each held reply show. */
  readonly shown: Readonly<Record<string, number>>;
}

const useEvil = create<EvilState>(() => ({ since: null, shown: {} }));
const lengths = new Map<string, number>();
let earned = 0;
/** How many open games hold replies back. */
let holders = 0;
/** A game with a score keeps what was earned before the text was written. */
let banks = false;
let timer: ReturnType<typeof setTimeout> | undefined;

export function startEvil(bank = false): void {
  holders += 1;
  banks ||= bank;
  if (holders > 1) return;
  lengths.clear();
  earned = 0;
  useEvil.setState({ since: Date.now(), shown: {} });
}

export function endEvil(): void {
  holders = Math.max(0, holders - 1);
  if (holders > 0) return;
  banks = false;
  clearTimeout(timer);
  timer = undefined;
  lengths.clear();
  if (useEvil.getState().since !== null) useEvil.setState({ since: null, shown: {} });
}

function pay(): void {
  timer = undefined;
  const shown = { ...useEvil.getState().shown };
  // the oldest reply first
  for (const [id, length] of lengths) {
    const before = shown[id] ?? 0;
    const more = Math.min(earned, Math.max(0, length - before));
    earned -= more;
    shown[id] = before + more;
  }
  // hits do not pile up for text that is not written yet, points do
  if (!banks) earned = 0;
  useEvil.setState({ shown });
}

/** Shows this many characters more. */
export function evilEarn(characters: number): void {
  if (useEvil.getState().since === null || characters === 0) return;
  earned += characters;
  timer ??= setTimeout(pay, SHOW_MS);
}

export const evilHit = (result: HitResult): void => evilEarn(REVEALS[result]);

/** What shows of a reply. `held` while hits are still needed for the rest. */
export function useEvilText(
  id: string,
  text: string,
  streaming: boolean,
  createdAt: string,
): { readonly text: string; readonly held: boolean } {
  const since = useEvil((state) => state.since);
  const shown = useEvil((state) => state.shown[id]);
  const isNew = since !== null && Date.parse(createdAt) >= since;
  const holds = since !== null && (shown !== undefined || isNew || streaming);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the game how much there is to win; a reply already on screen when the holding began keeps what it showed
  useEffect(() => {
    if (!holds) return;
    lengths.set(id, text.length);
    if (earned > 0) timer ??= setTimeout(pay, SHOW_MS);
    if (shown === undefined) {
      useEvil.setState((state) => ({
        shown: { ...state.shown, [id]: isNew ? 0 : text.length },
      }));
    }
  }, [holds, id, isNew, shown, text.length]);
  if (!holds || (shown === undefined && !isNew)) return { text, held: false };
  const end = shown ?? 0;
  return end >= text.length ? { text, held: false } : { text: text.slice(0, end), held: true };
}
