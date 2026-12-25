/** Which songs the list shows, and in what order. Kept while the window is open. */
import { create } from "zustand";

import type { Save, Saves } from "./saves";
import type { Difficulty, SongSet } from "./songs";

export type Level = "easy" | "normal" | "hard" | "oni";
export const LEVELS = ["easy", "normal", "hard", "oni"] as const satisfies readonly Level[];
export const levelOf = (stars: number): Level =>
  stars < 2 ? "easy" : stars < 2.8 ? "normal" : stars < 4 ? "hard" : "oni";

export const MOST_STARS = 10;
/** The stars a difficulty is shown with. */
export const starsOf = (stars: number) => Math.max(1, Math.min(MOST_STARS, Math.round(stars)));

export const ORDERS = ["popular", "easiest", "hardest"] as const;
export type SongOrder = (typeof ORDERS)[number];
export const RESULTS = ["any", "unplayed", "uncleared", "cleared", "full"] as const;
export type ResultFilter = (typeof RESULTS)[number];
export const LENGTHS = ["any", "short", "medium", "long"] as const;
export type LengthFilter = (typeof LENGTHS)[number];

/** Empty lists let everything through. */
export interface SongFilter {
  readonly order: SongOrder;
  readonly levels: readonly Level[];
  readonly stars: readonly number[];
  readonly result: ResultFilter;
  readonly length: LengthFilter;
  readonly ranked: boolean;
}

export const NO_FILTER: SongFilter = {
  order: "popular",
  levels: [],
  stars: [],
  result: "any",
  length: "any",
  ranked: false,
};

export const useSongFilter = create<SongFilter>(() => NO_FILTER);

/** How many of the filters hold songs back. The order hides nothing. */
export const activeFilters = ({ levels, stars, result, length, ranked }: SongFilter): number =>
  [levels.length > 0, stars.length > 0, result !== "any", length !== "any", ranked].filter(Boolean)
    .length;

const fitsResult = (save: Save | undefined, result: ResultFilter): boolean =>
  ({
    any: true,
    unplayed: save === undefined,
    uncleared: save?.cleared !== true,
    cleared: save?.cleared === true,
    full: save?.fullCombo === true,
  })[result];

/** Every filter looks at one difficulty, so a song shows when one of its difficulties fits them all. */
function fits(difficulty: Difficulty, filter: SongFilter, saves: Saves): boolean {
  const { id, stars, seconds } = difficulty;
  const length = seconds < 90 ? "short" : seconds <= 180 ? "medium" : "long";
  return (
    (filter.levels.length === 0 || filter.levels.includes(levelOf(stars))) &&
    (filter.stars.length === 0 || filter.stars.includes(starsOf(stars))) &&
    (filter.length === "any" || filter.length === length) &&
    fitsResult(saves[id], filter.result)
  );
}

/** The first difficulty that fits, -1 for none. */
export const fittingLevel = (set: SongSet, filter: SongFilter, saves: Saves): number =>
  filter.ranked && !set.ranked
    ? -1
    : set.difficulties.findIndex((difficulty) => fits(difficulty, filter, saves));
