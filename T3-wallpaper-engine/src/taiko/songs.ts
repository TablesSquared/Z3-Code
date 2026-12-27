/**
 * Song search and download from osu.direct, or from catboy.best while that one does not answer. All
 * of it is untrusted: shapes checked, sizes capped.
 */
import * as Schema from "effect/Schema";
import type JSZip from "jszip";

import { matchChart } from "./chart";
import type { SongOrder } from "./filter";
import type { SongGame } from "./store";

const API = "https://osu.direct/api";
const SPARE = "https://catboy.best";
const MAX_DOWNLOAD = 60 * 1024 * 1024;
const MAX_CHART_BYTES = 4_000_000;
const MAX_FILES = 400;
const MAX_STRING = 120;
const CACHE_SIZE = 40;
const FIRST_PAGE = 50;
/** The most either site gives at once. */
const PAGE = 100;
/** Ranked and approved; then loved, qualified, pending, work in progress and graveyard. */
const RANKED = "1,2";
const UNRANKED = "4,3,0,-1,-2";
const SORTS = {
  popular: "play_count:desc",
  easiest: "beatmaps.difficulty_rating:asc",
  hardest: "beatmaps.difficulty_rating:desc",
} as const satisfies Record<SongOrder, string>;

/** The osu! charts each game is played with. */
const MODES = {
  taiko: { number: "1", name: "taiko" },
  chunithm: { number: "3", name: "mania" },
} as const satisfies Record<SongGame, unknown>;
/** More lanes than there are fingers. */
const MOST_LANES = 10;

export class SongError extends Schema.TaggedError<SongError>()("SongError", {
  problem: Schema.Literals(["offline", "busy", "broken", "large", "server", "missing"]),
}) {}

export type SongProblem = SongError["problem"];
export const isSongError = Schema.is(SongError);

export interface Difficulty {
  readonly id: number;
  readonly version: string;
  readonly stars: number;
  readonly seconds: number;
}

export interface SongSet {
  readonly id: number;
  readonly title: string;
  readonly artist: string;
  readonly mapper: string;
  readonly bpm: number;
  readonly preview: string | null;
  /** The picture behind the song in osu!. */
  readonly cover: string | null;
  readonly ranked: boolean;
  /** Easiest first. */
  readonly difficulties: ReadonlyArray<Difficulty>;
}

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
const text = (value: unknown) => (typeof value === "string" ? value.slice(0, MAX_STRING) : "");
const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;

function previewUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  if (value.startsWith("//")) return `https:${value}`;
  return value.startsWith("https://") ? value : null;
}

type Site = "main" | "spare";
const BACKGROUNDS = {
  main: `${API}/media/background`,
  spare: `${SPARE}/preview/background`,
} as const satisfies Record<Site, string>;

export function readSets(json: unknown, game: SongGame, site: Site = "main"): SongSet[] {
  if (!Array.isArray(json)) throw new SongError({ problem: "server" });
  const sets: SongSet[] = [];
  for (const entry of json.slice(0, PAGE)) {
    const set = record(entry);
    if (!set || set.nsfw === true || record(set.availability)?.download_disabled === true) continue;
    const id = number(set.id);
    if (!Number.isSafeInteger(id) || id === 0 || !Array.isArray(set.beatmaps)) continue;
    const difficulties = set.beatmaps
      .slice(0, 60)
      .map(record)
      .filter((map) => map?.mode === MODES[game].name && number(map.total_length) <= 15 * 60)
      .filter((map) => game === "taiko" || Math.round(number(map!.cs)) <= MOST_LANES)
      .map((map) => ({
        id: number(map!.id),
        // the site adds the key count, which the chart itself does not have
        version: text(map!.version).replace(/^\[\d+K\] /, ""),
        stars: number(map!.difficulty_rating),
        seconds: number(map!.total_length),
      }))
      .sort((a, b) => a.stars - b.stars);
    if (difficulties.length === 0) continue;
    sets.push({
      id,
      title: text(set.title),
      artist: text(set.artist),
      mapper: text(set.creator),
      bpm: number(set.bpm),
      preview: previewUrl(set.preview_url),
      cover: difficulties[0]!.id > 0 ? `${BACKGROUNDS[site]}/${difficulties[0]!.id}` : null,
      ranked: set.status === "ranked" || set.status === "approved",
      difficulties,
    });
  }
  return sets;
}

