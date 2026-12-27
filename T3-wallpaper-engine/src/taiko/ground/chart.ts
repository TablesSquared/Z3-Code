/**
 * Charts for the lane game, made from osu!mania charts (.osu text). The file is untrusted: everything
 * is checked and capped.
 */
import {
  ChartError,
  clamp,
  finite,
  MAX_OBJECTS,
  MAX_SONG_MS,
  MAX_STRING,
  MAX_TEXT,
  readPairs,
  readSections,
  readTiming,
} from "../chart";
import { spread, type GroundNote } from "./spread";

export const MIN_LANES = 1;
export const MAX_LANES = 10;
const MAX_BARS = 6_000;
export interface GroundChart {
  readonly id: number;
  readonly title: string;
  readonly artist: string;
  readonly mapper: string;
  readonly version: string;
  readonly audioFile: string;
  readonly audioLeadIn: number;
  /** By time. */
  readonly notes: readonly GroundNote[];
  /** Arrows over the ground, up or down, hit with one key wherever they are. */
  readonly airs: ReadonlyArray<{
    readonly time: number;
    readonly left: number;
    readonly width: number;
    readonly down: boolean;
  }>;
  readonly bars: readonly number[];
}

/** Every so many arrows one points down. */
const DOWN_EVERY = 3;

/** An osu!mania chart has no air notes, so long holds end in one, never two within two beats. */
function airNotes(notes: readonly GroundNote[], beatAt: (time: number) => number) {
  const airs: { time: number; left: number; width: number; down: boolean }[] = [];
  const ends = notes.filter((note) => note.end > note.time).toSorted((a, b) => a.end - b.end);
  const starts = new Set(ends.map((note) => note.time));
  for (const { time, end, steps } of ends) {
    const beat = beatAt(end);
    const last = airs.at(-1);
    // a slide that goes on in another hold does not leave the ground
    if (starts.has(end) || end - time < beat * 0.95) continue;
    if (last && end - last.time < beat * 2) continue;
    const { left, width } = steps.at(-1)!;
    airs.push({ time: end, left, width, down: airs.length % DOWN_EVERY === DOWN_EVERY - 1 });
  }
  return airs;
}

export function parseGround(source: string): GroundChart {
  if (source.length > MAX_TEXT) throw new ChartError({ message: "chart too large" });
  const sections = readSections(source);
  const general = readPairs(sections.get("General"));
  if (general.get("Mode") !== "3") throw new ChartError({ message: "not a mania chart" });
  const metadata = readPairs(sections.get("Metadata"));
  const difficulty = readPairs(sections.get("Difficulty"));
  const lanes = Math.round(finite(difficulty.get("CircleSize"), 0));
  if (lanes < MIN_LANES || lanes > MAX_LANES) throw new ChartError({ message: "too many lanes" });
  const reds = readTiming(sections.get("TimingPoints") ?? [])
    .filter((point) => point.uninherited)
    .map((point) => ({ ...point, value: clamp(point.value, 6, 60_000) }));
  if (reds.length === 0) throw new ChartError({ message: "no tempo" });
  const beatAt = (time: number) => (reds.findLast((red) => red.time <= time) ?? reds[0]!).value;

  const lines = sections.get("HitObjects") ?? [];
  if (lines.length > MAX_OBJECTS) throw new ChartError({ message: "too many notes" });
  const read = lines
    .map((line) => {
      const fields = line.split(",");
      const time = finite(fields[2], Number.NaN);
      const isHold = (finite(fields[3], 0) & 128) !== 0;
      const end = isHold ? finite(fields[5]?.split(":")[0], time) : time;
      return {
        lane: clamp(Math.floor((finite(fields[0], 0) * lanes) / 512), 0, lanes - 1),
        time,
        end: Math.max(time, Math.min(end, MAX_SONG_MS)),
        gold: (finite(fields[4], 0) & 4) !== 0,
      };
    })
    .filter((note) => !Number.isNaN(note.time))
    .sort((a, b) => a.time - b.time || a.lane - b.lane);
  if (read.length === 0) throw new ChartError({ message: "no notes" });
  if (read[0]!.time < -5_000 || read.at(-1)!.time > MAX_SONG_MS) {
    throw new ChartError({ message: "song too long" });
  }

  const lastTime = read.reduce((last, note) => Math.max(last, note.end), 0);
  const bars: number[] = [];
  for (const [index, red] of reds.entries()) {
    const until = Math.min(reds[index + 1]?.time ?? Infinity, lastTime + 1);
    const step = red.value * red.meter;
    for (let time = red.time; time < until - 1 && bars.length < MAX_BARS; time += step) {
      bars.push(time);
    }
  }
  const id = finite(metadata.get("BeatmapID"), 0);
  const notes = spread(read, lanes, bars, beatAt, id);
  const text = (key: string) => (metadata.get(key) ?? "").slice(0, MAX_STRING);
  return {
    id,
    title: text("Title"),
    artist: text("Artist"),
    mapper: text("Creator"),
    version: text("Version"),
    audioFile: (general.get("AudioFilename") ?? "").slice(0, 260),
    audioLeadIn: clamp(finite(general.get("AudioLeadIn"), 0), 0, 10_000),
    notes,
    airs: airNotes(notes, beatAt),
    bars,
  };
}
