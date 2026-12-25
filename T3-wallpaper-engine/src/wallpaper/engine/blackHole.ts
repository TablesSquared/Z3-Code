import { gasRings, glowAt, REACH, SHADOW, traceDisk, type LitCell } from "./blackHoleRays";
import { readCopied, wrapText, type Copied } from "./clipboard";
import { cutUp, fall, HANG, type Victim } from "./infall";
import { drawPlanet } from "./planets";
import type { Scene } from "./runtime";

const CELL = { width: 6, height: 10 } as const;
const GLYPHS = ".:-=+*#%@";
const SHADES = 27;
const ROLL = -0.24;
/** The gas turns slowly; only falling things need more frames. */
const CALM_RATE = 12;
const BUSY_RATE = 30;
const MOST_VICTIMS = 5;
/** Tiles that one thing is cut into at most, and that fall at the same time. */
const MOST_PIECES = 900;
const MOST_FALLING = 2200;
const LARGEST_PICTURE = 260;

/** Deep brown to orange to nearly white, for light from 0 to 1. */
export function heat(light: number, dark: boolean): string {
  const l = Math.min(1, Math.max(0, light));
  return dark
    ? `hsl(${14 + 30 * l} ${88 - 8 * l}% ${12 + 78 * l ** 1.15}%)`
    : `hsl(${28 - 14 * l} 78% ${68 - 44 * l}%)`;
}

/** Every shade's letter, drawn once. */
function drawLetters(dark: boolean, scale: number): HTMLCanvasElement {
  const letters = document.createElement("canvas");
  letters.width = SHADES * CELL.width * scale;
  letters.height = CELL.height * scale;
  const context = letters.getContext("2d")!;
  context.scale(scale, scale);
  context.font = `bold ${CELL.height}px ui-monospace, Consolas, monospace`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let i = 0; i < SHADES; i += 1) {
    const light = i / (SHADES - 1);
    context.fillStyle = heat(light, dark);
    context.fillText(
      GLYPHS[Math.round(light * (GLYPHS.length - 1))]!,
      (i + 0.5) * CELL.width,
      CELL.height / 2,
    );
  }
  return letters;
}

function drawText(text: string, dark: boolean, scale: number) {
  const lines = wrapText(text);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const font = `600 18px ui-monospace, Consolas, monospace`;
  context.font = font;
  const width = Math.max(18, ...lines.map((line) => context.measureText(line).width));
  const height = lines.length * 24;
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  context.scale(scale, scale);
  context.font = font;
  context.textBaseline = "middle";
  context.fillStyle = dark ? "#f4ead8" : "#2a2018";
  lines.forEach((line, i) => context.fillText(line, 0, (i + 0.5) * 24));
  return { canvas, size: { width, height } };
}

/**
 * A black hole in letters. A right click drops a thing into it: what the user copied last and a
 * random planet take turns, and only planets come while nothing is copied.
 */
