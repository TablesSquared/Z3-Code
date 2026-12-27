/** Scores and cleared tracks: one readable file in the drum game folder, with a copy in this browser. */
import * as Predicate from "effect/Predicate";
import { create } from "zustand";

import {
  openFolder,
  openScratch,
  readText,
  writeText,
  type FolderTarget,
} from "../wallpaper/folderWallpapers";
import { rankOf, type Rank, type Summary } from "./judge";
import type { Difficulty, SongSet } from "./songs";

const FOLDER = "drum-game/saves";
const FILE = `${FOLDER}/progress.json`;
const STORAGE_KEY = "t3code:surprise-me:saves:v1";
/** Where scores were kept before there was a save file. */
const OLD_KEY = "t3code:surprise-me:play:v1";

const GUIDE = `# Drum game saves

\`progress.json\` holds your best result for every track and level you finished, by the level's
osu! number. The game reads it when it opens and writes it after each song. Copy it to another
computer to take your progress along: results are merged and the better one is kept.

\`songs.json\` holds the songs you played last and your favourites, for each game.
`;

export interface Save {
  readonly title: string;
  readonly artist: string;
  readonly level: string;
  readonly stars: number;
  readonly score: number;
  readonly rank: Rank;
  readonly cleared: boolean;
  readonly fullCombo: boolean;
  readonly combo: number;
  readonly plays: number;
  /** Day of the last play, YYYY-MM-DD. */
  readonly played: string;
}
export type Saves = Readonly<Record<string, Save>>;

export const useSaves = create<{ readonly saves: Saves }>(() => ({ saves: {} }));

const text = (value: unknown) => (typeof value === "string" ? value.slice(0, 200) : "");
const count = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

/** The tracks in a save file; `null` when it is not one. Odd entries are left out. */
export function readSaves(contents: string): Saves | null {
  let json: unknown;
  try {
    json = JSON.parse(contents);
  } catch {
    return null;
  }
  if (!Predicate.isObject(json) || !("tracks" in json) || !Predicate.isObject(json.tracks)) {
    return null;
  }
  const saves: Record<string, Save> = {};
  for (const [id, entry] of Object.entries(json.tracks)) {
    if (!/^\d+$/.test(id) || !Predicate.isObject(entry)) continue;
    const from = entry as Record<string, unknown>;
    const score = count(from.score);
    saves[id] = {
      title: text(from.title),
      artist: text(from.artist),
      level: text(from.level),
      stars: count(from.stars),
      score,
      rank: rankOf(score),
      cleared: from.cleared === true,
      fullCombo: from.fullCombo === true,
      combo: count(from.combo),
      plays: count(from.plays),
      played: text(from.played),
    };
  }
  return saves;
}

/** The better of two results; names and day come from the later one. */
function better(a: Save, b: Save): Save {
  const last = b.played >= a.played ? b : a;
  const score = Math.max(a.score, b.score);
  return {
    ...last,
    score,
    rank: rankOf(score),
    cleared: a.cleared || b.cleared,
    fullCombo: a.fullCombo || b.fullCombo,
    combo: Math.max(a.combo, b.combo),
    plays: Math.max(a.plays, b.plays),
  };
}

export function mergeSaves(a: Saves, b: Saves): Saves {
  const merged: Record<string, Save> = { ...a };
  for (const [id, save] of Object.entries(b)) {
    merged[id] = merged[id] ? better(merged[id], save) : save;
  }
  return merged;
}

export function withPlay(
  saves: Saves,
  set: Pick<SongSet, "title" | "artist">,
  { id, version, stars }: Difficulty,
  { score, rank, cleared, fullCombo, maxCombo }: Summary,
  played: string,
): Saves {
  const before = saves[id];
  const now: Save = {
    title: set.title,
    artist: set.artist,
    level: version,
    stars,
    score,
    rank,
    cleared,
    fullCombo,
    combo: maxCombo,
    plays: (before?.plays ?? 0) + 1,
    played,
  };
  return { ...saves, [id]: before ? better(before, now) : now };
}

const contentsOf = (saves: Saves) => `${JSON.stringify({ version: 1, tracks: saves }, null, 2)}\n`;

function readCopy(): Saves {
  try {
    const kept = window.localStorage.getItem(STORAGE_KEY);
    if (kept !== null) return readSaves(kept) ?? {};
    const old: unknown = JSON.parse(window.localStorage.getItem(OLD_KEY) ?? "{}");
    if (!Predicate.isObject(old) || !("best" in old) || !Predicate.isObject(old.best)) return {};
    const tracks = Object.fromEntries(
      Object.entries(old.best).map(([id, score]) => [id, { score, plays: 1 }]),
    );
    return readSaves(JSON.stringify({ tracks })) ?? {};
  } catch {
    return {};
  }
}

function keep(saves: Saves): void {
  useSaves.setState({ saves });
  try {
    window.localStorage.setItem(STORAGE_KEY, contentsOf(saves));
  } catch {
    // The file still has them.
  }
}

/** One file access at a time, so a late read never undoes a write. */
let queue: Promise<void> = Promise.resolve();

function sync(target: FolderTarget): Promise<void> {
  queue = queue
    .then(async () => {
      const contents = await readText(target, FILE);
      const inFile = contents === null ? {} : readSaves(contents);
      // [cheesecake] a file broken by hand is set aside, never lost
      if (inFile === null) await writeText(target, `${FOLDER}/progress.broken.json`, contents!);
      const merged = mergeSaves(inFile ?? {}, useSaves.getState().saves);
      keep(merged);
      const next = contentsOf(merged);
      if (next === contents || Object.keys(merged).length === 0) return;
      await openScratch(target);
      await writeText(target, FILE, next);
    })
    .catch(() => {
      // Without the folder the copy in this browser goes on.
    });
  return queue;
}

/** Shows what this browser knows at once, then brings in the file. */
export function loadSaves(target: FolderTarget | null): void {
  if (Object.keys(useSaves.getState().saves).length === 0) keep(readCopy());
  if (target !== null) void sync(target);
}

export function savePlay(
  target: FolderTarget | null,
  set: SongSet,
  difficulty: Difficulty,
  summary: Summary,
): void {
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  keep(withPlay(useSaves.getState().saves, set, difficulty, summary, day));
  if (target !== null) void sync(target);
}

export async function openSaves(target: FolderTarget): Promise<void> {
  await sync(target);
  await openFolder(target, FOLDER, { "README.md": GUIDE });
}
