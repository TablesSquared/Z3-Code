/** The koi pond with lily pads on real water: whatever you press dips and sends out rings. */
import { openPond, roomFor } from "./koi";
import { dice, growPads, type Pad } from "./lilyPads";
import type { Scene } from "./runtime";
import { openWater } from "./water";

const FIRST = 0.35;
const POND_RATE = 30;
const CALM_RATE = 20;
const BUSY_RATE = 60;
const PAD_FORCE = 0.075;
const OPEN_FORCE = 0.1;
/** The koi are drawn at this many pixels each at most; more cannot be seen under water. */
const MOST_SCALE = 2;

export const lilyPond: Scene = (stage) => {
  const picture = document.createElement("canvas");
  const water = openWater(stage.canvasSettings.willReadFrequently !== true);
  const { pond, spawn, feed, stop, rate, advance } = openPond(
    stage,
    picture,
    { dark: "#04110f", light: "#cfe5dc" },
    (x, y, size) => {
      water.drop(x, y, size, size > 5 ? PAD_FORCE : OPEN_FORCE * 0.45);
      busyUntil = Math.max(busyUntil, time + 2.5);
    },
  );
  const below = picture.getContext("2d")!;
  const first = Math.max(3, Math.round(roomFor(stage.width, stage.height) * FIRST));
  for (let i = 0; i < first; i += 1) spawn();
  for (const koi of pond.fish) koi.seen = 1;
  let pads: Pad[] = [];
  let pointer: { x: number; y: number } | null = null;
  let time = 0;
  let waited = 1;
  let busyUntil = 0;

  const scale = () => Math.min(MOST_SCALE, window.devicePixelRatio || 1);
  const fit = () => {
    pond.size(stage.width, stage.height);
    water.size(stage.width, stage.height, scale());
    pads = growPads(stage.width, stage.height, scale());
    waited = 1;
  };
  const padAt = (x: number, y: number) =>
    pads.findLast((pad) => Math.hypot(pad.x - x, pad.y - y) < pad.radius);

  const floorShadows = () => {
    const sharp = picture.width / stage.width;
    below.globalAlpha = stage.dark ? 0.5 : 0.2;
    for (const pad of pads) {
      below.setTransform(sharp, 0, 0, sharp, (pad.x + 9) * sharp, (pad.y + 13) * sharp);
      below.rotate(pad.angle);
      const size = pad.shadow.width / scale();
      below.drawImage(pad.shadow, -size / 2, -size / 2, size, size);
    }
    below.globalAlpha = 1;
  };

  const float = (pad: Pad, dt: number) => {
    const sway = time * 0.35 + pad.seed;
    const [slopeX, slopeY] = water.slope(pad.x, pad.y);
    pad.vx += ((pad.homeX + Math.sin(sway) * 3 - pad.x) * 5 - slopeX * 190 - pad.vx * 2.6) * dt;
    pad.vy +=
      ((pad.homeY + Math.cos(sway * 0.8) * 3 - pad.y) * 5 - slopeY * 190 - pad.vy * 2.6) * dt;
    pad.x += pad.vx * dt;
    pad.y += pad.vy * dt;
    pad.spin += ((slopeX - slopeY) * 1.6 - pad.spin * 1.4) * dt;
    pad.angle += (pad.spin + Math.sin(sway * 0.6) * 0.012) * dt;
    const above = pointer !== null && padAt(pointer.x, pointer.y) === pad;
    pad.lift += ((above ? 1 : 0) - pad.lift) * Math.min(1, dt * 9);
    pad.sinking += (-pad.sink * 230 - pad.sinking * 7.5) * dt;
    pad.sink += pad.sinking * dt;
  };

  const drawPad = (pad: Pad) => {
    const { ctx } = stage;
    const [slopeX, slopeY] = water.slope(pad.x, pad.y);
    const size = (pad.picture.width / scale()) * (1 - pad.sink * 0.16 + pad.lift * 0.045);
    ctx.save();
    ctx.translate(pad.x, pad.y);
    // a passing wave tips the pad, which looks like a narrower one
    ctx.scale(1 - Math.abs(slopeX) * 0.14, 1 - Math.abs(slopeY) * 0.14);
    ctx.rotate(pad.angle);
    ctx.drawImage(pad.picture, -size / 2, -size / 2, size, size);
    if (pad.sink > 0.01) {
      ctx.globalAlpha = Math.min(0.4, pad.sink * 0.5);
      ctx.drawImage(pad.shadow, -size / 2, -size / 2, size, size);
    }
    ctx.restore();
  };

  /** Koi close to the splash swim off a little, without the panic of the cat's paw. */
  const nudge = (x: number, y: number) => {
    for (const koi of pond.fish) {
      const awayX = koi.nx * stage.width - x;
      const awayY = koi.ny * stage.height - y;
      const near = 1 - Math.hypot(awayX, awayY) / 240;
      if (near <= 0) continue;
      koi.flee = Math.max(koi.flee, near * 0.55);
      koi.fleeA = Math.atan2(awayY, awayX);
    }
  };

  fit();
  return {
    resize: fit,
    recolor: () => {
      pond.colors();
      waited = 1;
    },
    move: (x, y) => {
      const before = pointer === null ? undefined : padAt(pointer.x, pointer.y);
      pointer = { x, y };
      if (padAt(x, y) !== before) busyUntil = Math.max(busyUntil, time + 0.6);
    },
    press: (x, y) => {
      if (stage.still) return;
      const pad = padAt(x, y);
      if (pad === undefined) water.drop(x, y, 7, OPEN_FORCE);
      else {
        pad.sinking += 15;
        pad.spin += (dice(Math.round(time * 1000))() - 0.5) * 1.6;
        water.drop(pad.x, pad.y, pad.radius * 0.92, PAD_FORCE);
      }
      nudge(x, y);
      busyUntil = time + 5;
    },
    feed: (x, y, what) => void feed(x, y, what),
    command: (name) => (name === "spawn" ? spawn() : false),
    rate: () => (time < busyUntil ? BUSY_RATE : rate()),
    frame: (dt) => {
      time += dt;
      waited += dt;
      const moved = water.advance(dt);
      // the springs of a pad are too stiff for one long step
      for (let left = dt; left > 0; left -= 1 / 60) {
        for (const pad of pads) float(pad, Math.min(left, 1 / 60));
      }
      const changed = waited >= 1 / POND_RATE - 0.004 || !moved;
      if (changed) {
        advance(waited > 0.5 ? 1 / CALM_RATE : waited);
        waited = 0;
        floorShadows();
      }
      water.show(stage.ctx, picture, changed, stage.dark);
      for (const pad of pads) drawPad(pad);
    },
    stop: () => {
      stop();
      water.stop();
    },
  };
};
