/** Koi that swim down out of sight when nobody is there, and up again when someone is. */
const SPREAD = 0.9;
const SINK = 1.5;
export const DIVE_SECONDS = SPREAD + SINK;
const GOLDEN = 0.618;

/** How far down a koi is, 0 to 1, `clock` seconds into the dive. Each koi leaves at its own moment. */
export const depthAt = (clock: number, index: number): number => {
  const part = Math.min(1, Math.max(0, (clock - ((index * GOLDEN) % 1) * SPREAD) / SINK));
  return part * part * (3 - 2 * part);
};

export type DiveCommand = "dive" | "surface" | "under";

/** The clock of a dive. It turns round halfway without a jump. */
export function openDive() {
  let clock = 0;
  let goal = 0;
  return {
    /** `under` skips the way down, for a window that nobody can see. */
    tell: (what: DiveCommand) => {
      goal = what === "surface" ? 0 : DIVE_SECONDS;
      if (what === "under") clock = goal;
    },
    advance: (dt: number) => {
      clock = goal > clock ? Math.min(goal, clock + dt) : Math.max(goal, clock - dt);
    },
    isUp: () => clock === 0 && goal === 0,
    isMoving: () => clock !== goal,
    of: (index: number) => depthAt(clock, index),
  };
}