/** A song from the save folder, which may have been edited by hand. */
export function keptSet(value: unknown): SongSet | null {
  const set = record(value);
  const id = number(set?.id);
  if (!set || !Number.isSafeInteger(id) || id === 0 || !Array.isArray(set.difficulties))
    return null;
  const difficulties = set.difficulties
    .slice(0, 60)
    .map(record)
    .filter((each) => each !== null)
    .map((each) => ({
      id: number(each.id),
      version: text(each.version),
      stars: number(each.stars),
      seconds: number(each.seconds),
    }));
  if (difficulties.length === 0) return null;
  const { cover } = set;
  const known = Object.values(BACKGROUNDS).some(
    (site) => typeof cover === "string" && cover.startsWith(`${site}/`),
  );
  return {
    id,
    title: text(set.title),
    artist: text(set.artist),
    mapper: text(set.mapper),
    bpm: number(set.bpm),
    preview: previewUrl(set.preview),
    cover: known ? (cover as string) : null,
    ranked: set.ranked === true,
    difficulties,
  };
}

/** A site that has not begun to answer by then counts as down. */
const PATIENCE_MS = 12_000;

async function request(url: string, signal: AbortSignal): Promise<Response> {
  let response: Response;
  const silent = new AbortController();
  const timer = setTimeout(() => silent.abort(), PATIENCE_MS);
  try {
    response = await fetch(url, {
      signal: AbortSignal.any([signal, silent.signal]),
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new SongError({ problem: "offline" });
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 429) throw new SongError({ problem: "busy" });
  if (!response.ok) throw new SongError({ problem: "server" });
  return response;
}

const RETRIES_MS = [700, 2_000];
/** Longer than this and the site looked for the file itself, in vain. */
const LOOKED_MS = 5_000;

const rest = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });

/** Asks again after a short failure of the site, which it has now and then. */
async function insist<T>(ask: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (const wait of RETRIES_MS) {
    const asked = performance.now();
    try {
      return await ask();
    } catch (error) {
      const passing = isSongError(error) && error.problem === "server";
      if (!passing || signal.aborted || performance.now() - asked > LOOKED_MS) throw error;
      await rest(wait, signal);
    }
  }
  return ask();
}

/** The second site is asked as well when the first is silent for this long. */
const HEDGE_MS = 2_000;
const AVOID_MS = 10 * 60_000;
/** Until then the first site is left alone, because it did not answer. */
let avoidUntil = 0;

/**
 * Asks osu.direct, and catboy.best too once that one fails or stays silent. The first answer counts;
 * when both fail, the second site's reason does.
 */
