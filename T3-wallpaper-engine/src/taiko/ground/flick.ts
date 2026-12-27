/** Tells a quick stroke forward or back on the touchpad from resting, sliding sideways and drifting. */

/** [cheesecake] a flick goes this far (mm) in this time, unless the player was measured */
const FAR = 5;
export const WITHIN_MS = 120;
/** [cheesecake] then the finger has to rest, or come back this far (mm), before the next one */
const REST_MS = 70;
const BACK = 2;

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly at: number;
}

/** One direction of one finger. For strokes back, `y` is given negated. */
export class Flick {
  private readonly spots: Spot[] = [];
  /** The farthest forward since the last flick, while that one still counts. */
  private done: number | null = null;

  /** `x` and `y` in millimetres from the top left. */
  constructor(
    x: number,
    y: number,
    at: number,
    private readonly far = FAR,
  ) {
    this.spots.push({ x, y, at });
  }

  /** Whether the finger flicked forward with this move. The pad is silent while a finger rests. */
  move(x: number, y: number, at: number): boolean {
    const { spots } = this;
    if (this.done !== null) {
      const rested = at - spots.at(-1)!.at >= REST_MS;
      if (!rested && y < this.done + BACK) {
        this.done = Math.min(this.done, y);
        spots.splice(0, spots.length, { x, y, at });
        return false;
      }
      this.done = null;
    }
    // the last older spot stays: the finger was still there when the window began
    while (spots.length > 1 && spots[1]!.at <= at - WITHIN_MS) spots.shift();
    spots.push({ x, y, at });
    const flicked = spots.some(
      (from) => from.y - y >= this.far && from.y - y > Math.abs(from.x - x),
    );
    if (flicked) {
      this.done = y;
      spots.splice(0, spots.length - 1);
    }
    return flicked;
  }
}
