/** Timing, score and gauge of the lane game. No DOM, no clock: the caller says what time it is. */
import { CLEAR_GAUGE, goodPoints, rankOf, type Summary } from "../judge";
import type { GroundChart } from "./chart";
import { placeAt } from "./spread";

const GOOD_MS = 48;
export const OK_MS = 115;
const AIR_GOOD_MS = 95;
export const AIR_MS = 160;
/** Letting go this early still counts as held to the end. */
const RELEASE_MS = 130;
/** A key must cover this share of the note, or of itself, to be meant for it. */
const MEANT = 0.4;
/** Notes this close in time are one chord, where the key takes the one it covers most of. */
const CHORD_MS = 30;
/** Cells a slide may run ahead of the key that follows it. */
const SLIDE_REACH = 1;

export type GroundResult = "good" | "ok" | "bad";

/** What was just judged, and where on the floor, for the picture and the sound. */
export interface Judged {
  readonly kind: "note" | "hold" | "air";
  readonly index: number;
  readonly result: GroundResult;
  readonly left: number;
  readonly width: number;
}

interface Contact {
  readonly left: number;
  readonly right: number;
}

export class GroundPlay {
  readonly total: number;
  /** 0 waiting, 1 hit, 2 missed, by note. */
  readonly notes: Uint8Array;
  readonly airs: Uint8Array;
  /** 1 while a hold runs, 2 once it was judged, and how long it was held, by note. */
  readonly holds: Uint8Array;
  private readonly heldMs: Float64Array;
  private readonly running: number[] = [];
  /** The first note whose time is not up. */
  private next = 0;
  private nextAir = 0;
  /** Keys and fingers that are down. */
  private readonly contacts = new Map<number, Contact>();
  private at = -Infinity;
  combo = 0;
  maxCombo = 0;
  good = 0;
  ok = 0;
  bad = 0;
  airHits = 0;
  score = 0;
  gauge = 0;

  constructor(
    readonly chart: GroundChart,
    private readonly judged: (judged: Judged) => void,
  ) {
    const holds = chart.notes.filter((note) => note.end > note.time).length;
    this.total = chart.notes.length + holds + chart.airs.length;
    this.notes = new Uint8Array(chart.notes.length);
    this.holds = new Uint8Array(chart.notes.length);
    this.heldMs = new Float64Array(chart.notes.length);
    this.airs = new Uint8Array(chart.airs.length);
  }

  private judge(
    kind: Judged["kind"],
    index: number,
    result: GroundResult,
    left: number,
    width: number,
  ): void {
    const points = goodPoints(this.total);
    const step = 100 / Math.max(1, this.total * 0.75);
    this[result] += 1;
    if (result === "bad") {
      this.combo = 0;
      this.gauge = Math.max(0, this.gauge - step * 2);
    } else {
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.score += result === "good" ? points : Math.floor(points / 20) * 10;
      this.gauge = Math.min(100, this.gauge + (result === "good" ? step : step / 2));
    }
    this.judged({ kind, index, result, left, width });
  }

  /** Whether a key or finger is on a hold where it is at `time`. */
  covered(index: number, time: number): boolean {
    const note = this.chart.notes[index]!;
    const left = placeAt(note, time, "left") - SLIDE_REACH;
    const right = left + placeAt(note, time, "width") + SLIDE_REACH * 2;
    for (const contact of this.contacts.values()) {
      if (contact.right > left && contact.left < right) return true;
    }
    return false;
  }

  /** Counts held time and passes everything whose time is up. */
  advance(time: number): void {
    const { notes, airs } = this.chart;
    const since = this.at;
    this.at = Math.max(this.at, time);
    for (let i = this.running.length - 1; i >= 0; i -= 1) this.follow(i, since, time);
    while (this.next < notes.length && time > notes[this.next]!.time + OK_MS) {
      const index = this.next;
      const note = notes[index]!;
      this.next += 1;
      if (this.notes[index] !== 0) continue;
      this.notes[index] = 2;
      this.judge("note", index, "bad", note.steps[0]!.left, note.steps[0]!.width);
      if (note.end === note.time) continue;
      // a hold can still be caught late
      this.startHold(index);
      this.follow(this.running.length - 1, note.time, time);
    }
    while (this.nextAir < airs.length && time > airs[this.nextAir]!.time + AIR_MS) {
      const air = airs[this.nextAir]!;
      this.airs[this.nextAir] = 2;
      this.nextAir += 1;
      this.judge("air", this.nextAir - 1, "bad", air.left, air.width);
    }
  }

