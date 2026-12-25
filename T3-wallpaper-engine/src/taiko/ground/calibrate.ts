/**
 * Fits the touchpad to its player. They play a short chart without seeing where their fingers land;
 * where and when they were then says which part of the pad they use and how early or late they are.
 */
import type { GroundChart } from "./chart";
import { CELLS, FINGER, placeAt, type GroundNote } from "./spread";

/** How the pad is read for one player. */
export interface Fit {
  /** The parts of the pad's width that are the left and right edge of the floor. */
  readonly left: number;
  readonly right: number;
  /** Milliseconds they are usually late; below zero is early. */
  readonly late: number;
  /** Cells one finger covers: wider for a less steady hand. */
  readonly finger: number;
}

export const USUAL_FIT: Fit = { left: 0.04, right: 0.96, late: 0, finger: FINGER };
const WIDEST_FINGER = 3;
const MOST_LATE = 120;
const EDGES = { least: -0.3, most: 1.3, narrowest: 0.25 };

/** One moment with a finger down; `down` marks the moment it landed. */
export interface Sample {
  readonly time: number;
  /** Share of the pad's width. */
  readonly x: number;
  readonly down: boolean;
}

const BEAT = 700;
const WIDTH = 3;
const TAPS = [8, 2, 14, 5, 11, 2, 8, 14];
const TRAIL = [2, 8, 14, 8, 3, 13, 8];
const TRAIL_BEATS = 1.5;
/** A tap further from its note than this was not meant for it. */
const MEANT_MS = 280;
/** A finger follows the trail this much behind at most. */
const MOST_LAG = 360;
const LAG_STEP = 20;
/** Cells between the trail and the finger, on average. */
const MOST_ERROR = 3;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Taps over the whole floor, then one long trail to follow. */
export function practiceChart(title: string): GroundChart {
  const taps = TAPS.map((middle, index): GroundNote => {
    const time = index * BEAT;
    const steps = [{ time, left: middle - WIDTH / 2, width: WIDTH }];
    return { time, end: time, gold: false, steps, slides: false };
  });
  const start = (TAPS.length + 1) * BEAT;
  const steps = TRAIL.map((middle, index) => ({
    time: start + index * BEAT * TRAIL_BEATS,
    left: middle - WIDTH / 2,
    width: WIDTH,
  }));
  const end = steps.at(-1)!.time;
  const bars: number[] = [];
  for (let time = 0; time <= end; time += BEAT * 4) bars.push(time);
  return {
    id: 0,
    title,
    artist: "",
    mapper: "",
    version: "",
    audioFile: "",
    audioLeadIn: 0,
    notes: [...taps, { time: start, end, gold: false, steps, slides: true }],
    airs: [],
    bars,
  };
}

/** The beats to click along to. */
export function practiceBeats(chart: GroundChart): readonly number[] {
  const beats: number[] = [];
  for (let time = 0; time <= chart.notes.at(-1)!.end; time += BEAT) beats.push(time);
  return beats;
}

const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

type Pair = readonly [cell: number, x: number];

/** The straight line from floor to pad that lies closest to the pairs: the hand errs, not the chart. */
function lineOf(pairs: readonly Pair[]) {
  const middle = (at: 0 | 1) => pairs.reduce((sum, pair) => sum + pair[at], 0) / pairs.length;
  const cell = middle(0);
  const x = middle(1);
  let spread = 0;
  let along = 0;
  for (const pair of pairs) {
    spread += (pair[0] - cell) ** 2;
    along += (pair[0] - cell) * (pair[1] - x);
  }
  const slope = spread > 0 ? along / spread : 0;
  const start = x - cell * slope;
  return { slope, start, off: (pair: Pair) => Math.abs(start + pair[0] * slope - pair[1]) };
}

/** The same line without the pairs furthest from it, such as a finger put down by accident. */
function steadyLine(pairs: readonly Pair[]) {
  let line = lineOf(pairs);
  let kept = pairs;
  for (let turn = 0; turn < 4; turn += 1) {
    const { off } = line;
    kept = pairs.toSorted((a, b) => off(a) - off(b)).slice(0, Math.ceil(pairs.length * 0.8));
    line = lineOf(kept);
  }
  const offs = kept.map(line.off);
  return { ...line, error: offs.reduce((sum, off) => sum + off, 0) / offs.length };
}

/** `null` when too little was played to go by. */
export function fitTo(chart: GroundChart, samples: readonly Sample[]): Fit | null {
  const taps = chart.notes.filter((note) => note.end === note.time);
  const trail = chart.notes.find((note) => note.slides);
  const downs = samples.filter((sample) => sample.down);
  const hits = taps.flatMap((note) => {
    const near = downs
      .filter(({ time }) => Math.abs(time - note.time) <= MEANT_MS)
      .toSorted((a, b) => Math.abs(a.time - note.time) - Math.abs(b.time - note.time))[0];
    return near ? [{ late: near.time - note.time, x: near.x, cell: placeAt(note, 0, "left") }] : [];
  });
  if (trail === undefined || hits.length < taps.length / 2) return null;

  const follows = (lag: number) =>
    samples.flatMap(({ time, x }): Pair[] => {
      const at = time - lag;
      if (at < trail.time || at > trail.end) return [];
      return [[placeAt(trail, at, "left") + WIDTH / 2, x]];
    });
  let best: ReturnType<typeof steadyLine> | null = null;
  for (let lag = 0; lag <= MOST_LAG; lag += LAG_STEP) {
    const pairs = follows(lag);
    if (pairs.length < 40) continue;
    const line = steadyLine(pairs);
    if (best === null || line.error < best.error) best = line;
  }
  if (best === null) return null;
  const { off, slope, start: left } = best;
  const right = left + CELLS * slope;
  if (left < EDGES.least || right > EDGES.most || right - left < EDGES.narrowest) return null;
  // a hand that wanders off the trail this far did not follow it
  if (best.error / slope > MOST_ERROR) return null;

  // taps are aimed less well than a trail is followed, so they decide how forgiving a finger is
  const wobble = median(hits.map((hit) => off([hit.cell + WIDTH / 2, hit.x]) / slope));
  return {
    left,
    right,
    late: Math.round(clamp(median(hits.map((hit) => hit.late)), -MOST_LATE, MOST_LATE)),
    finger: clamp(FINGER + Math.max(0, wobble - 1), FINGER, WIDEST_FINGER),
  };
}

/** A saved fit, or the usual one when it is missing or makes no sense. */
export function readFit(text: string | null): Fit {
  try {
    const { left, right, late, finger } = JSON.parse(text ?? "null") as Record<string, unknown>;
    const all = [left, right, late, finger];
    if (!all.every((each): each is number => typeof each === "number" && Number.isFinite(each))) {
      return USUAL_FIT;
    }
    const fit = { left, right, late, finger } as Fit;
    const sound =
      fit.left >= EDGES.least &&
      fit.right <= EDGES.most &&
      fit.right - fit.left >= EDGES.narrowest &&
      Math.abs(fit.late) <= MOST_LATE &&
      fit.finger >= FINGER &&
      fit.finger <= WIDEST_FINGER;
    return sound ? fit : USUAL_FIT;
  } catch {
    return USUAL_FIT;
  }
}
