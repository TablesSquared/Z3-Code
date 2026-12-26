/** The picture: a pond and its koi on a small grid, shown as pixels or as dots. */
import { GRID, type Pose } from "./logic.ts";

export type Coat = "kohaku" | "ogon" | "asagi" | "showa";

export interface Scene {
  readonly pose: Pose;
  readonly length: number;
  readonly coat: Coat;
  readonly light: boolean;
  /** A ring on the water, `t` from 0 to 1. */
  readonly ripple?: { x: number; y: number; t: number };
  readonly splashes?: readonly { x: number; y: number; t: number }[];
  readonly pellet?: { x: number; y: number };
  /** Age of the two bubbles of a failure, 0 to 1. */
  readonly bubbles?: number;
  readonly alert?: boolean;
  readonly label?: string;
}

type RGB = readonly [number, number, number];
const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const TAU = Math.PI * 2;
const MID = GRID / 2;
const RIM = 26;
const WATER = 22.4;
const WHITE = rgb("#ffffff");
const BLACK = rgb("#000000");

const THEMES = {
  light: {
    deep: rgb("#3f8796"),
    water: rgb("#56a0ab"),
    shallow: rgb("#74b7bb"),
    stone: rgb("#bcb6ab"),
    seam: rgb("#726d66"),
  },
  dark: {
    deep: rgb("#10303f"),
    water: rgb("#184152"),
    shallow: rgb("#245668"),
    stone: rgb("#6f6c6a"),
    seam: rgb("#34322f"),
  },
};

/** A patch on the back: along the spine, across it (-1 to 1) and its two radii. */
type Patch = readonly [s: number, n: number, rs: number, rn: number, color: RGB];
interface Skin {
  readonly base: RGB;
  readonly shade: RGB;
  readonly fin: RGB;
  readonly patches: readonly Patch[];
  readonly net?: RGB;
}
const RED = rgb("#e2482a");
const PAPER = rgb("#f7f2ea");
const SKINS: Readonly<Record<Coat, Skin>> = {
  kohaku: {
    base: PAPER,
    shade: rgb("#c9bfc0"),
    fin: rgb("#f4ece6"),
    patches: [
      [0.14, 0.05, 0.085, 0.75, RED],
      [0.39, -0.3, 0.13, 1.05, RED],
      [0.64, 0.45, 0.095, 1.1, RED],
    ],
  },
  ogon: {
    base: rgb("#efb332"),
    shade: rgb("#b97c14"),
    fin: rgb("#f7d479"),
    patches: [
      [0.3, 0, 0.3, 0.22, rgb("#ffd968")],
      [0.12, 0, 0.07, 0.45, rgb("#ffd968")],
    ],
  },
  asagi: {
    base: rgb("#86a3bd"),
    shade: rgb("#55718d"),
    fin: rgb("#e8925c"),
    net: rgb("#5d7c9c"),
    patches: [
      [0.1, 0, 0.11, 0.7, rgb("#cfdbe4")],
      [0.3, 1, 0.14, 0.45, rgb("#dd7440")],
      [0.3, -1, 0.14, 0.45, rgb("#dd7440")],
      [0.62, 1, 0.1, 0.5, rgb("#dd7440")],
      [0.62, -1, 0.1, 0.5, rgb("#dd7440")],
    ],
  },
  showa: {
    base: rgb("#26252d"),
    shade: rgb("#131217"),
    fin: rgb("#d8d3cf"),
    patches: [
      [0.11, -0.15, 0.085, 0.95, PAPER],
      [0.24, 0.5, 0.09, 0.8, RED],
      [0.45, -0.4, 0.12, 0.9, PAPER],
      [0.57, 0.35, 0.09, 0.9, RED],
      [0.73, -0.2, 0.06, 1, PAPER],
    ],
  },
};

/** Half widths along the fish, as shares of its length. */
const BODY = [
  [0, 0.062],
  [0.07, 0.122],
  [0.18, 0.158],
  [0.32, 0.17],
  [0.48, 0.14],
  [0.62, 0.092],
  [0.72, 0.056],
  [0.82, 0.034],
] as const;