  private startHold(index: number): void {
    this.holds[index] = 1;
    this.running.push(index);
  }

  /** Counts the time from `since` on for one running hold, and judges it at its end. */
  private follow(at: number, since: number, time: number): void {
    const index = this.running[at]!;
    const note = this.chart.notes[index]!;
    const until = Math.min(time, note.end);
    if (this.covered(index, until)) {
      this.heldMs[index]! += Math.max(0, until - Math.max(since, note.time));
    }
    if (time < note.end) return;
    const share = (this.heldMs[index]! + RELEASE_MS) / (note.end - note.time);
    this.holds[index] = 2;
    this.running.splice(at, 1);
    const { left, width } = note.steps.at(-1)!;
    this.judge("hold", index, share >= 1 ? "good" : share >= 0.5 ? "ok" : "bad", left, width);
  }

  /** The waiting note a key means: the earliest it covers well, else the earliest it touches. */
  private aimed(left: number, right: number, time: number): number {
    const { notes } = this.chart;
    let best = -1;
    let bestShare = 0;
    for (let i = this.next; i < notes.length && notes[i]!.time <= time + OK_MS; i += 1) {
      if (this.notes[i] !== 0) continue;
      const spot = notes[i]!.steps[0]!;
      const over = Math.min(right, spot.left + spot.width) - Math.max(left, spot.left);
      if (over <= 0.05) continue;
      const share = over / Math.min(right - left, spot.width);
      const isChord = best >= 0 && notes[i]!.time - notes[best]!.time <= CHORD_MS;
      const isBetter = isChord ? share > bestShare : share >= MEANT && bestShare < MEANT;
      if (best >= 0 && !isBetter) continue;
      best = i;
      bestShare = share;
    }
    return best;
  }

  /** A key or finger goes down on these cells. */
  press(id: number, left: number, right: number, time: number): boolean {
    this.advance(time);
    this.contacts.set(id, { left, right });
    const index = this.aimed(left, right, time);
    if (index < 0) return false;
    const note = this.chart.notes[index]!;
    this.notes[index] = 1;
    const near = Math.abs(time - note.time) <= GOOD_MS;
    const { left: from, width } = note.steps[0]!;
    this.judge("note", index, near || note.gold ? "good" : "ok", from, width);
    if (note.end > note.time) this.startHold(index);
    return true;
  }

  /** A finger that stays down moves over the floor. */
  move(id: number, left: number, right: number, time: number): void {
    if (!this.contacts.has(id)) return;
    this.advance(time);
    this.contacts.set(id, { left, right });
  }

  release(id: number, time: number): void {
    this.advance(time);
    this.contacts.delete(id);
  }

  /** `down` says which way a finger went; a key, which goes nowhere, hits every arrow. */
  air(time: number, down?: boolean): boolean {
    this.advance(time);
    const note = this.chart.airs[this.nextAir];
    if (!note || time < note.time - AIR_MS) return false;
    if (down !== undefined && down !== note.down) return false;
    this.airs[this.nextAir] = 1;
    this.nextAir += 1;
    this.airHits += 1;
    const near = Math.abs(time - note.time) <= AIR_GOOD_MS;
    this.judge("air", this.nextAir - 1, near ? "good" : "ok", note.left, note.width);
    return true;
  }

  summary(): Summary {
    return {
      good: this.good,
      ok: this.ok,
      bad: this.bad,
      rolls: this.airHits,
      maxCombo: this.maxCombo,
      score: this.score,
      cleared: this.gauge >= CLEAR_GAUGE,
      fullCombo: this.bad === 0 && this.good + this.ok === this.total,
      rank: rankOf(this.score),
    };
  }
}
