import { expect, it } from "vite-plus/test";

import {
  fitTo,
  practiceChart,
  readFit,
  type Sample,
  strokesOf,
  type Trace,
  USUAL_FIT,
} from "./calibrate";
import { Flick } from "./flick";
import { CELLS, placeAt } from "./spread";
import { cellOf } from "./trackpad";

it("spreads the pad over the whole floor, its rim included", () => {
  expect(cellOf(0, USUAL_FIT)).toBe(0);
  expect(cellOf(0.04, USUAL_FIT)).toBe(0);
  expect(cellOf(0.5, USUAL_FIT)).toBeCloseTo(CELLS / 2);
  expect(cellOf(1, USUAL_FIT)).toBe(CELLS);
});

const chart = practiceChart("Practice");
const trail = chart.notes.at(-1)!;

/** Someone who uses only `left` to `right` of the pad, taps late and follows the trail behind it. */
function player(left: number, right: number, late: number, lag: number, wobble = 0): Sample[] {
  let turn = 0;
  const padOf = (cell: number) => {
    turn += 1;
    return left + ((cell + Math.sin(turn * 2.4) * wobble) / CELLS) * (right - left);
  };
  const samples: Sample[] = [];
  for (const note of chart.notes) {
    const middle = (time: number) => placeAt(note, time, "left") + placeAt(note, time, "width") / 2;
    samples.push({ time: note.time + late, x: padOf(middle(note.time)), down: true });
    if (!note.slides) continue;
    for (let time = note.time + late + 10; time < note.end; time += 10) {
      samples.push({ time, x: padOf(middle(time - lag)), down: false });
    }
  }
  return samples;
}

it("finds the part of the pad a player uses, and how late they are", () => {
  const fit = fitTo(chart, player(0.2, 0.7, 60, 140))!;
  expect(fit.left).toBeCloseTo(0.2, 1);
  expect(fit.right).toBeCloseTo(0.7, 1);
  expect(fit.late).toBe(60);
  expect(fit.finger).toBe(USUAL_FIT.finger);
});

it("does not trip over a finger put down by accident, and forgives an unsteady hand", () => {
  const stray = Array.from({ length: 60 }, (_, at) => ({
    time: trail.time + at * 10,
    x: 0.95,
    down: false,
  }));
  const fit = fitTo(chart, [...player(0.1, 0.8, -40, 100, 2.5), ...stray])!;
  expect(Math.abs(fit.left - 0.1)).toBeLessThan(0.06);
  expect(Math.abs(fit.right - 0.8)).toBeLessThan(0.06);
  expect(fit.late).toBe(-40);
  expect(fit.finger).toBeGreaterThan(USUAL_FIT.finger);
});

it("says so when there is too little to go by", () => {
  expect(fitTo(chart, [])).toBeNull();
  expect(fitTo(chart, player(0.5, 0.5, 0, 0))).toBeNull();
  expect(fitTo(chart, player(0.8, 0.2, 0, 0))).toBeNull();
  const tapsOnly = player(0.1, 0.9, 0, 0).filter(({ time }) => time < trail.time - 100);
  expect(fitTo(chart, tapsOnly)).toBeNull();
});

/** Flicks of these lengths (mm), 40 ms each, that set off this late, and the way back after each. */
function strokes(up: number, down: number, late: number): Trace[] {
  let y = 40;
  return chart.airs.flatMap((air) => {
    const way = air.down ? down : -up;
    const start = y;
    y += way;
    return Array.from({ length: 6 }, (_, step) => ({
      id: -1,
      time: air.time + late + step * 8,
      x: 50,
      y: start + (way * step) / 5,
    }));
  });
}

it("learns how far a player flicks each way, and how late", () => {
  const fit = strokesOf(chart, strokes(12, 7, 30));
  expect(fit.up).toBeCloseTo(6.6);
  expect(fit.down).toBeCloseTo(3.9);
  // heard three steps into the stroke
  expect(fit.flickLate).toBeGreaterThan(45);
  expect(fit.flickLate).toBeLessThan(65);
  expect(fitTo(chart, player(0.1, 0.9, 0, 0), strokes(12, 7, 30))).toMatchObject(fit);
});

it("leaves a stroke it did not see at the usual length", () => {
  expect(strokesOf(chart, [])).toEqual({});
  expect(strokesOf(chart, strokes(12, 1, 0)).down).toBeUndefined();
  expect(strokesOf(chart, strokes(12, 1, 0)).up).toBeCloseTo(6.6);
});

it("only takes a saved fit that makes sense", () => {
  const fit = { left: 0.2, right: 0.7, late: 30, finger: 2 };
  expect(readFit(JSON.stringify(fit))).toEqual(fit);
  const flicked = { ...fit, up: 6, down: 4, flickLate: 20 };
  expect(readFit(JSON.stringify(flicked))).toEqual(flicked);
  expect(readFit(JSON.stringify({ ...flicked, up: 90, down: "4" }))).toEqual({
    ...fit,
    flickLate: 20,
  });
  for (const text of [null, "", "{}", "null", JSON.stringify({ ...fit, right: 0.21 })]) {
    expect(readFit(text)).toEqual(USUAL_FIT);
  }
});

/** When a finger flicks, from its places every 8 ms; the pad says nothing while it rests. */
function flicks(path: readonly (readonly [x: number, y: number])[]): number[] {
  let last = path[0]!;
  const flick = new Flick(...last, 0);
  return path.flatMap((spot, step) => {
    if (spot[0] === last[0] && spot[1] === last[1]) return [];
    last = spot;
    return flick.move(...spot, step * 8) ? [step] : [];
  });
}
const go = (steps: number, x: number, y: number, dx: number, dy: number) =>
  Array.from({ length: steps }, (_, i) => [x + dx * i, y + dy * i] as const);

it("hears each forward flick of a finger that stays down", () => {
  const rest = go(40, 50, 50, 0, 0);
  const forward = go(10, 50, 50, 0, -1.2);
  const back = go(20, 50, 39.2, 0, 0.54);
  expect(flicks([...rest, ...forward, ...back, ...forward])).toEqual([45, 75]);
  // two in a row without coming back, with a stop between them
  expect(flicks([...forward, ...go(15, 50, 39.2, 0, 0), ...go(9, 50, 39.2, 0, -1.2)])).toEqual([
    5, 30,
  ]);
});

it("takes no drift, sideways slide or pull back for a flick", () => {
  expect(flicks(go(200, 50, 60, 0, -0.2))).toEqual([]);
  expect(flicks(go(40, 10, 50, 2, -0.8))).toEqual([]);
  expect(flicks(go(20, 50, 20, 0, 1.5))).toEqual([]);
});