function widthAt(s: number): number {
  for (let i = 1; i < BODY.length; i += 1) {
    const [end, wide] = BODY[i]!;
    const [start, narrow] = BODY[i - 1]!;
    if (s <= end) return narrow + ((wide - narrow) * (s - start)) / (end - start);
  }
  return 0;
}

class Grid {
  readonly image = new ImageData(GRID, GRID);
  /** How big a dot each cell gets in the ascii style. */
  readonly weight = new Float32Array(GRID * GRID);

  put(x: number, y: number, color: RGB, alpha = 1, weight = 0): void {
    if (x < 0 || y < 0 || x >= GRID || y >= GRID) return;
    const at = (y * GRID + x) * 4;
    const data = this.image.data;
    const under = data[at + 3]! / 255;
    const out = alpha + under * (1 - alpha);
    for (let i = 0; i < 3; i += 1)
      data[at + i] = (color[i]! * alpha + data[at + i]! * under * (1 - alpha)) / out;
    data[at + 3] = out * 255;
    if (weight > 0) this.weight[y * GRID + x] = weight;
  }

  each(paint: (x: number, y: number, dx: number, dy: number, far: number) => void): void {
    for (let y = 0; y < GRID; y += 1) {
      for (let x = 0; x < GRID; x += 1) {
        const dx = x + 0.5 - MID;
        const dy = y + 0.5 - MID;
        paint(x, y, dx, dy, Math.hypot(dx, dy));
      }
    }
  }
}

const inWater = (x: number, y: number) => Math.hypot(x + 0.5 - MID, y + 0.5 - MID) < WATER;

function pond(grid: Grid, light: boolean): void {
  const theme = THEMES[light ? "light" : "dark"];
  // [cheesecake] uneven stone widths, fixed so a redraw never shuffles them
  const seams = [0, 0.52, 0.93, 1.5, 1.92, 2.5, 2.98, 3.5, 3.92, 4.5, 4.95, 5.48, 5.88, TAU];
  grid.each((x, y, dx, dy, far) => {
    if (far >= RIM) {
      // soft shadow the pond casts
      if (Math.hypot(dx - 0.4, dy - 1.4) < RIM) grid.put(x, y, BLACK, light ? 0.16 : 0.3);
      return;
    }
    if (far >= WATER) {
      const angle = (Math.atan2(dy, dx) + TAU + 0.2) % TAU;
      const i = seams.findIndex((end) => angle < end);
      const gap = Math.min(angle - seams[i - 1]!, seams[i]! - angle) * far;
      const lit = -(dx + dy) / (far * Math.SQRT2);
      const round = (far - (WATER + RIM) / 2) / ((RIM - WATER) / 2);
      let color = mix(theme.stone, i % 3 === 0 ? theme.seam : WHITE, i % 3 === 0 ? 0.12 : (i % 2) * 0.08);
      const shine = lit * 0.22 - round * lit * 0.12 - Math.max(0, Math.abs(round) - 0.45) * 0.25;
      color = shine > 0 ? mix(color, WHITE, shine) : mix(color, BLACK, -shine);
      if (gap < 0.55) color = theme.seam;
      grid.put(x, y, color, 1, 0.8);
      return;
    }
    const glow = Math.hypot(dx - 5, dy - 7);
    let color = glow < 11 ? theme.shallow : glow < 22 ? theme.water : theme.deep;
    // the dithered edge between two water tones
    if ((x + y) % 2 === 0 && Math.abs(glow - 11) < 1.2) color = theme.water;
    if ((x + y) % 2 === 0 && Math.abs(glow - 22) < 1.2) color = theme.water;
    if (Math.hypot(dx - 1.6, dy - 2.2) >= WATER) color = mix(color, BLACK, 0.3);
    grid.put(x, y, color, 1, 0.55);
  });
}

interface Bone {
  x: number;
  y: number;
  angle: number;
}

const BONES = 24;

