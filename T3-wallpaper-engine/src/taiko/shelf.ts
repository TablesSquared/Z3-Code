/** Recent and favourite songs of each game: one file beside the scores, with a copy in this browser. */
import * as Predicate from "effect/Predicate";
import { create } from "zustand";

import { openScratch, readText, writeText, type FolderTarget } from "../wallpaper/folderWallpapers";
import { keptSet, wordsOf, type SongList, type SongSet } from "./songs";
import type { SongOrder } from "./filter";
import type { SongGame } from "./store";

const FILE = "drum-game/saves/songs.json";
const STORAGE_KEY = "t3code:surprise-me:songs:v1";
export const MOST_RECENT = 50;

export const TABS = ["all", "recent", "favourites"] as const;
export type SongTab = (typeof TABS)[number];

interface Entry {
  readonly set: SongSet;
  /** Times in milliseconds, 0 for never. */
  readonly played: number;
  readonly favourite: boolean;
  /** Kept after a favourite is dropped, so an older copy does not bring it back. */
  readonly marked: number;
}
type Shelf = Readonly<Record<string, Entry>>;
export type Shelves = Readonly<Record<SongGame, Shelf>>;

const EMPTY: Shelves = { taiko: {}, chunithm: {} };
export const useShelves = create<Shelves>(() => EMPTY);

const time = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

/** `null` when it is not a shelf file. Odd entries are left out. */
export function readShelves(contents: string): Shelves | null {
  let json: unknown;
  try {
    json = JSON.parse(contents);
  } catch {
    return null;
  }
  if (!Predicate.isObject(json)) return null;
  const read = (shelf: unknown): Shelf => {
    const entries: Record<string, Entry> = {};
    for (const value of Predicate.isObject(shelf) ? Object.values(shelf) : []) {
      if (!Predicate.isObject(value)) continue;
      const from = value as Record<string, unknown>;
      const set = keptSet(from.set);
      if (set === null) continue;
      entries[set.id] = {
        set,
        played: time(from.played),
        favourite: from.favourite === true,
        marked: time(from.marked),
      };
    }
    return entries;
  };
  const from = json as Record<string, unknown>;
  return { taiko: read(from.taiko), chunithm: read(from.chunithm) };
}

/** Every favourite stays; of the others only the latest. */
function trim(shelf: Shelf): Shelf {
  const others = Object.values(shelf)
    .filter(({ favourite }) => !favourite)
    .sort((a, b) => Math.max(b.played, b.marked) - Math.max(a.played, a.marked));
  if (others.length <= MOST_RECENT * 2) return shelf;
  const old = new Set(others.slice(MOST_RECENT * 2).map(({ set }) => String(set.id)));
  return Object.fromEntries(Object.entries(shelf).filter(([id]) => !old.has(id)));
}

export function mergeShelves(a: Shelves, b: Shelves): Shelves {
  const merge = (one: Shelf, other: Shelf): Shelf => {
    const merged: Record<string, Entry> = { ...one };
    for (const [id, entry] of Object.entries(other)) {
      const known = merged[id];
      if (known === undefined) merged[id] = entry;
      else {
        const { favourite, marked } = entry.marked > known.marked ? entry : known;
        const { set, played } = entry.played > known.played ? entry : known;
        merged[id] = { set, played, favourite, marked };
      }
    }
    return trim(merged);
  };
  return { taiko: merge(a.taiko, b.taiko), chunithm: merge(a.chunithm, b.chunithm) };
}

const entryOf = (shelf: Shelf, set: SongSet): Entry => ({
  ...(shelf[set.id] ?? { played: 0, favourite: false, marked: 0 }),
  set,
});

export const withPlayed = (shelf: Shelf, set: SongSet, now: number): Shelf =>
  trim({ ...shelf, [set.id]: { ...entryOf(shelf, set), played: now } });

export function withFavourite(shelf: Shelf, set: SongSet, now: number): Shelf {
  const entry = entryOf(shelf, set);
  return trim({ ...shelf, [set.id]: { ...entry, favourite: !entry.favourite, marked: now } });
}

/** One tab as a song list: the latest first, narrowed to the typed words. */
export function shelfList(
  shelf: Shelf,
  tab: Exclude<SongTab, "all">,
  game: SongGame,
  query: string,
  order: SongOrder,
): SongList {
  const words = wordsOf(query);
  const parts = words.toLowerCase().split(/\s+/);
  const latest = tab === "recent" ? "played" : "marked";
  const sets = Object.values(shelf)
    .filter((entry) => (tab === "recent" ? entry.played > 0 : entry.favourite))
    .sort((a, b) => b[latest] - a[latest])
    .slice(0, tab === "recent" ? MOST_RECENT : undefined)
    .map(({ set }) => set)
    .filter((set) => {
      const name = `${set.title} ${set.artist} ${set.mapper}`.toLowerCase();
      return parts.every((part) => name.includes(part));
    });
  return { game, words, order, sets, ranked: null, unranked: null };
}

const contentsOf = (shelves: Shelves) => `${JSON.stringify(shelves, null, 2)}\n`;

function keep(shelves: Shelves): void {
  useShelves.setState(shelves);
  try {
    window.localStorage.setItem(STORAGE_KEY, contentsOf(shelves));
  } catch {
    // The file still has them.
  }
}

let queue: Promise<void> = Promise.resolve();

function sync(target: FolderTarget | null): void {
  if (target === null) return;
  queue = queue
    .then(async () => {
      const contents = await readText(target, FILE);
      const inFile = contents === null ? EMPTY : readShelves(contents);
      if (inFile === null) await writeText(target, `${FILE}.broken`, contents!);
      const merged = mergeShelves(useShelves.getState(), inFile ?? EMPTY);
      keep(merged);
      const next = contentsOf(merged);
      if (next === contents || next === contentsOf(EMPTY)) return;
      await openScratch(target);
      await writeText(target, FILE, next);
    })
    .catch(() => {
      // Without the folder the copy in this browser goes on.
    });
}

/** Shows what this browser knows at once, then brings in the file. */
export function loadShelves(target: FolderTarget | null): void {
  try {
    const copy = readShelves(window.localStorage.getItem(STORAGE_KEY) ?? "");
    if (copy !== null) keep(mergeShelves(useShelves.getState(), copy));
  } catch {
    // Storage is off; the file still has them.
  }
  sync(target);
}

export function rememberPlayed(target: FolderTarget | null, game: SongGame, set: SongSet): void {
  const shelves = useShelves.getState();
  keep({ ...shelves, [game]: withPlayed(shelves[game], set, Date.now()) });
  sync(target);
}

export function toggleFavourite(target: FolderTarget | null, game: SongGame, set: SongSet): void {
  const shelves = useShelves.getState();
  keep({ ...shelves, [game]: withFavourite(shelves[game], set, Date.now()) });
  sync(target);
}
