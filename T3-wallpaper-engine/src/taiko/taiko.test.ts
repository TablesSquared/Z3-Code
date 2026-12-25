import { describe, expect, it } from "vite-plus/test";

import { ChartError, matchChart, parseChart } from "./chart";
import { advance, createPlay, goodPoints, hitWindows, press, summarize } from "./judge";
import { frameAt, framesOf, linesOf, readConfig, timingOf } from "./sheets";
import { mergeSaves, readSaves, withPlay } from "./saves";
import { arrange, mergeSets, readSets } from "./songs";

const chartText = (
  objects: string,
  timing = "1000,500,4,1,0,100,1,0",
  mode = 1,
) => `osu file format v14

[General]
AudioFilename: audio.mp3
AudioLeadIn: 250
Mode: ${mode}

[Metadata]
Title:Song
Creator:Mapper
Version:Oni
BeatmapID:7

[Difficulty]
OverallDifficulty:5
SliderMultiplier:1.4
SliderTickRate:1

[TimingPoints]
${timing}

[HitObjects]
${objects}
`;

describe("parseChart", () => {
  it("reads note kinds, sizes, rolls, balloons, speed changes and Go-Go time", () => {
    const chart = parseChart(
      chartText(
        [
          "256,192,1000,1,0",
          "256,192,1500,1,8",
          "256,192,2000,1,4",
          "256,192,2500,1,6",
          "256,192,3000,2,0,L|400:192,1,140",
          "256,192,5000,12,0,7000",
        ].join("\r\n"),
        "1000,500,4,1,0,100,1,0\n2000,-50,4,1,0,100,0,1\n2500,-100,4,1,0,100,0,0",
      ),
    );
    expect(chart.objects.map((o) => [o.type, o.kind, o.big])).toEqual([
      ["note", "don", false],
      ["note", "ka", false],
      ["note", "don", true],
      ["note", "ka", true],
      ["roll", "don", false],
      ["balloon", "don", false],
    ]);
    // 140 units at SliderMultiplier 1.4 is one beat
    expect(chart.objects[4]!.end).toBeCloseTo(3500);
    expect(chart.objects[5]!.hits).toBe(10);
    expect(chart.objects[0]!.scroll).toBeCloseTo(168);
    expect(chart.objects[2]!.scroll).toBeCloseTo(336);
    expect(chart.gogo).toEqual([{ start: 2000, end: 2500 }]);
    expect(chart.bars.map((bar) => bar.time)).toEqual([1000, 3000, 5000, 7000].slice(0, 3));
    expect(chart.audioLeadIn).toBe(250);
    expect(matchChart([chart], { id: 7, version: "x" })).toBe(chart);
    expect(matchChart([chart], { id: 1, version: "oni" })).toBe(chart);
    expect(matchChart([chart], { id: 1, version: "Hard" })).toBeUndefined();
  });

  it("refuses other modes, endless songs and floods of notes", () => {
    expect(() => parseChart(chartText("256,192,1000,1,0", undefined, 0))).toThrow(ChartError);
    expect(() => parseChart(chartText("256,192,1000000,1,0"))).toThrow(ChartError);
    expect(() => parseChart(chartText("256,192,1000,1,0\n".repeat(20_001)))).toThrow(ChartError);
    expect(() => parseChart("<html>")).toThrow(ChartError);
  });
});

describe("judge", () => {
  const play = (objects: string) => createPlay(parseChart(chartText(objects)));

  it("takes the windows from OverallDifficulty", () => {
    expect(hitWindows(5)).toEqual({ good: 35, ok: 80, bad: 95 });
    expect(hitWindows(8)).toEqual({ good: 26, ok: 62, bad: 80 });
  });

  it("judges by distance and color, and passes late notes as misses", () => {
    const game = play("0,0,1000,1,0\n0,0,2000,1,0\n0,0,3000,1,8\n0,0,4000,1,0\n0,0,5000,1,4");
    expect(press(game, "don", 500)).toBeNull();
    expect(press(game, "don", 1035)?.result).toBe("good");
    expect(press(game, "don", 1920)?.result).toBe("ok");
    expect(press(game, "don", 3000)?.result).toBe("bad");
    const missed: number[] = [];
    advance(game, 4081, (index) => missed.push(index));
    expect(missed).toEqual([3]);
    // one key is enough for a big note
    expect(press(game, "don", 5000)?.result).toBe("good");
    expect(summarize(game)).toMatchObject({ good: 2, ok: 1, bad: 2, maxCombo: 2 });
  });

  it("counts rolls, bursts balloons and scores a full run near a million", () => {
    const game = play("0,0,1000,2,0,L|1:1,1,140\n0,0,2000,12,0,3000\n0,0,4000,1,0");
    expect(press(game, "ka", 1100)?.result).toBe("roll");
    expect(press(game, "don", 1200)?.result).toBe("roll");
    const results = Array.from({ length: 5 }, (_, i) => press(game, "ka", 2100 + i * 100)?.result);
    expect(results).toEqual(["balloon", "balloon", "balloon", "balloon", "pop"]);
    expect(press(game, "don", 4000)?.result).toBe("good");
    expect(summarize(game)).toMatchObject({ rolls: 7, fullCombo: true, cleared: true });
    expect(goodPoints(777) * 777).toBeGreaterThanOrEqual(1_000_000);
    expect(goodPoints(777) * 777).toBeLessThan(1_010_000);
  });
});