/** Points along the spine from snout to tail tip. */
function spine(pose: Pose, length: number): Bone[] {
  const bones: Bone[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i <= BONES; i += 1) {
    const s = i / BONES;
    const angle =
      pose.heading +
      pose.curve * (s - 0.45) +
      pose.swing * s * s * Math.sin(pose.beat - s * 4.2);
    bones.push({ x, y, angle });
    x -= (Math.cos(angle) * length) / BONES;
    y -= (Math.sin(angle) * length) / BONES;
  }
  const middle = bones[Math.round(BONES * 0.45)]!;
  const shiftX = pose.x - middle.x;
  const shiftY = pose.y - middle.y;
  for (const bone of bones) {
    bone.x += shiftX;
    bone.y += shiftY;
  }
  return bones;
}

/** A point beside the spine: `back` cells behind the bone and `side` cells across. */
function beside(bone: Bone, back: number, side: number): [number, number] {
  const cos = Math.cos(bone.angle);
  const sin = Math.sin(bone.angle);
  return [bone.x - cos * back - sin * side, bone.y - sin * back + cos * side];
}

interface Fin {
  x: number;
  y: number;
  angle: number;
  long: number;
  wide: number;
}

function inFin(fin: Fin, x: number, y: number): boolean {
  const cos = Math.cos(fin.angle);
  const sin = Math.sin(fin.angle);
  const along = ((x - fin.x) * cos + (y - fin.y) * sin) / fin.long;
  const across = (-(x - fin.x) * sin + (y - fin.y) * cos) / fin.wide;
  return along * along + across * across <= 1;
}

interface Hit {
  readonly color: RGB;
  readonly alpha: number;
}

/** What the fish shows at a point, if it is there at all. */
function fishAt(bones: Bone[], fins: Fin[], length: number, skin: Skin, px: number, py: number): Hit | null {
  let best = Infinity;
  let s = 0;
  let side = 0;
  let angle = 0;
  for (let i = 0; i < BONES; i += 1) {
    const a = bones[i]!;
    const b = bones[i + 1]!;
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const t = Math.min(1, Math.max(0, ((px - a.x) * vx + (py - a.y) * vy) / (vx * vx + vy * vy)));
    const dx = px - a.x - vx * t;
    const dy = py - a.y - vy * t;
    const far = dx * dx + dy * dy;
    if (far < best) {
      best = far;
      s = (i + t) / BONES;
      side = Math.sign(vx * dy - vy * dx) || 1;
      angle = a.angle;
    }
  }
  const far = Math.sqrt(best);
  const half = widthAt(s) * length;
  if (s < 0.82 && far <= half) {
    const n = (side * far) / Math.max(half, 0.01);
    let color = skin.base;
    if (skin.net && s > 0.22 && Math.abs(n) < 0.7) {
      const scale = Math.floor(s * length) + Math.floor(side * far + 20);
      if (scale % 2 === 0) color = skin.net;
    }
    for (const [at, across, rs, rn, patch] of skin.patches) {
      // [cheesecake] a wobble keeps patch edges from looking stamped
      const wobble = Math.sin(s * 47 + n * 3) * 0.14;
      if (((s - at) / rs) ** 2 + ((n - across) / rn) ** 2 <= 1 + wobble) color = patch;
    }
    // light falls from the top left
    const outX = Math.sin(angle) * side;
    const outY = -Math.cos(angle) * side;
    const lit = -(outX + outY) * Math.SQRT1_2 * Math.abs(n);
    if (lit < -0.42) color = mix(color, skin.shade, 0.7);
    else if (lit > 0.55) color = mix(color, WHITE, 0.3);
    else if (s > 0.32 && s < 0.6 && far < 0.55) color = mix(color, skin.shade, 0.35);
    return { color, alpha: 1 };
  }
  // tail: a forked fan that follows the end of the spine
  if (s >= 0.76 && s < 0.999) {
    const open = (s - 0.76) / 0.24;
    const spread = length * (0.035 + 0.155 * Math.sqrt(open));
    const fork = length * Math.max(0, open - 0.55) * 0.2;
    if (far <= spread && far >= fork) {
      const ray = far > spread * 0.55 && open > 0.3;
      return { color: ray ? mix(skin.fin, skin.shade, 0.25) : skin.fin, alpha: ray ? 0.78 : 0.95 };
    }
  }
  for (const fin of fins) {
    if (inFin(fin, px, py)) return { color: skin.fin, alpha: 0.82 };
  }
  return null;
}

