/** Reads an osu!taiko chart (.osu text). The file is untrusted: everything is checked and capped. */
import * as Schema from "effect/Schema";

export const MAX_OBJECTS = 20_000;
export const MAX_SONG_MS = 15 * 60_000;
export const MAX_TEXT = 4_000_000;
const MAX_TIMING_POINTS = 20_000;
const MAX_BARS = 6_000;
export const MAX_STRING = 120;

export type NoteKind = "don" | "ka";

export interface ChartObject {
  readonly type: "note" | "roll" | "balloon";
  /** Milliseconds from the start of the audio. */
  readonly time: number;
  readonly end: number;
  readonly kind: NoteKind;
  readonly big: boolean;
  /** Hits a balloon needs to burst. */
  readonly hits: number;
  /** SliderMultiplier × scroll speed × BPM at the object's own time. */
  readonly scroll: number;
}

export interface Chart {
  readonly id: number;
  readonly title: string;
  readonly artist: string;
  readonly mapper: string;
  readonly version: string;
  readonly audioFile: string;
  readonly audioLeadIn: number;
  readonly od: number;
  readonly objects: ReadonlyArray<ChartObject>;
  readonly bars: ReadonlyArray<{ readonly time: number; readonly scroll: number }>;
  readonly beats: ReadonlyArray<{ readonly time: number; readonly length: number }>;
  readonly gogo: ReadonlyArray<{ readonly start: number; readonly end: number }>;
}

export class ChartError extends Schema.TaggedError<ChartError>()("ChartError", {
  message: Schema.String,
}) {}

interface TimingPoint {
  readonly time: number;
  readonly value: number;
  readonly meter: number;
  readonly uninherited: boolean;
  readonly effects: number;
}

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function finite(text: string | undefined, fallback: number): number {
  const value = Number(text);
  return text !== undefined && text.trim() !== "" && Number.isFinite(value) ? value : fallback;
}

export function readSections(text: string): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("//")) continue;
    if (line.startsWith("[") && line.endsWith("]")) {
      current = [];
      sections.set(line.slice(1, -1), current);
    } else current?.push(line);
  }
  return sections;
}

export function readPairs(lines: ReadonlyArray<string> | undefined): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const line of lines ?? []) {
    const at = line.indexOf(":");
    if (at > 0) pairs.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  return pairs;
}

export function readTiming(lines: ReadonlyArray<string>): TimingPoint[] {
  if (lines.length > MAX_TIMING_POINTS) throw new ChartError({ message: "too many timing points" });
  const points: TimingPoint[] = [];
  for (const line of lines) {
    const fields = line.split(",");
    const time = finite(fields[0], Number.NaN);
    const value = finite(fields[1], Number.NaN);
    if (Number.isNaN(time) || Number.isNaN(value) || value === 0) continue;
    points.push({
      time: clamp(time, -60_000, MAX_SONG_MS),
      value,
      meter: clamp(Math.round(finite(fields[2], 4)), 1, 32),
      uninherited: value > 0 && finite(fields[6], 1) !== 0,
      effects: finite(fields[7], 0),
    });
  }
  // [cheesecake] at one instant the beat is set first, then the speed change on top of it
  return points.sort((a, b) => a.time - b.time || Number(b.uninherited) - Number(a.uninherited));
}

function barLines(
  points: ReadonlyArray<TimingPoint>,
  lastTime: number,
  scrollAt: (time: number) => number,
) {
  const bars: { time: number; scroll: number }[] = [];
  const reds = points.filter((point) => point.uninherited);
  for (const [index, red] of reds.entries()) {
    const step = clamp(red.value, 6, 60_000) * red.meter;
    const until = Math.min(reds[index + 1]?.time ?? lastTime + step, lastTime + 1);
    const omitFirst = (red.effects & 8) !== 0;
    for (let beat = omitFirst ? 1 : 0; bars.length < MAX_BARS; beat += 1) {
      const time = red.time + beat * step;
      if (time >= until - 1) break;
      bars.push({ time, scroll: scrollAt(time) });
    }
  }
  return bars;
}

function goGo(points: ReadonlyArray<TimingPoint>, lastTime: number) {
  const spans: { start: number; end: number }[] = [];
  let start: number | null = null;
  for (const point of points) {
    const on = (point.effects & 1) !== 0;
    if (on && start === null) start = point.time;
    if (!on && start !== null) {
      if (point.time > start) spans.push({ start, end: point.time });
      start = null;
    }
  }
  if (start !== null && lastTime > start) spans.push({ start, end: lastTime });
  return spans;
}

/** How many hits a balloon asks for, following osu!'s spinner rule. */
function balloonHits(duration: number, od: number): number {
  const perSecond = od > 5 ? 5 + (2.5 * (od - 5)) / 5 : od < 5 ? 5 - (2 * (5 - od)) / 5 : 5;
  return clamp(
    Math.floor((duration / 1000) * perSecond),
    1,
    Math.max(1, Math.floor(duration / 90)),
  );
}

