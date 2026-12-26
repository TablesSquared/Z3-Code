import "./vendor/pond.js";
import { readCopied } from "./clipboard";
import { openDive } from "./dive";
import type { Koi, Pond } from "./pond";
import type { Scene, Stage } from "./runtime";
import { openTreats } from "./treats";

const MOST = 24;
/** Share of the shoal that swims from the start, so `/koi` always has room for more. */
const FIRST = 0.6;
/** Koi that only drift look the same at this rate, for much less work. */
const CALM_RATE = 20;
const BUSY_RATE = 30;
const BUSY_SECONDS = 5;
/** How much smaller a koi looks at the bottom. */
const SHRINK = 0.4;
const RIPPLE = 4;

/** The shoal the pond has room for: the same sum as in `pond.js`. */
export const roomFor = (width: number, height: number): number =>
  Math.round(Math.min(MOST, Math.max(3, width / 210, (width * height) / 85_000)));

/** Black or white water can be taken away by a blend mode. */
const CLEAR = { dark: "#000000", light: "#ffffff" };

export function openPond(
  stage: Stage,
  canvas: HTMLCanvasElement,
  water = CLEAR,
  onSplash: (x: number, y: number, size: number) => void = () => {},
) {
  // the pond asks for this context again and then gets the same one
  const pen = canvas.getContext("2d", stage.canvasSettings)!;
  const pond: Pond = window.AsciiKoi!.createPond({
    canvas,
    gpu: stage.canvasSettings.willReadFrequently !== true,
    most: MOST,
    palette: () => ({
      water: stage.dark ? water.dark : water.light,
      ink: stage.dark ? "#ebe6dc" : "#1c1a17",
      accent: stage.dark ? "#e8784f" : "#9e3214",
      koiLight: stage.dark ? "#ece6da" : "#f7f2e8",
      koiDark: stage.dark ? "#3a3632" : "#2b2723",
      dark: stage.dark,
    }),
  });
  pond.size(stage.width, stage.height);
  // [cheesecake] seek instead of the pond's own loop, so the scene sets the pace
  pond.seek(0);
  const spare = pond.fish.splice(0);
  const spawn = (): boolean => {
    if (pond.fish.length >= roomFor(stage.width, stage.height)) return false;
    const koi = spare.shift();
    if (koi === undefined) return false;
    koi.seen = 0;
    pond.fish.push(koi);
    return true;
  };
  let time = 0;
  let busyUntil = 0;
  const treats = openTreats(pond, onSplash);
  /** Something happened: draw at the full rate for a while. */
  const stir = () => {
    busyUntil = time + BUSY_SECONDS;
  };
  let left = false;
  const dive = openDive();
  const depths = new Map<Koi, number>();
  /** Draws the koi deeper than they swim; the pond itself never knows. */
  const drawDiving = () => {
    const kept = pond.fish.map((koi, index) => {
      const down = dive.of(index);
      const before = depths.get(koi) ?? 0;
      depths.set(koi, down);
      if ((before === 0 && down > 0) || (before === 1 && down < 1)) {
        koi.kick = Math.max(koi.kick, 0.7);
        onSplash(koi.nx * stage.width, koi.ny * stage.height, RIPPLE);
      }
      const { seen, depth, L0 } = koi;
      const size = 1 - SHRINK * down;
      const body = koi.nodes.slice();
      koi.seen = seen * (1 - down);
      koi.depth = depth * (1 - down);
      koi.L0 = L0 * size;
      for (let i = 0; i < body.length; i += 1) koi.nodes[i] = body[i]! * size;
      return { koi, seen, depth, L0, body };
    });
    pond.render();
    for (const { koi, seen, depth, L0, body } of kept) {
      koi.seen = seen;
      koi.depth = depth;
      koi.L0 = L0;
      koi.nodes.set(body);
    }
  };
  /** `false` for a name it does not know. */
  const command = (name: string): boolean => {
    if (name === "spawn") return spawn();
    if (stage.still || (name !== "dive" && name !== "surface" && name !== "under")) return false;
    dive.tell(name);
    if (name === "under") for (const koi of pond.fish) depths.set(koi, 1);
    return true;
  };
  return {
    pond,
    spawn,
    command,
    treats,
    stir,
    feed: async (x: number, y: number, what?: "clipboard") => {
      const copied = what === "clipboard" ? await readCopied() : null;
      if (left) return;
      stir();
      if (copied === null) pond.feed(x, y);
      else treats.add(copied, x, y, stage.dark);
    },
    stop: () => {
      left = true;
    },
    rate: () =>
      time < busyUntil || pond.food.length > 0 || dive.isMoving() ? BUSY_RATE : CALM_RATE,
    advance: (dt: number) => {
      if (pond.fish.length === 0) return;
      time += dt;
      dive.advance(dt);
      if (dive.isUp()) {
        depths.clear();
        pond.seek(time);
      } else {
        pond.seek(time, false);
        drawDiving();
      }
      treats.advance(dt);
      treats.draw(pen, canvas.width / stage.width);
    },
  };
}

/** The whole pond. Left click: the cat's paw. Right click: food. */
export const koiPond: Scene = (stage) => {
  const { pond, spawn, command, stir, feed, stop, rate, advance } = openPond(stage, stage.canvas);
  const first = Math.round(roomFor(stage.width, stage.height) * FIRST);
  for (let i = 0; i < first; i += 1) spawn();
  for (const koi of pond.fish) koi.seen = 1;
  return {
    resize: () => pond.size(stage.width, stage.height),
    recolor: () => pond.colors(),
    press: (x, y) => {
      stir();
      pond.paw(x, y);
    },
    feed: (x, y, what) => void feed(x, y, what),
    stop,
    command,
    rate,
    frame: advance,
  };
};

/** Only the koi that `/koi` adds and their food, cut out of a hidden pond. */
export const strayKoi: Scene = (stage) => {
  const hidden = document.createElement("canvas");
  const { pond, command, feed, stop, treats, rate, advance } = openPond(stage, hidden);
  const { ctx } = stage;
  const cut = (x: number, y: number, reach: number) => {
    const left = Math.max(0, x - reach);
    const top = Math.max(0, y - reach);
    const width = Math.min(stage.width, x + reach) - left;
    const height = Math.min(stage.height, y + reach) - top;
    const scale = hidden.width / stage.width;
    if (width <= 0 || height <= 0) return;
    ctx.drawImage(
      hidden,
      left * scale,
      top * scale,
      width * scale,
      height * scale,
      left,
      top,
      width,
      height,
    );
  };
  const reachOf = (koi: Koi) => koi.L0 * 2.2;
  return {
    resize: () => pond.size(stage.width, stage.height),
    recolor: () => pond.colors(),
    feed: (x, y, what) => void feed(x, y, what),
    stop,
    command,
    rate,
    frame: (dt) => {
      advance(dt);
      ctx.clearRect(0, 0, stage.width, stage.height);
      for (const koi of pond.fish) cut(koi.nx * stage.width, koi.ny * stage.height, reachOf(koi));
      for (const pellet of pond.food) cut(pellet.x, pellet.y, 48);
      for (const { x, y, reach } of treats.spots) cut(x, y, reach);
    },
  };
};