function koi(grid: Grid, scene: Scene): void {
  const { pose } = scene;
  const skin = SKINS[scene.coat];
  const length = scene.length * (1 + 0.14 * pose.lift - 0.14 * pose.sink);
  const bones = spine(pose, length);
  const stroke = Math.sin(pose.beat) * pose.swing * 0.35;
  const fins: Fin[] = [];
  for (const [at, out, long, wide, sweep] of [
    [0.27, 0.205, 0.128, 0.062, 0.75],
    [0.58, 0.095, 0.065, 0.032, 0.5],
  ] as const) {
    const bone = bones[Math.round(at * BONES)]!;
    for (const side of [-1, 1]) {
      const [x, y] = beside(bone, length * 0.04, side * out * length);
      fins.push({
        x,
        y,
        angle: bone.angle + Math.PI - side * (sweep + stroke * side),
        long: long * length,
        wide: wide * length,
      });
    }
  }
  const water = THEMES[scene.light ? "light" : "dark"].water;
  const airborne = pose.lift > 0.15;
  const dropX = Math.round(1 + pose.lift * 5);
  const dropY = Math.round(2 + pose.lift * 11);
  const hits: (Hit | null)[] = [];
  grid.each((x, y) => {
    hits.push(fishAt(bones, fins, length, skin, x + 0.5, y + 0.5));
  });
  const at = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < GRID && y < GRID ? hits[y * GRID + x] : null;
  grid.each((x, y) => {
    if (inWater(x, y) && at(x - dropX, y - dropY)) grid.put(x, y, BLACK, airborne ? 0.16 : 0.22);
  });
  grid.each((x, y) => {
    const hit = at(x, y);
    if (!hit || (!airborne && !inWater(x, y))) return;
    let { color } = hit;
    // a darker lower edge holds the pale fish apart from pale water
    if (!at(x + 1, y + 1)) color = mix(color, skin.shade, 0.45);
    color = mix(color, water, pose.sink * 0.6);
    grid.put(x, y, color, hit.alpha, 1);
  });
  // eyes and whiskers
  const head = bones[Math.round(0.11 * BONES)]!;
  const eye = mix(rgb("#14141a"), water, pose.sink * 0.6);
  for (const side of [-1, 1]) {
    const [x, y] = beside(head, 0, side * length * 0.085);
    if (airborne || inWater(Math.floor(x), Math.floor(y)))
      grid.put(Math.floor(x), Math.floor(y), eye, 1, 1);
    // bigger eyes with a glint while it looks at the user
    if (scene.alert) {
      grid.put(Math.floor(x), Math.floor(y) - 1, eye, 1, 1);
      grid.put(Math.floor(x) - 1, Math.floor(y), eye, 1, 1);
      grid.put(Math.floor(x) - 1, Math.floor(y) - 1, WHITE, 1, 1);
    }
    const [wx, wy] = beside(bones[0]!, -length * 0.04, side * length * 0.085);
    if (inWater(Math.floor(wx), Math.floor(wy)))
      grid.put(Math.floor(wx), Math.floor(wy), skin.fin, 0.7, 0.6);
  }
}