describe("sprite folders", () => {
  it("orders text frames by number, and uses pictures only without them", () => {
    const pictures = ["10.png", "2.png", "cover.png"];
    expect(framesOf(pictures)).toEqual(["2.png", "10.png"]);
    expect(framesOf([...pictures, "idle_10.txt", "notes.txt", "3.txt"])).toEqual([
      "3.txt",
      "idle_10.txt",
    ]);
  });

  it("reads a text frame, keeping the empty space in front", () => {
    expect(linesOf("\uFEFF  ##  \r\n\r\n #oo#\r\n\r\n")).toEqual(["  ##", "", " #oo#"]);
  });

  it("takes the timing from the config, within the frames there are", () => {
    expect(timingOf("idle", 8, undefined)).toMatchObject({ frames: 8, beats: 1, ms: 0 });
    expect(timingOf("combo", 8, { frames: 99, beats: 2, from: 5 })).toMatchObject({
      frames: 8,
      beats: 2,
      from: 5,
    });
    expect(readConfig("{ nope")).toEqual({});
  });

  it("loops over beats and stops on the last frame of a one-time animation", () => {
    const loop = { frames: 4, beats: 2, ms: 0 };
    expect([0, 0.5, 1.9, 2, -0.1].map((beat) => frameAt(loop, beat))).toEqual([0, 1, 3, 0, 3]);
    const once = { frames: 4, beats: 1, ms: 200 };
    expect([0, 100, 200, 900].map((ms) => frameAt(once, ms))).toEqual([0, 2, 3, 3]);
  });
});

describe("song search", () => {
  const beatmaps = (...stars: number[]) =>
    stars.map((each, id) => ({
      id: id + 1,
      version: "Oni",
      mode: "taiko",
      difficulty_rating: each,
      total_length: 90,
    }));
  const set = (id: number, title: string, status: string) => ({
    id,
    title,
    artist: "Artist",
    status,
    beatmaps: [{ id, version: "Oni", mode: "taiko", difficulty_rating: 4, total_length: 90 }],
  });

  it("puts matching names first, ranked before unranked, each once", () => {
    const ranked = readSets([set(1, "Near miss", "ranked"), set(2, "Xevel", "ranked")], "taiko");
    const all = readSets([set(3, "Xevel", "graveyard"), set(2, "Xevel", "ranked")], "taiko");
    expect(mergeSets("xevel", ranked, all).map(({ id, ranked: is }) => [id, is])).toEqual([
      [2, true],
      [3, false],
      [1, true],
    ]);
  });

  it("orders by difficulty, with half matches and unknown difficulties last", () => {
    const sets = readSets(
      [
        { ...set(1, "Drum", "ranked"), beatmaps: beatmaps(3, 6) },
        { ...set(2, "Drum", "ranked"), beatmaps: beatmaps(2, 4) },
        { ...set(3, "Drum", "ranked"), beatmaps: beatmaps(0) },
        { ...set(4, "Other", "ranked"), beatmaps: beatmaps(1, 9) },
      ],
      "taiko",
    );
    const list = {
      game: "taiko",
      words: "drum",
      order: "popular",
      sets,
      ranked: null,
      unranked: null,
    } as const;
    const ids = (order: "easiest" | "hardest") => arrange(list, order).map(({ id }) => id);
    expect(ids("easiest")).toEqual([2, 1, 3, 4]);
    expect(ids("hardest")).toEqual([1, 2, 3, 4]);
  });
});

describe("saves", () => {
  const track = { title: "Song", artist: "Someone" };
  const level = { id: 7, version: "Oni", stars: 4, seconds: 60 };
  const result = (score: number, cleared: boolean) => ({
    good: 1,
    ok: 0,
    bad: 0,
    rolls: 0,
    maxCombo: 1,
    fullCombo: false,
    rank: "D" as const,
    score,
    cleared,
  });

  it("keeps the best score and a clear through a worse play, a file and a merge", () => {
    const first = withPlay({}, track, level, result(600_000, true), "2026-12-24");
    const second = withPlay(first, track, level, result(300_000, false), "2026-12-25");
    expect(second[7]).toMatchObject({ score: 600_000, rank: "C", cleared: true, plays: 2 });
    const file = readSaves(JSON.stringify({ tracks: { ...second, junk: 1, 8: "x" } }));
    expect(file).toEqual(second);
    const other = withPlay({}, track, level, result(900_000, false), "2026-12-23");
    expect(mergeSaves(second, other)[7]).toMatchObject({ score: 900_000, cleared: true });
    expect(readSaves("not json")).toBeNull();
  });
});
