import { describe, expect, it } from "vite-plus/test";

import { parseGround } from "./chart";
import { layoutKeys } from "./keys";
import { GroundPlay } from "./play";
import { CELLS, placeAt } from "./spread";

const source = (objects: readonly string[], keys = 4, mode = 3) => `osu file format v14

[General]
AudioFilename: audio.mp3
Mode: ${mode}

[Metadata]
Title:Song
Version:4K
BeatmapID:9

[Difficulty]
CircleSize:${keys}

[TimingPoints]
0,500,4,1,0,100,1,0

[HitObjects]
${objects.join("\r\n")}
`;

const CHART = parseGround(
  source([
    "64,192,1000,1,0,0:0:0:0:",
    "192,192,1500,1,4,0:0:0:0:",
    "320,192,2000,128,0,3000:0:0:0:0:",
    "448,192,3000,128,0,4000:0:0:0:0:",
  ]),
);

function begin() {
  const results: string[] = [];
  const play = new GroundPlay(CHART, ({ kind, result }) => results.push(`${kind} ${result}`));
  return { play, results };
}

describe("parseGround", () => {
  it("spreads the lanes over the floor in their order, and joins holds into slides", () => {
    expect(CHART.notes.map(({ end, gold, slides }) => [end, gold, slides])).toEqual([
      [1000, false, false],
      [1500, true, false],
      [3000, false, true],
      [4000, false, true],
    ]);
    const [, , first, second] = CHART.notes;
    // the slide arrives where the next one starts, so only the last hold ends in the air
    expect(first!.steps.at(-1)!.left).toBe(second!.steps[0]!.left);
    expect(CHART.airs.map(({ time, down }) => [time, down])).toEqual([[4000, false]]);
  });

  it("keeps every note on the floor and chords apart, for any number of lanes", () => {
    for (let lanes = 1; lanes <= 10; lanes += 1) {
      const objects = Array.from({ length: 200 }, (_, i) => {
        const x = Math.floor((((Math.floor(i / 2) + (i % 2)) % lanes) + 0.5) * (512 / lanes));
        const time = 1000 + Math.floor(i / 2) * 250;
        return i % 5 === 0
          ? `${x},192,${time},128,0,${time + 700}:0:0:0:0:`
          : `${x},192,${time},1,0`;
      });
      const { notes } = parseGround(source(objects, lanes));
      const starts = notes.map(({ time, steps }) => ({ ...steps[0]!, time }));
      for (const { steps } of notes) {
        for (const { left, width } of steps) {
          expect(width).toBeGreaterThanOrEqual(1);
          expect(left).toBeGreaterThanOrEqual(0);
          expect(left + width).toBeLessThanOrEqual(CELLS);
        }
      }
      if (lanes < 2) continue;
      for (const [i, a] of starts.entries()) {
        const b = starts[i + 1];
        if (b === undefined || b.time !== a.time) continue;
        expect(a.left + a.width <= b.left || b.left + b.width <= a.left).toBe(true);
      }
    }
  });

  it("refuses other modes and too many lanes", () => {
    expect(() => parseGround(source(["64,192,1000,1,0"], 4, 1))).toThrow();
    expect(() => parseGround(source(["64,192,1000,1,0"], 18))).toThrow();
  });
});

/** The cells note `index` starts on. */
const cells = (index: number): readonly [number, number] => {
  const { left, width } = CHART.notes[index]!.steps[0]!;
  return [left, left + width];
};

describe("GroundPlay", () => {
  it("gives a million and a full combo for playing all of it", () => {
    const { play, results } = begin();
    play.press(0, ...cells(0), 1000);
    play.release(0, 1050);
    // far off, but gold
    play.press(1, ...cells(1), 1600);
    play.release(1, 1650);
    play.press(2, ...cells(2), 2010);
    play.release(2, 2950);
    play.press(3, 0, CELLS, 3000);
    play.advance(4000);
    expect(play.air(4020, true)).toBe(false);
    expect(play.air(4020, false)).toBe(true);
    expect(results).toEqual([
      "note good",
      "note good",
      "note good",
      "hold good",
      "note good",
      "hold good",
      "air good",
    ]);
    expect(play.summary()).toMatchObject({ fullCombo: true, cleared: true, rolls: 1, maxCombo: 7 });
    expect(play.score).toBeGreaterThanOrEqual(1_000_000);
  });

  it("judges a hold by the share that was held", () => {
    const { play, results } = begin();
    play.press(2, ...cells(2), 2000);
    play.release(2, 2600);
    play.advance(3001);
    expect(results.slice(2)).toEqual(["note good", "hold ok"]);
  });

  it("follows a slide with a finger, and misses it when the finger stays elsewhere", () => {
    const solo = parseGround(source(["64,192,2000,128,0,6000:0:0:0:0:"]));
    const [note] = solo.notes;
    const run = (at: (time: number) => number) => {
      const results: string[] = [];
      const play = new GroundPlay(solo, ({ kind, result }) => results.push(`${kind} ${result}`));
      play.press(0, at(2000), at(2000) + 1, 2000);
      for (let time = 2010; time <= 6010; time += 10) play.move(0, at(time), at(time) + 1, time);
      return results.slice(0, 2);
    };
    expect(new Set(note!.steps.map(({ left }) => left)).size).toBeGreaterThan(1);
    expect(run((time) => placeAt(note!, time, "left") + 1)).toEqual(["note good", "hold good"]);
    expect(run((time) => (time < 2300 ? note!.steps[0]!.left : -9))[1]).toBe("hold bad");
  });

  it("passes everything that is left alone", () => {
    const { play } = begin();
    play.advance(9_000);
    expect(play.summary()).toMatchObject({ bad: play.total, good: 0, score: 0, cleared: false });
    expect(play.press(0, 0, 2, 9_000)).toBe(false);
  });
});

describe("layoutKeys", () => {
  it("spreads each chosen row between the two keys over the whole floor", () => {
    const keys = layoutKeys({ left: "KeyA", right: "Semicolon", rows: [1, 2] });
    for (const [row, names] of ["QWERTYUIOP", "ASDFGHJKL;"].entries()) {
      const inRow = keys.filter((key) => key.row === row);
      expect(inRow).toHaveLength(names.length);
      expect(inRow[0]!.left).toBe(0);
      expect(inRow.at(-1)!.left + inRow.at(-1)!.width).toBeCloseTo(CELLS);
    }
  });
});