function lilyPad(grid: Grid, light: boolean): void {
  const leaf = rgb(light ? "#5d9e4c" : "#3f7a42");
  const x0 = 13.5;
  const y0 = 40;
  grid.each((x, y) => {
    const dx = x + 0.5 - x0;
    const dy = y + 0.5 - y0;
    const far = Math.hypot(dx, dy);
    const turn = Math.atan2(dy, dx);
    if (far > 5.6 || (far > 0.8 && Math.abs(turn + 0.75) < 0.5)) {
      if (Math.hypot(dx - 1, dy - 1.6) <= 5.6 && inWater(x, y)) grid.put(x, y, BLACK, 0.2);
      return;
    }
    let color = dx + dy < -2 ? mix(leaf, WHITE, 0.16) : dx + dy > 4 ? mix(leaf, BLACK, 0.18) : leaf;
    const vein = [1.2, 2.6, 4.1].some((v) => Math.abs(Math.sin((turn - v) / 2)) * far * 2 < 0.55);
    if (vein && far < 4.2) color = mix(leaf, WHITE, 0.28);
    grid.put(x, y, color, 1, 0.95);
  });
}

function ring(grid: Grid, x0: number, y0: number, radius: number, alpha: number): void {
  grid.each((x, y) => {
    const far = Math.hypot(x + 0.5 - x0, y + 0.5 - y0);
    if (Math.abs(far - radius) < 0.6 && inWater(x, y)) grid.put(x, y, WHITE, alpha, 0.8);
  });
}

/** Draws rows of marks; a space is left alone. */
function stamp(
  grid: Grid,
  rows: readonly string[],
  left: number,
  top: number,
  inks: Readonly<Record<string, readonly [RGB, number]>>,
): void {
  rows.forEach((row, y) =>
    [...row].forEach((mark, x) => {
      const ink = inks[mark];
      if (ink) grid.put(left + x, top + y, ink[0], ink[1], 1.1);
    }),
  );
}

const BUBBLE = [" ooo ", "ow..o", "o...o", "o...o", " ooo "];
const BUBBLE_SMALL = [" oo ", "ow.o", "o..o", " oo "];

/** Pixel rows of the bubble that says the koi waits. */
const ALERT = [
  "  ooooo  ",
  " owwwwwo ",
  "owwwrwwwo",
  "owwwrwwwo",
  "owwwrwwwo",
  "owwwwwwwo",
  "owwwrwwwo",
  " owwwwwo ",
  " owoooo  ",
  " oo      ",
];

/** Rings on the water, under the fish so they never cross its face. */
function ripples(grid: Grid, { ripple }: Scene): void {
  if (!ripple) return;
  const { x, y, t } = ripple;
  ring(grid, x, y, 5 + t * 14, 0.6 * (1 - t));
  if (t > 0.25) ring(grid, x, y, 5 + (t - 0.25) * 14, 0.35 * (1 - t));
}

function effects(grid: Grid, scene: Scene): void {
  for (const { x, y, t } of scene.splashes ?? []) {
    ring(grid, x, y, 2 + t * 9, 0.75 * (1 - t));
    for (let i = 0; i < 7; i += 1) {
      const angle = (i * TAU) / 7 + 0.4;
      const reach = 2 + t * (6 + (i % 3) * 2);
      const px = Math.floor(x + Math.cos(angle) * reach);
      const py = Math.floor(y + Math.sin(angle) * reach * 0.6 - Math.sin(Math.PI * t) * (4 + (i % 2) * 3));
      grid.put(px, py, rgb("#e8fbff"), 1 - t * 0.5, 0.9);
      if (t < 0.5 && i % 2 === 0) grid.put(px, py + 1, rgb("#bfe6ee"), 0.8, 0.7);
    }
  }
  if (scene.pellet) {
    const { x, y } = scene.pellet;
    stamp(grid, ["wo", "oo"], Math.floor(x), Math.floor(y), {
      o: [rgb("#8a5a2b"), 1],
      w: [rgb("#d9a55c"), 1],
    });
  }
  if (scene.bubbles !== undefined) {
    const age = scene.bubbles;
    for (const [late, dx, rows] of [
      [0, 3, BUBBLE],
      [0.22, -1, BUBBLE_SMALL],
    ] as const) {
      const t = (age - late) / (1 - late);
      if (t <= 0 || t >= 0.95) continue;
      stamp(grid, rows, Math.floor(scene.pose.x + 3 + dx), Math.floor(scene.pose.y - 4 - t * 13), {
        o: [WHITE, 0.85],
        ".": [WHITE, 0.22],
        w: [WHITE, 1],
      });
    }
  }
  if (scene.alert) {
    stamp(grid, ALERT, 38, 29, { o: [rgb("#3a3540"), 1], w: [WHITE, 1], r: [RED, 1] });
  }
}