export async function eitherSite<T>(
  ask: (site: Site, signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  if (performance.now() < avoidUntil) {
    return ask("spare", signal).catch((error: unknown) => {
      if (!signal.aborted) avoidUntil = 0;
      throw error;
    });
  }
  const over = new AbortController();
  const both = AbortSignal.any([signal, over.signal]);
  let silent = true;
  const main = ask("main", both).finally(() => {
    silent = false;
  });
  const failed = main.then(
    () => new Promise<void>(() => {}),
    () => undefined,
  );
  const spare = Promise.race([rest(HEDGE_MS, both), failed]).then(async () => {
    both.throwIfAborted();
    const answer = await ask("spare", both);
    if (silent) avoidUntil = performance.now() + AVOID_MS;
    return answer;
  });
  try {
    return await Promise.any([main, spare]);
  } catch {
    signal.throwIfAborted();
    return await spare;
  } finally {
    over.abort();
  }
}

/** The list in the chosen order. Unknown difficulties, and names that only half match, go last. */
export function arrange(list: SongList, order: SongOrder): ReadonlyArray<SongSet> {
  if (order === "popular") return list.sets;
  const parts = list.words.toLowerCase().split(/\s+/);
  const keyed = list.sets.map((set) => {
    const stars = (order === "easiest" ? set.difficulties[0]! : set.difficulties.at(-1)!).stars;
    const name = `${set.title} ${set.artist} ${set.mapper}`.toLowerCase();
    // without words, unranked charts stay behind the ranked ones
    const later = list.words === "" ? !set.ranked : !parts.every((part) => name.includes(part));
    const level = stars === 0 ? Infinity : order === "easiest" ? stars : -stars;
    return { set, later: Number(later), level };
  });
  return keyed.sort((a, b) => a.later - b.later || a.level - b.level).map(({ set }) => set);
}

/** Both lists as one: names holding every typed word first, then ranked before unranked. */
export function mergeSets(
  words: string,
  ranked: ReadonlyArray<SongSet>,
  all: ReadonlyArray<SongSet>,
): SongSet[] {
  const parts = words.toLowerCase().split(/\s+/);
  const place = (set: SongSet) => {
    const name = `${set.title} ${set.artist} ${set.mapper}`.toLowerCase();
    return (parts.every((part) => name.includes(part)) ? 0 : 2) + (set.ranked ? 0 : 1);
  };
  const byId = new Map([...ranked, ...all].map((set) => [set.id, set]));
  return [...byId.values()].sort((a, b) => place(a) - place(b));
}

/** The songs found so far. The offsets say where each list goes on, null at its end. */
export interface SongList {
  readonly game: SongGame;
  readonly words: string;
  /** The order the site was asked for; only matters without words. */
  readonly order: SongOrder;
  readonly sets: ReadonlyArray<SongSet>;
  readonly ranked: number | null;
  readonly unranked: number | null;
}

export const hasMore = (list: SongList): boolean => list.ranked !== null || list.unranked !== null;

const cache = new Map<string, SongList>();

const cacheKey = (game: SongGame, words: string, order: SongOrder) =>
  words === "" ? `${game}::${order}` : `${game}:${words}`;

function remember(list: SongList): SongList {
  const key = cacheKey(list.game, list.words, list.order);
  cache.delete(key);
  if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
  cache.set(key, list);
  return list;
}

/** The list with its next page at the end, so what is on screen stays in place. */
export async function moreSongs(list: SongList, signal: AbortSignal): Promise<SongList> {
  const { words } = list;
  const amount = list.sets.length === 0 ? FIRST_PAGE : PAGE;
  const page = async (status: string, offset: number | null) => {
    if (offset === null) return { sets: [], next: null };
    const mode = MODES[list.game].number;
    const main = new URLSearchParams({
      mode,
      amount: String(amount),
      offset: String(offset),
      query: words,
      status,
    });
    if (words === "") main.set("sort", SORTS[list.order]);
    // [cheesecake] knows no order: without words the newest come first
    const spare = new URLSearchParams({
      mode,
      limit: String(amount),
      offset: String(offset),
      q: words,
    });
    for (const each of status.split(",")) spare.append("status", each);
    const ask = async (site: Site, until: AbortSignal) => {
      const url = site === "main" ? `${API}/v2/search?${main}` : `${SPARE}/api/v2/search?${spare}`;
      const response = await request(url, until);
      const json: unknown = await response.json().catch(() => null);
      const sets = readSets(json, list.game, site).filter(({ id }) => !missing.has(id));
      return { sets, next: (json as unknown[]).length < amount ? null : offset + amount };
    };
    return eitherSite((site, until) => insist(() => ask(site, until), until), signal);
  };
  // [cheesecake] without words the unranked charts wait until the ranked ones run out
  const wait = words === "" && list.ranked !== null;
  const [ranked, unranked] = await Promise.all([
    page(RANKED, list.ranked),
    wait ? { sets: [], next: list.unranked } : page(UNRANKED, list.unranked),
  ]);
  const known = new Set(list.sets.map((set) => set.id));
  const added = mergeSets(words, ranked.sets, unranked.sets).filter((set) => !known.has(set.id));
  return remember({
    game: list.game,
    words,
    order: list.order,
    sets: [...list.sets, ...added],
    ranked: ranked.next,
    unranked: unranked.next,
  });
}

/** What a list is searched and kept under. */
export const wordsOf = (query: string) => query.trim().slice(0, 100);

export async function searchSongs(
  game: SongGame,
  query: string,
  order: SongOrder,
  signal: AbortSignal,
): Promise<SongList> {
  const words = wordsOf(query);
  const known = cache.get(cacheKey(game, words, order));
  if (known) return { ...known, sets: known.sets.filter(({ id }) => !missing.has(id)) };
  return moreSongs({ game, words, order, sets: [], ranked: 0, unranked: 0 }, signal);
}

export const clearSongCache = () => cache.clear();

/** Sets the sites list without having their file; mostly pending ones. */
const missing = new Set<number>();
export const isMissing = (id: number) => missing.has(id);

/** The .osz (a zip). `progress` hears 0 to 1, or null while the size is unknown. */
export async function downloadSet(
  id: number,
  signal: AbortSignal,
  progress: (done: number | null) => void,
): Promise<Uint8Array> {
  const ask = (site: string) => insist(() => request(`${site}/d/${id}`, signal), signal);
  // [cheesecake] one after the other: a song file is too large to fetch twice
  const response = await (performance.now() < avoidUntil ? ask(SPARE) : ask(API))
    .catch((error: unknown) => {
      if (signal.aborted || !isSongError(error)) throw error;
      const wasSpare = performance.now() < avoidUntil;
      if (!wasSpare && error.problem === "offline") avoidUntil = performance.now() + AVOID_MS;
      return ask(wasSpare ? API : SPARE);
    })
    .catch((error: unknown) => {
      if (!isSongError(error) || error.problem !== "server") throw error;
      missing.add(id);
      throw new SongError({ problem: "missing" });
    });
  missing.delete(id);
  const total = Number(response.headers.get("content-length")) || 0;
  if (total > MAX_DOWNLOAD) throw new SongError({ problem: "large" });
  const reader = response.body?.getReader();
  if (!reader) throw new SongError({ problem: "server" });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_DOWNLOAD) {
        void reader.cancel();
        throw new SongError({ problem: "large" });
      }
      chunks.push(value);
      progress(total > 0 ? Math.min(1, size / total) : null);
    }
  } catch (error) {
    if (signal.aborted || isSongError(error)) throw error;
    throw new SongError({ problem: "offline" });
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

interface ZipStream {
  on(event: "data", handler: (chunk: Uint8Array) => void): ZipStream;
  on(event: "error" | "end", handler: () => void): ZipStream;
  pause(): ZipStream;
  resume(): ZipStream;
}
type InternalStream = (type: "uint8array") => ZipStream;

/** Unpacks one file, giving up as soon as it grows past `limit`, so a zip bomb stays small. */
function unpack(entry: JSZip.JSZipObject, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    // [cheesecake] public in JSZip, left out of its types
    const { internalStream } = entry as unknown as { internalStream: InternalStream };
    const stream = internalStream.call(entry, "uint8array");
    stream
      .on("data", (chunk) => {
        size += chunk.byteLength;
        if (size <= limit) chunks.push(chunk);
        else {
          stream.pause();
          reject(new SongError({ problem: "large" }));
        }
      })
      .on("error", () => reject(new SongError({ problem: "broken" })))
      .on("end", () => {
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
        resolve(bytes);
      })
      .resume();
  });
}

