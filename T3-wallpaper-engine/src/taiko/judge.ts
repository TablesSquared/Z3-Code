/** Timing, score and soul gauge. No DOM, no clock: the caller says what time it is. */
import type { Chart, NoteKind } from "./chart";

export const CLEAR_GAUGE = 80;
const ROLL_POINTS = 100;
const BALLOON_POINTS = 300;
const POP_POINTS = 5_000;

export function hitWindows(od: number) {
  return {
    good: 50 - 3 * od,
    ok: od <= 5 ? 120 - 8 * od : 110 - 6 * od,
    bad: od <= 5 ? 135 - 8 * od : 120 - 5 * od,
  };
}

export type HitResult = "good" | "ok" | "bad" | "roll" | "balloon" | "pop";

export interface Play {
  readonly chart: Chart;
  readonly windows: ReturnType<typeof hitWindows>;
  readonly notes: number;
  /** First object not yet hit, missed or over. */
  index: number;
  /** Hits on the roll or balloon at `index`. */
  hits: number;
  combo: number;
  maxCombo: number;
  good: number;
  ok: number;
  bad: number;
  rolls: number;
  score: number;
  gauge: number;
}

export function createPlay(chart: Chart): Play {
  return {
    chart,
    windows: hitWindows(chart.od),
    notes: chart.objects.reduce((count, object) => count + Number(object.type === "note"), 0),
    index: 0,
    hits: 0,
    combo: 0,
    maxCombo: 0,
    good: 0,
    ok: 0,
    bad: 0,
    rolls: 0,
    score: 0,
    gauge: 0,
  };
}

/** Points for one good: all good comes to just over a million. */
export const goodPoints = (notes: number) => Math.ceil(100_000 / Math.max(1, notes)) * 10;

function judge(play: Play, result: "good" | "ok" | "bad"): void {
  // [cheesecake] three quarters all good fills the gauge
  const step = 100 / Math.max(1, play.notes * 0.75);
  const points = goodPoints(play.notes);
  play[result] += 1;
  if (result === "bad") {
    play.combo = 0;
    play.gauge = Math.max(0, play.gauge - step * 2);
    return;
  }
  play.combo += 1;
  play.maxCombo = Math.max(play.maxCombo, play.combo);
  play.score += result === "good" ? points : Math.floor(points / 20) * 10;
  play.gauge = Math.min(100, play.gauge + (result === "good" ? step : step / 2));
}

/** Passes everything whose time is up. `missed` hears the index of each note that got away. */
export function advance(play: Play, time: number, missed?: (index: number) => void): void {
  const { objects } = play.chart;
  while (play.index < objects.length) {
    const object = objects[play.index]!;
    if (object.type === "note") {
      if (time <= object.time + play.windows.ok) return;
      judge(play, "bad");
      missed?.(play.index);
    } else if (time <= object.end) return;
    play.index += 1;
    play.hits = 0;
  }
}

/** A key press at `time`. Null when it touched nothing. */
export function press(
  play: Play,
  kind: NoteKind,
  time: number,
  missed?: (index: number) => void,
): { readonly result: HitResult; readonly index: number } | null {
  advance(play, time, missed);
  const index = play.index;
  const object = play.chart.objects[index];
  if (!object) return null;
  const { good, ok, bad } = play.windows;
  if (object.type === "note") {
    const off = time - object.time;
    if (off < -bad) return null;
    const near = Math.abs(off);
    const result = near > ok || object.kind !== kind ? "bad" : near <= good ? "good" : "ok";
    judge(play, result);
    play.index += 1;
    return { result, index };
  }
  if (time < object.time - ok) return null;
  play.hits += 1;
  play.rolls += 1;
  if (object.type === "roll") {
    play.score += ROLL_POINTS * (object.big ? 2 : 1);
    return { result: "roll", index };
  }
  play.score += BALLOON_POINTS;
  if (play.hits < object.hits) return { result: "balloon", index };
  play.score += POP_POINTS;
  play.index += 1;
  play.hits = 0;
  return { result: "pop", index };
}

export type Rank = "S" | "A" | "B" | "C" | "D";

export const rankOf = (score: number): Rank =>
  score >= 950_000
    ? "S"
    : score >= 850_000
      ? "A"
      : score >= 700_000
        ? "B"
        : score >= 500_000
          ? "C"
          : "D";

export function summarize(play: Play) {
  return {
    good: play.good,
    ok: play.ok,
    bad: play.bad,
    rolls: play.rolls,
    maxCombo: play.maxCombo,
    score: play.score,
    cleared: play.gauge >= CLEAR_GAUGE,
    fullCombo: play.bad === 0 && play.good + play.ok === play.notes,
    rank: rankOf(play.score),
  };
}

export type Summary = ReturnType<typeof summarize>;
