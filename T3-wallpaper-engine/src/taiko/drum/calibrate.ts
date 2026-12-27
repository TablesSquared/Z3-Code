import type { Chart, NoteKind } from "../chart";
import type { DrumFit } from "./drum";

export interface Tap {
  readonly time: number;
}

const BEAT = 600;
/** The most a player can be early or late, in milliseconds. */
export const LATE = 120;
export const LATE_STEP = 5;
/** The smallest and the largest red face, as shares of the height. */
export const LEAST = 0.3;
export const MOST = 0.9;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const median = (values: readonly number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

export function drumPractice(title: string): Chart {
  const kinds: NoteKind[] = [
    ...Array.from({ length: 4 }, () => ["don", "don", "ka", "ka"] as const).flat(),
    "don",
    "ka",
    "don",
    "don",
    "ka",
    "don",
    "ka",
    "ka",
  ];
  const last = (kinds.length - 1) * BEAT;
  return {
    id: 0,
    title,
    artist: "",
    mapper: "",
    version: "",
    audioFile: "",
    audioLeadIn: 0,
    od: 3,
    objects: kinds.map((kind, index) => ({
      type: "note",
      time: index * BEAT,
      end: index * BEAT,
      kind,
      big: false,
      hits: 0,
      scroll: 1,
    })),
    bars: Array.from({ length: Math.floor(last / (BEAT * 4)) + 1 }, (_, i) => ({
      time: i * BEAT * 4,
      scroll: 1,
    })),
    beats: [{ time: 0, length: BEAT }],
    gogo: [],
  };
}

export function drumBeats(chart: Chart): readonly number[] {
  if (chart.beats.length === 0) return [];
  const first = chart.beats[0]!;
  const last = chart.objects.at(-1)?.time ?? first.time;
  const out: number[] = [];
  for (let time = first.time; time <= last; time += first.length) out.push(time);
  return out;
}

/** How late the taps of a test run usually are, whichever zone they hit. Null with too few. */
export function lateness(chart: Chart, taps: readonly Tap[]): number | null {
  const used = new Set<number>();
  const found: number[] = [];
  for (const note of chart.objects) {
    let best = -1;
    let least = 251;
    for (let i = 0; i < taps.length; i += 1) {
      const off = Math.abs(taps[i]!.time - note.time);
      if (!used.has(i) && off < least) [best, least] = [i, off];
    }
    if (best < 0) continue;
    used.add(best);
    found.push(taps[best]!.time - note.time);
  }
  if (found.length < chart.objects.length / 2) return null;
  return Math.round(clamp(median(found), -LATE, LATE) / LATE_STEP) * LATE_STEP;
}

/** The saved size and timing. The drum always sits in the middle. */
export function readDrumFit(text: string | null, usual: DrumFit): DrumFit {
  try {
    const { r, late } = JSON.parse(text ?? "null") as Record<string, unknown>;
    if (typeof r !== "number" || typeof late !== "number") return usual;
    if (!(r >= LEAST && r <= MOST && Math.abs(late) <= LATE)) return usual;
    return { ...usual, r, late };
  } catch {
    return usual;
  }
}