export interface LoadedSong<C> {
  readonly chart: C;
  /** A fresh copy each call: decoding takes the buffer away. */
  readonly audio: ArrayBuffer;
}

async function filesOf(bytes: Uint8Array): Promise<JSZip.JSZipObject[]> {
  const { default: Zip } = await import("jszip");
  const zip = await Zip.loadAsync(bytes).catch(() => {
    throw new SongError({ problem: "broken" });
  });
  return Object.values(zip.files)
    .filter((file) => !file.dir)
    .slice(0, MAX_FILES);
}

export interface Film {
  readonly video: Blob;
  /** The song beside a silent video. */
  readonly audio: Blob;
}

/** The video of a set, for the sets that carry one the app can play. */
export async function openFilmSet(bytes: Uint8Array): Promise<Film> {
  const files = await filesOf(bytes);
  const video = files.find((file) => /\.mp4$/i.test(file.name));
  const audio = files.find((file) => /\.(mp3|ogg)$/i.test(file.name));
  if (!video || !audio) throw new SongError({ problem: "broken" });
  return {
    video: new Blob([await unpack(video, MAX_DOWNLOAD)], { type: "video/mp4" }),
    audio: new Blob([await unpack(audio, MAX_DOWNLOAD)]),
  };
}

/** `parse` reads one .osu file and throws on a chart of another game. */
export async function openSet<C extends { id: number; version: string; audioFile: string }>(
  bytes: Uint8Array,
  wanted: Difficulty,
  parse: (source: string) => C,
): Promise<LoadedSong<C>> {
  const files = await filesOf(bytes);
  const charts: C[] = [];
  const decoder = new TextDecoder();
  for (const file of files.filter((each) => /\.osu$/i.test(each.name)).slice(0, 30)) {
    try {
      charts.push(parse(decoder.decode(await unpack(file, MAX_CHART_BYTES))));
    } catch {
      // Other modes and broken files are skipped; the chosen one must be among the rest.
    }
  }
  const chart = matchChart(charts, wanted);
  if (!chart) throw new SongError({ problem: "broken" });
  const name = chart.audioFile.toLowerCase();
  const audio = files.find((file) => file.name.toLowerCase() === name);
  if (!audio) throw new SongError({ problem: "broken" });
  return { chart, audio: (await unpack(audio, MAX_DOWNLOAD)).buffer };
}
