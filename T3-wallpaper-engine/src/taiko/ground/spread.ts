/**
 * Lays an osu!mania chart, which has 1 to 10 lanes, out over the whole floor of 16 cells. The lanes
 * keep their order, but the group they form moves and changes its width from bar to bar, single
 * notes grow wide, and a long note that is alone wanders. The same chart always comes out the same.
 */
import { clamp } from "../chart";

export const CELLS = 16;
/** Cells a finger covers. */
export const FINGER = 1.6;
/** Holds that follow each other this closely are one slide. */
const LINK_MS = 90;
/** A slide leaves its place this long before it arrives at the next one. */
const TURN_MS = 240;
const SAME_MS = 3;

export interface LaneNote {
  readonly lane: number;
  readonly time: number;
  readonly end: number;
  readonly gold: boolean;
}

/** Where a note is at a moment; `left` and `width` count cells. */
export interface Step {
  readonly time: number;
  readonly left: number;
  readonly width: number;
}

export interface GroundNote {
  /** Milliseconds from the start of the audio. */
  readonly time: number;
  /** Same as `time` for a tap. */
  readonly end: number;
  /** Every hit on it is a good one. */
  readonly gold: boolean;
  /** Its way over the floor: one step for a tap, two or more for the others. */
  readonly steps: readonly Step[];
  readonly slides: boolean;
}

function random(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** The next hold each long hold goes on in. */
function links(notes: readonly LaneNote[]): ReadonlyMap<LaneNote, LaneNote> {
  const holds = notes.filter((note) => note.end - note.time > LINK_MS * 2);
  const taken = new Set<LaneNote>();
  const next = new Map<LaneNote, LaneNote>();
  let from = 0;
  for (const hold of holds.toSorted((a, b) => a.end - b.end)) {
    while (from < holds.length && holds[from]!.time < hold.end - LINK_MS) from += 1;
    for (let at = from; at < holds.length && holds[at]!.time <= hold.end + LINK_MS; at += 1) {
      const other = holds[at]!;
      if (other.lane === hold.lane || taken.has(other)) continue;
      taken.add(other);
      next.set(hold, other);
      break;
    }
  }
  return next;
}

export function spread(
  notes: readonly LaneNote[],
  lanes: number,
  bars: readonly number[],
  beatAt: (time: number) => number,
  seed: number,
): readonly GroundNote[] {
  const roll = random(seed + lanes);
  const pick = (from: number, to: number) => from + Math.floor(roll() * (to - from + 1));
  const next = links(notes);
  const linked = new Set(next.values());
  const widest = Math.floor(CELLS / lanes);
  let width = Math.max(1, widest);
  let left = 0;
  let bar = -1;
  let shapedIn = -1;
  let busyUntil = -Infinity;
  const place = new Map<LaneNote, { left: number; width: number }>();
  const ways = new Map<LaneNote, Step[]>();

  for (let from = 0; from < notes.length;) {
    const { time } = notes[from]!;
    let to = from + 1;
    while (to < notes.length && notes[to]!.time - time <= SAME_MS) to += 1;
    const before = time - (notes[from - 1]?.time ?? -Infinity);
    const after = (notes[to]?.time ?? Infinity) - time;
    const beat = beatAt(time);
    const free = busyUntil <= time + SAME_MS;
    while (bar + 1 < bars.length && bars[bar + 1]! <= time + SAME_MS) bar += 1;
    // the group only moves while nothing is held, or notes would land on a hold
    if (free && shapedIn !== bar && lanes <= 8) {
      shapedIn = bar;
      width = pick(Math.min(2, widest), widest);
      left = pick(0, CELLS - width * lanes);
    }
    for (let at = from; at < to; at += 1) {
      const note = notes[at]!;
      const cell = (lane: number) => Math.floor((lane * CELLS) / lanes);
      const spot =
        lanes <= 8
          ? { left: left + note.lane * width, width }
          : { left: cell(note.lane), width: cell(note.lane + 1) - cell(note.lane) };
      const alone = to - from === 1 && free;
      if (alone && before > beat * 0.95 && after > beat * 0.95 && note.end === note.time) {
        const wide = note.gold ? (before > beat * 1.9 ? CELLS : 8) : Math.max(5, spot.width);
        const middle = spot.left + spot.width / 2;
        spot.left = clamp(Math.round(middle - wide / 2), 0, CELLS - wide);
        spot.width = wide;
      }
      place.set(note, spot);
      const length = note.end - note.time;
      if (alone && length > beat * 1.4 && after > length - 10 && !next.has(note)) {
        if (!linked.has(note)) spot.width = Math.max(3, spot.width);
        spot.left = Math.min(spot.left, CELLS - spot.width);
        const way: Step[] = [{ time: note.time, ...spot }];
        let here = spot.left;
        for (let step = note.time + beat; step < note.end - beat * 0.4; step += beat) {
          const room = CELLS - spot.width;
          const far =
            pick(3, 6) * (here < room * 0.3 || (here < room * 0.7 && roll() < 0.5) ? 1 : -1);
          here = clamp(here + far, 0, room);
          way.push({ time: step, left: here, width: spot.width });
        }
        way.push({ time: note.end, left: here, width: spot.width });
        ways.set(note, way);
      }
      busyUntil = Math.max(busyUntil, note.end === note.time ? -Infinity : note.end);
    }
    from = to;
  }

  return notes.map((note) => {
    const { time, end, gold } = note;
    const spot = place.get(note)!;
    const way = ways.get(note);
    if (way !== undefined) return { time, end, gold, steps: way, slides: true };
    const start = { time, ...spot };
    if (end === time) return { time, end, gold, steps: [start], slides: false };
    const goal = next.get(note);
    if (goal === undefined) {
      return { time, end, gold, steps: [start, { ...start, time: end }], slides: false };
    }
    const turn = { ...start, time: end - Math.min(TURN_MS, (end - time) / 2) };
    const steps = [start, turn, { time: end, ...place.get(goal)! }];
    return { time, end, gold, steps, slides: true };
  });
}

/** `left` or `width` of a note at a time, easing from step to step. */
export function placeAt(note: GroundNote, time: number, what: "left" | "width"): number {
  const { steps } = note;
  let at = 1;
  while (at < steps.length && steps[at]!.time < time) at += 1;
  const from = steps[at - 1]!;
  const to = steps[at];
  if (to === undefined || time <= from.time) return from[what];
  const share = (time - from.time) / Math.max(1, to.time - from.time);
  return from[what] + (to[what] - from[what]) * share * share * (3 - 2 * share);
}
