/// <reference path="../../z3.d.ts" />
/** The koi's state and its one timer. */
import { Painter, type Scene } from "./art.ts";
import {
  blend,
  circlePose,
  fishLength,
  FRAME,
  GLIDE,
  HOME,
  idleDelay,
  JUMP,
  jumpPose,
  MOVE,
  movePose,
  moodOf,
  readCount,
  RIPPLE,
  RIPPLE_EVERY,
  SINK,
  sinkPose,
  spinPose,
  swimRate,
  TAP,
  waitPose,
  type Mood,
  type Pose,
} from "./logic.ts";

type Action = { kind: "jump" | "sink" | "tap"; start: number };
const LASTS = { jump: JUMP, sink: SINK, tap: TAP };

const canvas = document.createElement("canvas");
canvas.ariaHidden = "true";
canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
z3.root.append(canvas);
const painter = new Painter(canvas);

let count = readCount(z3.saved);
let mood: Mood = moodOf(z3.agents);
let rest = HOME;
let pose: Pose = mood === "waiting" ? waitPose(fishLength(count)) : HOME;
let action: Action | null = null;
let glide: { from: Pose; start: number } | null = null;
let move: { turn: number; start: number } | null = null;
let angle = -1.9;
let beat = 0;
let moodSince = performance.now();
let moveAt = moodSince + idleDelay(Math.random());
let timer: number | undefined;
let paused = false;
let drawn = -FRAME;

/** Draws the moment and says how long the picture stays as it is; null for good. */
function draw(now: number): number | null {
  const calm = z3.look.reducedMotion;
  const passed = Math.min(0.2, (now - drawn) / 1000);
  drawn = now;
  const length = fishLength(count);
  let extra: Partial<Scene> = {};
  let next: number | null = null;

  if (action && now - action.start >= LASTS[action.kind]) {
    action = null;
    glide = calm ? null : { from: pose, start: now };
    moodSince = now;
    moveAt = now + idleDelay(Math.random());
  }

  if (action) {
    const age = now - action.start;
    const left = LASTS[action.kind] - age;
    next = calm ? left : FRAME;
    if (action.kind === "jump") {
      const t = calm ? 0.5 : age / JUMP;
      pose = jumpPose(t);
      const splashes = [];
      if (t < 0.45) splashes.push({ x: 23, y: 31, t: t / 0.45 });
      if (t > 0.7) splashes.push({ x: 37, y: 32, t: (t - 0.7) / 0.3 });
      extra = { splashes, ...(t < 0.5 && !calm && { pellet: { x: 39, y: 12 + 3 * (0.5 - t) } }) };
    } else if (action.kind === "sink") {
      const t = calm ? 0.5 : age / SINK;
      pose = sinkPose(rest, t);
      extra = { bubbles: t };
    } else {
      const t = calm ? 1 : Math.min(1, age / MOVE);
      pose = spinPose(rest, t);
      extra = {
        label: `${count} finished`,
        ...((calm || t < 1) && { ripple: { x: rest.x, y: rest.y, t: calm ? 0.4 : t } }),
      };
      if (t >= 1) next = left;
    }
  } else {
    let target: Pose;
    if (mood === "working") {
      if (!calm) {
        angle += swimRate(z3.agents.working) * passed;
        beat += (4 + swimRate(z3.agents.working) * 5) * passed;
        next = FRAME;
      }
      target = circlePose(angle, beat);
      rest = { ...target, swing: 0 };
    } else if (mood === "waiting") {
      target = waitPose(length);
      rest = target;
      const since = (now - moodSince) % RIPPLE_EVERY;
      const ripple = calm ? 0.45 : since / RIPPLE;
      extra = {
        alert: true,
        ...(ripple < 1 && { ripple: { x: 27, y: 39, t: ripple } }),
      };
      if (!calm) next = since < RIPPLE ? FRAME : RIPPLE_EVERY - since;
    } else {
      if (!calm && !glide && !move && now >= moveAt) {
        const turn = Math.random() < 0.5 ? 0 : (Math.random() < 0.5 ? -0.6 : 0.6);
        move = { turn, start: now };
      }
      if (move && (calm || now - move.start >= MOVE)) {
        rest = { ...rest, heading: rest.heading + move.turn };
        move = null;
        moveAt = now + idleDelay(Math.random());
      }
      target = move ? movePose(rest, move.turn, (now - move.start) / MOVE) : rest;
      if (!calm) next = move ? FRAME : Math.max(FRAME, moveAt - now);
    }
    if (glide && (calm || now - glide.start >= GLIDE)) glide = null;
    if (glide) {
      pose = blend(glide.from, target, (now - glide.start) / GLIDE);
      next = FRAME;
    } else pose = target;
  }

  const coat = z3.settings["coat"];
  painter.paint(
    {
      pose,
      length,
      coat: coat === "ogon" || coat === "asagi" || coat === "showa" ? coat : "kohaku",
      light: z3.look.light,
      ...(z3.settings["counter"] === true && { label: `${count} finished` }),
      ...extra,
    },
    z3.look.style,
    z3.root.clientWidth,
    z3.root.clientHeight,
    devicePixelRatio || 1,
  );
  return next;
}

function stop(): void {
  clearTimeout(timer);
  timer = undefined;
}

/** The only timer: sleeps until the picture changes, never closer than a frame. */
function schedule(delay: number): void {
  stop();
  if (paused || document.hidden) return;
  timer = window.setTimeout(() => {
    const next = draw(performance.now());
    if (next !== null) schedule(next);
    else timer = undefined;
  }, Math.max(delay, drawn + FRAME - performance.now(), 0));
}

function wake(): void {
  paused = false;
  schedule(0);
}

function follow(): void {
  const next = moodOf(z3.agents);
  if (next !== mood) {
    // back from the rim the koi goes home; after swimming it rests where it is
    if (mood === "waiting" && next === "idle") rest = HOME;
    if (next === "working" && mood !== "working") angle = Math.atan2(pose.y - 28, pose.x - 28);
    mood = next;
    move = null;
    glide = { from: pose, start: performance.now() };
    moodSince = performance.now();
    moveAt = moodSince + idleDelay(Math.random());
  }
  wake();
}

function act(kind: Action["kind"]): void {
  if (!action) rest = { ...pose, swing: 0, lift: 0, sink: 0 };
  move = null;
  glide = null;
  action = { kind, start: performance.now() };
  wake();
}

z3.on("agents", follow);
z3.on("event", ({ type }) => {
  if (type === "finished") {
    count += 1;
    z3.save({ count });
  }
  if ((type === "finished" || type === "failed") && !document.hidden)
    act(type === "finished" ? "jump" : "sink");
});
z3.on("tap", () => act("tap"));
z3.on("settings", wake);
z3.on("look", wake);
z3.on("pause", () => {
  paused = true;
  action = null;
  glide = null;
  move = null;
  stop();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
  else {
    moveAt = performance.now() + idleDelay(Math.random());
    wake();
  }
});
new ResizeObserver(() => schedule(0)).observe(z3.root);
schedule(0);