export const blackHole: Scene = (stage) => {
  const scale = Math.min(2, globalThis.devicePixelRatio || 1);
  let cells: LitCell[] = [];
  let letters = drawLetters(stage.dark, scale);
  let middle = { x: 0, y: 0 };
  let shadow = 1;
  let stars: { x: number; y: number; from: number }[] = [];
  const rings = gasRings(Math.random);
  let victims: Victim[] = [];
  let now = 0;
  let stopped = false;
  let planetNext = false;
  // [cheesecake] a spring: it swells while it eats, then shrinks and settles
  let size = 1;
  const disk = document.createElement("canvas");
  let diskAt = -1;
  /** The shade each cell has on the disk now, so only the ones that change are drawn. */
  let shades = new Int8Array(0);
  let speed = 0;
  let flash = 0;

  const resize = () => {
    const { width, height } = stage;
    const unit = Math.min(width * 0.36, height * 0.62) / REACH.x;
    middle = { x: width * 0.58, y: height * 0.42 };
    shadow = SHADOW * unit;
    cells = traceDisk({ width: CELL.width / unit, height: CELL.height / unit }, ROLL);
    diskAt = -1;
    stars = Array.from({ length: Math.round((width * height) / 14_000) }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      from: Math.random() * 6.28,
    })).filter((star) => Math.hypot(star.x - middle.x, star.y - middle.y) > shadow * 1.3);
  };
  resize();

  const drop = (thing: Copied | null, x: number, y: number) => {
    let picture: HTMLCanvasElement;
    let box: { width: number; height: number };
    let tile = 5;
    if (thing === null) {
      picture = drawPlanet();
      tile = 3;
      box = { width: picture.width * tile, height: picture.height * tile };
    } else if ("text" in thing) {
      const drawn = drawText(thing.text, stage.dark, scale);
      picture = drawn.canvas;
      box = drawn.size;
      tile = 4;
    } else {
      const { image } = thing;
      const fit = Math.min(1, LARGEST_PICTURE / Math.max(image.width, image.height));
      box = { width: Math.max(10, image.width * fit), height: Math.max(10, image.height * fit) };
      picture = document.createElement("canvas");
      picture.width = Math.ceil(box.width * scale);
      picture.height = Math.ceil(box.height * scale);
      picture.getContext("2d")!.drawImage(image, 0, 0, picture.width, picture.height);
      image.close();
    }
    // [cheesecake] dropped on the hole itself there would be nothing to see
    const far = Math.hypot(x - middle.x, y - middle.y);
    const least = shadow * 2.4;
    const push = far < least ? least / Math.max(1, far) : 1;
    const dx = far < 1 ? least : (x - middle.x) * push;
    tile = Math.max(tile, Math.sqrt((box.width * box.height) / MOST_PIECES));
    victims.push(cutUp(picture, box, tile, dx, (y - middle.y) * push));
    const falling = () => victims.reduce((sum, { pieces }) => sum + pieces.length, 0);
    while (victims.length > MOST_VICTIMS || falling() > MOST_FALLING) victims.shift();
  };

  /** The gas at its own calm rate: things that fall over it need more frames than it does. */
  const drawDisk = (fresh: boolean) => {
    const ctx = disk.getContext("2d", stage.canvasSettings)!;
    if (fresh) {
      const across = 2 * Math.max(0, ...cells.map(({ x }) => Math.abs(x))) + 2;
      const down = 2 * Math.max(0, ...cells.map(({ y }) => Math.abs(y))) + 2;
      disk.width = across * CELL.width * scale;
      disk.height = down * CELL.height * scale;
      ctx.setTransform(scale, 0, 0, scale, disk.width / 2, disk.height / 2);
      shades = new Int8Array(cells.length);
    }
    const turn = (now / 60) * 2 * Math.PI;
    for (const [index, { x, y, light }] of cells.entries()) {
      let sum = 0;
      for (let i = 0; i < light.length; i += 4) {
        const near = rings[light[i]!]!;
        const next = rings[light[i]! + 1]!;
        const angle = light[i + 2]!;
        const a = glowAt(near, angle - near.turns * turn);
        sum += light[i + 3]! * (a + (glowAt(next, angle - next.turns * turn) - a) * light[i + 1]!);
      }
      const bright = Math.min(1, Math.max(0, sum * (2.3 + flash) - 0.02)) ** 0.75;
      const level = Math.round(bright * (SHADES - 1));
      const shade = level < 2 ? 0 : level;
      const before = shades[index]!;
      if (shade === before) continue;
      shades[index] = shade;
      const left = (x - 0.5) * CELL.width;
      const top = (y - 0.5) * CELL.height;
      if (before !== 0) ctx.clearRect(left, top, CELL.width, CELL.height);
      if (shade === 0) continue;
      ctx.drawImage(
        letters,
        shade * CELL.width * scale,
        0,
        CELL.width * scale,
        CELL.height * scale,
        left,
        top,
        CELL.width,
        CELL.height,
      );
    }
  };

  const drawVictim = ({ picture, pieces, tile, cut, age, whole }: Victim) => {
    const { ctx } = stage;
    const appear = Math.min(1, age / (HANG * 0.7));
    const glow = heat(0.75, stage.dark);
    ctx.imageSmoothingEnabled = false;
    if (age < HANG) {
      ctx.globalAlpha = appear;
      ctx.drawImage(picture, whole.x, whole.y, whole.width, whole.height);
      ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = true;
      return;
    }
    for (const { x, y, vx, vy, sx, sy } of pieces) {
      const r = Math.hypot(x, y) / shadow;
      const near = Math.min(1, Math.max(0, (r - 1) / 2.4));
      const rate = Math.hypot(vx, vy) || 1;
      // [cheesecake] fast pieces are drawn longer along their way, thinner across it
      const long = near < 1 ? 1 + (1 - near) * 2.2 : 1;
      const wide = tile * (0.45 + 0.55 * near);
      const w = wide * (1 + (long - 1) * Math.abs(vx / rate)) + 0.4;
      const h = wide * (1 + (long - 1) * Math.abs(vy / rate)) + 0.4;
      ctx.globalAlpha = appear;
      ctx.drawImage(picture, sx, sy, cut, cut, x - w / 2, y - h / 2, w, h);
      if (near < 0.9) {
        ctx.globalAlpha = (1 - near) * 0.75;
        ctx.fillStyle = glow;
        ctx.fillRect(x - w / 2, y - h / 2, w, h);
      }
    }
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
  };

  return {
    resize,
    recolor() {
      letters = drawLetters(stage.dark, scale);
      diskAt = -1;
    },
    rate: () =>
      victims.length > 0 || Math.abs(size - 1) > 0.004 || flash > 0.02 ? BUSY_RATE : CALM_RATE,
    press() {
      flash = 1;
      speed -= 0.9;
    },
    feed(x, y) {
      if (stage.still) return;
      const planet = planetNext;
      planetNext = !planet;
      if (planet) drop(null, x, y);
      else {
        void readCopied().then((copied) => {
          if (!stopped) drop(copied, x, y);
        });
      }
    },
    stop() {
      stopped = true;
    },
    frame(dt, time) {
      now = time;
      const { ctx, width, height, dark } = stage;
      let eaten = 0;
      for (const victim of victims) eaten += fall(victim, dt, shadow * 0.94);
      victims = victims.filter(({ pieces }) => pieces.length > 0);
      speed += eaten * 0.0022;
      flash = Math.min(1.1, flash * Math.exp(-2.2 * dt) + eaten * 0.004);
      for (let i = 0; i < 4; i += 1) {
        speed += ((1 - size) * 34 - speed * 4.2) * (dt / 4);
        size = Math.min(1.22, Math.max(0.72, size + speed * (dt / 4)));
      }

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = dark ? "#fff" : "#40352c";
      for (const { x, y, from } of stars) {
        ctx.globalAlpha = 0.2 + 0.18 * Math.sin(time * 0.6 + from);
        ctx.fillRect(x, y, 1.5, 1.5);
      }
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(middle.x, middle.y);
      ctx.scale(size, size);
      // [cheesecake] dark ink on light paper: there the shadow is simply the empty middle
      if (dark) {
        ctx.fillStyle = "#000";
        ctx.beginPath();
        ctx.arc(0, 0, shadow, 0, 6.3);
        ctx.fill();
      }
      if (diskAt < 0 || time - diskAt > 0.9 / CALM_RATE) {
        const fresh = diskAt < 0;
        diskAt = time;
        drawDisk(fresh);
      }
      const wide = disk.width / scale;
      const high = disk.height / scale;
      ctx.drawImage(disk, -wide / 2, -high / 2, wide, high);
      for (const victim of victims) drawVictim(victim);
      ctx.restore();
    },
  };
};
