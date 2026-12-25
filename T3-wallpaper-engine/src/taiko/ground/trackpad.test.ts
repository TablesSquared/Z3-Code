import { expect, it } from "vite-plus/test";

import { fitTo, practiceChart, readFit, type Sample, USUAL_FIT } from "./calibrate";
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

it("only takes a saved fit that makes sense", () => {
  const fit = { left: 0.2, right: 0.7, late: 30, finger: 2 };
  expect(readFit(JSON.stringify(fit))).toEqual(fit);
  for (const text of [null, "", "{}", "null", JSON.stringify({ ...fit, right: 0.21 })]) {
    expect(readFit(text)).toEqual(USUAL_FIT);
  }
});