/** Keeps the canvas and the still water, and draws a scene on it. */
export class Painter {
  private readonly small = document.createElement("canvas");
  private still: { light: boolean; grid: Grid } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.small.width = GRID;
    this.small.height = GRID;
  }

  paint(scene: Scene, style: "ascii" | "blocks", width: number, height: number, ratio: number): void {
    const wide = Math.round(width * ratio);
    const high = Math.round(height * ratio);
    if (wide < 1 || high < 1) return;
    if (this.canvas.width !== wide) this.canvas.width = wide;
    if (this.canvas.height !== high) this.canvas.height = high;
    if (this.still?.light !== scene.light) {
      const grid = new Grid();
      pond(grid, scene.light);
      this.still = { light: scene.light, grid };
    }
    const grid = new Grid();
    grid.image.data.set(this.still.grid.image.data);
    grid.weight.set(this.still.grid.weight);
    const airborne = scene.pose.lift > 0.15;
    if (airborne) lilyPad(grid, scene.light);
    ripples(grid, scene);
    koi(grid, scene);
    if (!airborne) lilyPad(grid, scene.light);
    effects(grid, scene);

    const c = this.canvas.getContext("2d")!;
    c.clearRect(0, 0, wide, high);
    const side = Math.min(wide, high);
    const left = Math.round((wide - side) / 2);
    const top = Math.round((high - side) / 2);
    if (style === "blocks") {
      this.small.getContext("2d")!.putImageData(grid.image, 0, 0);
      c.imageSmoothingEnabled = false;
      c.drawImage(this.small, left, top, side, side);
    } else {
      this.dots(c, grid, left, top, side / GRID);
    }
    if (scene.label !== undefined) this.label(c, scene.label, scene.light, left, top, side / 112);
  }

  private dots(c: CanvasRenderingContext2D, grid: Grid, left: number, top: number, cell: number) {
    const data = grid.image.data;
    for (let i = 0; i < GRID * GRID; i += 1) {
      const alpha = data[i * 4 + 3]! / 255;
      if (alpha === 0) continue;
      const x = left + ((i % GRID) + 0.5) * cell;
      const y = top + (Math.floor(i / GRID) + 0.5) * cell;
      const color = `${data[i * 4]},${data[i * 4 + 1]},${data[i * 4 + 2]}`;
      const weight = grid.weight[i]!;
      // a faint ground under each dot, so light backgrounds do not wash the picture out
      c.fillStyle = `rgba(${color},${alpha * 0.58})`;
      c.fillRect(x - cell / 2, y - cell / 2, cell + 0.3, cell + 0.3);
      c.fillStyle = `rgba(${color},${alpha})`;
      c.beginPath();
      c.arc(x, y, cell * (0.3 + 0.24 * Math.min(1, weight)), 0, TAU);
      c.fill();
    }
  }

  private label(
    c: CanvasRenderingContext2D,
    text: string,
    light: boolean,
    left: number,
    top: number,
    unit: number,
  ) {
    c.font = `600 ${10 * unit}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    const wide = c.measureText(text).width + 12 * unit;
    c.fillStyle = light ? "rgb(255 255 255 / 0.94)" : "rgb(30 30 34 / 0.92)";
    c.strokeStyle = light ? "rgb(0 0 0 / 0.14)" : "rgb(255 255 255 / 0.16)";
    c.lineWidth = unit;
    c.beginPath();
    c.roundRect(left + 56 * unit - wide / 2, top + 3 * unit, wide, 16 * unit, 8 * unit);
    c.fill();
    c.stroke();
    c.fillStyle = light ? "#1d1d1f" : "#f5f5f7";
    c.fillText(text, left + 56 * unit, top + 11.5 * unit);
  }
}