export function parseChart(source: string): Chart {
  if (source.length > MAX_TEXT) throw new ChartError({ message: "chart too large" });
  if (!source.replace(/^﻿/, "").startsWith("osu file format")) {
    throw new ChartError({ message: "not a chart" });
  }
  const sections = readSections(source);
  const general = readPairs(sections.get("General"));
  if (general.get("Mode") !== "1") throw new ChartError({ message: "not a taiko chart" });
  const metadata = readPairs(sections.get("Metadata"));
  const difficulty = readPairs(sections.get("Difficulty"));
  const text = (key: string) => (metadata.get(key) ?? "").slice(0, MAX_STRING);
  const od = clamp(finite(difficulty.get("OverallDifficulty"), 5), 0, 10);
  const multiplier = clamp(finite(difficulty.get("SliderMultiplier"), 1.4), 0.4, 3.6);

  const points = readTiming(sections.get("TimingPoints") ?? []);
  const firstRed = points.find((point) => point.uninherited);
  if (!firstRed) throw new ChartError({ message: "no tempo" });

  /** Walks the timing points once, for times that only move forward. */
  const timeline = () => {
    let next = 0;
    let beat = clamp(firstRed.value, 6, 60_000);
    let speed = 1;
    return (time: number) => {
      while (next < points.length && points[next]!.time <= time + 1) {
        const point = points[next]!;
        if (point.uninherited) {
          beat = clamp(point.value, 6, 60_000);
          speed = 1;
        } else if (point.value < 0) speed = clamp(-100 / point.value, 0.01, 10);
        next += 1;
      }
      return { beat, speed, scroll: (multiplier * speed * 60_000) / beat };
    };
  };

  const lines = sections.get("HitObjects") ?? [];
  if (lines.length > MAX_OBJECTS) throw new ChartError({ message: "too many notes" });
  const rows = lines
    .map((line) => line.split(","))
    .map((fields) => ({ fields, time: finite(fields[2], Number.NaN) }))
    .filter((row) => !Number.isNaN(row.time))
    .sort((a, b) => a.time - b.time);
  const at = timeline();
  const objects: ChartObject[] = [];
  let lastTime = 0;
  for (const { fields, time } of rows) {
    if (time < -5_000 || time > MAX_SONG_MS) throw new ChartError({ message: "song too long" });
    const type = finite(fields[3], 0);
    const sound = finite(fields[4], 0);
    const { beat, speed, scroll } = at(time);
    const big = (sound & 4) !== 0;
    const kind: NoteKind = (sound & 10) !== 0 ? "ka" : "don";
    let object: ChartObject;
    if (type & 8) {
      const end = clamp(finite(fields[5], time), time, MAX_SONG_MS);
      const hits = balloonHits(end - time, od);
      object = { type: "balloon", time, end, kind, big: false, hits, scroll };
    } else if (type & 2) {
      const slides = clamp(finite(fields[6], 1), 1, 1_000);
      const length = clamp(finite(fields[7], 0), 0, 1_000_000);
      const duration = ((slides * length) / (multiplier * 100 * speed)) * beat;
      const end = Math.min(time + duration, MAX_SONG_MS);
      object = { type: "roll", time, end, kind, big, hits: 0, scroll };
    } else if (type & 1) {
      object = { type: "note", time, end: time, kind, big, hits: 0, scroll };
    } else continue;
    objects.push(object);
    lastTime = Math.max(lastTime, object.end);
  }
  if (objects.length === 0) throw new ChartError({ message: "no notes" });

  const barTime = timeline();
  return {
    id: finite(metadata.get("BeatmapID"), 0),
    title: text("Title"),
    artist: text("Artist"),
    mapper: text("Creator"),
    version: text("Version"),
    audioFile: (general.get("AudioFilename") ?? "").slice(0, 260),
    audioLeadIn: clamp(finite(general.get("AudioLeadIn"), 0), 0, 10_000),
    od,
    objects,
    bars: barLines(points, lastTime, (time) => barTime(time).scroll),
    beats: points
      .filter((point) => point.uninherited)
      .map((point) => ({ time: point.time, length: clamp(point.value, 6, 60_000) })),
    gogo: goGo(points, lastTime),
  };
}

/** The chart for the chosen difficulty: the same BeatmapID, else the same version name. */
export function matchChart<C extends { readonly id: number; readonly version: string }>(
  charts: ReadonlyArray<C>,
  wanted: { readonly id: number; readonly version: string },
): C | undefined {
  const version = wanted.version.toLowerCase();
  return (
    charts.find((chart) => chart.id === wanted.id && wanted.id > 0) ??
    charts.find((chart) => chart.version.toLowerCase() === version)
  );
}
