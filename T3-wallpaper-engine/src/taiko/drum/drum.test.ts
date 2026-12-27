import { expect, it } from "vite-plus/test";

import { drumBeats, drumPractice, lateness, readDrumFit } from "./calibrate";
import { kindAt, USUAL_DRUM } from "./drum";

const chart = drumPractice("Practice");
const pad = { width: 120, height: 70 };

it("makes a steady 24 note practice chart", () => {
  expect(chart.objects).toHaveLength(24);
  expect(chart.objects[0]).toMatchObject({ time: 0, type: "note", big: false });
  expect(drumBeats(chart)).toHaveLength(24);
});

it("tells how late the taps are, and nothing from too few", () => {
  const taps = chart.objects.map((note, i) => ({ time: note.time + (i % 2 ? 35 : 45) }));
  expect(lateness(chart, taps)).toBe(40);
  expect(lateness(chart, taps.slice(0, 11))).toBeNull();
});

it("reads only a sensible saved size and timing, and classifies the rim", () => {
  const fit = { ...USUAL_DRUM, r: 0.55, late: 20 };
  expect(readDrumFit(JSON.stringify(fit), USUAL_DRUM)).toEqual(fit);
  // an older calibration could move the drum sideways
  expect(readDrumFit(JSON.stringify({ ...fit, x: 0.45 }), USUAL_DRUM)).toEqual(fit);
  for (const text of [null, "rubbish", "{}", JSON.stringify({ ...fit, r: 9 })])
    expect(readDrumFit(text, USUAL_DRUM)).toEqual(USUAL_DRUM);
  expect(kindAt(0.5, 0.5, USUAL_DRUM, pad)).toBe("don");
  expect(kindAt(0.5, 0.3, USUAL_DRUM, pad)).toBe("ka");
  expect(kindAt(0.02, 0.5, USUAL_DRUM, pad)).toBe("ka");
});
