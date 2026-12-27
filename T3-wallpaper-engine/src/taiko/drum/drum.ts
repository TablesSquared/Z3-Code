/** The touchpad or a phone as a drum: a half circle on the bottom edge is the red face, the rest the blue rim. */
import type { NoteKind } from "../chart";

/** How the drum lies on the pad for one player. */
export interface DrumFit {
  /** The middle of the drum, as a share of the pad's width and height; `y` is 1, the bottom edge. */
  readonly x: number;
  readonly y: number;
  /** Radius of the red face, as a share of the pad's height. */
  readonly r: number;
  /** Milliseconds they are usually late; below zero is early. */
  readonly late: number;
}

export interface PadSize {
  /** Millimetres. */
  readonly width: number;
  readonly height: number;
}

export const USUAL_DRUM: DrumFit = { x: 0.5, y: 1, r: 0.6, late: 0 };
/** On a phone the drum is drawn under the fingers, so it can be larger. */
export const PHONE_DRUM: DrumFit = { x: 0.5, y: 1, r: 0.66, late: 0 };

/** Millimetres from the middle of the drum. */
export const reachOf = (x: number, y: number, fit: DrumFit, pad: PadSize): number =>
  Math.hypot((x - fit.x) * pad.width, (y - fit.y) * pad.height);

export const kindAt = (x: number, y: number, fit: DrumFit, pad: PadSize): NoteKind =>
  reachOf(x, y, fit, pad) <= fit.r * pad.height ? "don" : "ka";
