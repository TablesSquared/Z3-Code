/** Which state the koi is in, how it grows and where it is. No drawing, no clocks. */

export type Mood = "idle" | "working" | "waiting";

export interface Pose {
  /** The middle of the fish, in grid cells. */
  readonly x: number;
  readonly y: number;
  /** Where the head points, in radians; 0 is right, a quarter turn is down. */
  readonly heading: number;
  /** How far the spine turns from head to tail. */
  readonly curve: number;
  /** Swing of the tail, and where it is in its beat. */
  readonly swing: number;
  readonly beat: number;
  /** Height over the water, 0 to 1. */
  readonly lift: number;
  /** Depth under its usual place, 0 to 1. */
  readonly sink: number;
}

export const GRID = 56;
export const FRAME = Math.ceil(1000 / 12);
export const JUMP = 1000;
export const SINK = 2000;
export const TAP = 2000;
export const MOVE = 1000;
export const GLIDE = 800;
export const RIPPLE_EVERY = 3000;
export const RIPPLE = 1000;
const STEPS = [0, 10, 30, 75, 150];
const LENGTHS = [24, 26.5, 29, 31.5, 34];

export function moodOf(agents: { working: number; waiting: number }): Mood {
  if (agents.waiting > 0) return "waiting";
  return agents.working > 0 ? "working" : "idle";
}

export function growthStep(count: number): number {
  return STEPS.filter((least) => count >= least).length - 1;
}

export function fishLength(count: number): number {
  return LENGTHS[growthStep(count)]!;
}

export function readCount(saved: unknown): number {
  const count = Number((saved as { count?: unknown } | null | undefined)?.count);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

/** Radians a second around the pond. */
export function swimRate(working: number): number {
  return 0.55 * (1 + 0.3 * (Math.min(Math.max(working, 1), 4) - 1));
}

export function idleDelay(random: number): number {
  return 8000 + random * 7000;
}

export const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

const still = { swing: 0, beat: 0, lift: 0, sink: 0 };
export const HOME: Pose = { ...still, x: 29, y: 26, heading: -0.55, curve: 0.9 };

/** A place on the circle the koi swims, clockwise. */
export function circlePose(angle: number, beat: number): Pose {
  return {
    ...still,
    x: 28 + Math.cos(angle) * 10,
    y: 28 + Math.sin(angle) * 10,
    heading: angle + Math.PI / 2,
    curve: -1.9,
    swing: 0.55,
    beat,
  };
}

/** At the near rim, head towards the user, the snout the same place at any length. */
export function waitPose(length: number): Pose {
  return { ...still, x: 27, y: 46 - length * 0.45, heading: Math.PI / 2 + 0.12, curve: 0.35 };
}

export function blend(from: Pose, to: Pose, t: number): Pose {
  const k = ease(t);
  const mix = (a: number, b: number) => a + (b - a) * k;
  const turn = Math.atan2(Math.sin(to.heading - from.heading), Math.cos(to.heading - from.heading));
  return {
    x: mix(from.x, to.x),
    y: mix(from.y, to.y),
    heading: from.heading + turn * k,
    curve: mix(from.curve, to.curve),
    swing: mix(from.swing, to.swing),
    beat: to.beat,
    lift: mix(from.lift, to.lift),
    sink: mix(from.sink, to.sink),
  };
}

/** Out of the water and back, `t` from 0 to 1. */
export function jumpPose(t: number): Pose {
  const up = Math.sin(Math.PI * t);
  return {
    x: 23 + 12 * t,
    y: 30 - 13 * up,
    heading: -0.75 + 1.5 * t,
    curve: -0.4 - 0.8 * up,
    swing: 0.5,
    beat: t * 12,
    lift: up,
    sink: 0,
  };
}

export function sinkPose(from: Pose, t: number): Pose {
  const deep = ease(t / 0.3) * (1 - ease((t - 0.75) / 0.25));
  return { ...from, sink: deep, swing: 0 };
}

/** One full happy turn on the spot, starting and ending as it was. */
export function spinPose(from: Pose, t: number): Pose {
  const busy = Math.sin(Math.PI * ease(t));
  return {
    ...from,
    heading: from.heading + Math.PI * 2 * ease(t),
    curve: from.curve - 1.2 * busy,
    swing: 0.5 * busy,
    beat: t * 14,
  };
}

/** The small idle move: a flick of the tail, or a slow turn that stays. */
export function movePose(rest: Pose, turn: number, t: number): Pose {
  const busy = Math.sin(Math.PI * Math.min(1, t));
  if (turn === 0) return { ...rest, swing: 0.8 * busy, beat: t * 11 };
  return { ...rest, heading: rest.heading + turn * ease(t), swing: 0.3 * busy, beat: t * 7 };
}
