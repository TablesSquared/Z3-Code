/** Turns one small gray picture into rows of characters. Pure, so it is tested without a film. */
import type { FilmStyle } from "./store";

const RAMP = " .:-=+*#%@";
/** Ordered dither: a fade dissolves the text letter by letter instead of all at once. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) * 16);
/** This share of the cells flipping at once is a new scene. */
const SCENE_CUT = 0.35;

export interface Grid {
  readonly columns: number;
  readonly rows: number;
}

/** RGBA to one brightness per cell; the film is gray, so red alone will do. */
export function brightness(rgba: Uint8ClampedArray, invert: boolean, into: Uint8Array): number {
  let flipped = 0;
  for (let i = 0; i < into.length; i++) {
    const value = invert ? 255 - rgba[i * 4]! : rgba[i * 4]!;
    if (value > 127 !== into[i]! > 127) flipped += 1;
    into[i] = value;
  }
  return flipped / into.length;
}

export const isSceneCut = (flipped: number): boolean => flipped > SCENE_CUT;

export function rowText(
  row: number,
  cells: Uint8Array,
  { columns }: Grid,
  style: FilmStyle,
  words: string,
  from: number,
): string {
  let line = "";
  for (let column = 0; column < columns; column++) {
    const place = row * columns + column;
    const value = cells[place]!;
    if (style === "pixels") line += RAMP[Math.round((value / 255) * (RAMP.length - 1))];
    else if (value > BAYER[(row % 4) * 4 + (column % 4)]!)
      line += words[(from + place) % words.length];
    else line += " ";
  }
  return line;
}

/** One past conversation. */
export interface Session {
  readonly title: string;
  readonly at: number;
  readonly words: string;
}

/**
 * Seconds where the film turns over: the first voice, the picture flipping between black and
 * white, and the change into each verse and chorus. Another conversation starts at each.
 */
export const CHAPTERS = [0, 27.4, 42.2, 56.3, 74.9, 94, 110.5, 120.6, 146.7, 161.5, 180.3, 211.8];

export const chapterAt = (seconds: number): number =>
  Math.max(
    0,
    CHAPTERS.findLastIndex((start) => start <= seconds),
  );

/** At most `most` of the list, evenly from its first to its last. */
export function spread<T>(list: readonly T[], most: number): readonly T[] {
  if (list.length <= most) return list;
  return Array.from(
    { length: most },
    (_, i) => list[Math.round((i * (list.length - 1)) / (most - 1))]!,
  );
}

/** The conversation of a chapter: the newest first, the oldest at the end. */
export const sessionAt = (chapter: number, sessions: number): number =>
  Math.floor((chapter * sessions) / CHAPTERS.length);

/** One running line of plain letters: every other sign would be wider than its cell. */
export const plainWords = (text: string): string =>
  text
    .normalize("NFKD")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7e\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
