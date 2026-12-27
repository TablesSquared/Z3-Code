/** The floor of the lane game in perspective, and every sprite on it. All art is original. */
import { INK } from "../art";
import { asciiSprite, blank, cellOf, digitSprites, dot, pixelSprite, textSprite } from "../ascii";
import type { Labels, Theme } from "../scene";
import type { GroundChart } from "./chart";
import { nameOf, type PlayKey } from "./keys";
import { CELLS } from "./spread";

/** How much smaller things are at the far end: 1 / (1 + DEPTH). */
const DEPTH = 4;
const HEADER = 36;
/** Sizes each note is drawn in ahead of the song; a frame takes the next larger one. */
const SIZES = 14;
export const SPARK_FRAMES = 6;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** All in device pixels. Depth runs from 0 at the line to 1 at the far end. */
export function measure(width: number, height: number, dpr: number, rows: number) {
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  const lineY = Math.round(h - (clamp(height * 0.13, 30, 56) + (rows - 1) * 13) * dpr);
  const top = HEADER * dpr;
  const vanish = top - (lineY - top) / DEPTH;
  const cell = Math.min((w * 0.94) / CELLS, 44 * dpr, ((lineY - top) * 2.7) / CELLS);
  const middle = w / 2;
  const sizeAt = (depth: number) => 1 / (1 + DEPTH * depth);
  return {
    dpr,
    w,
    h,
    cell,
    lineY,
    noteH: clamp(cell * 0.7, 14 * dpr, 24 * dpr),
    sizeAt,
    y: (size: number) => vanish + (lineY - vanish) * size,
    /** `at` counts cells from the left edge of the floor. */
    x: (at: number, size: number) => middle + (at - CELLS / 2) * cell * size,
  };
}

export type Ground = ReturnType<typeof measure>;
type C = CanvasRenderingContext2D;

const NOTES = {
  tap: ["#ff8a9a", "#ff2f55", "#a30f30"],
  gold: ["#fff3b0", "#ffc928", "#b87400"],
  hold: ["#ffd9a0", "#ff9420", "#a84e00"],
  slide: ["#b8ecff", "#28a8ff", "#0b4fa8"],
} as const;
export type NoteLook = keyof typeof NOTES;
export const BODY: Record<"hold" | "slide", string> = { hold: "#ff9420", slide: "#28a8ff" };

/** A flat bar with a bright stripe, 24 high. Its two ends serve for a bar of any length. */
function paintBar(c: C, [light, base, dark]: readonly [string, string, string], long: number) {
  c.fillStyle = INK;
  c.beginPath();
  c.roundRect(1, 1, long - 2, 22, 7);
  c.fill();
  const fill = c.createLinearGradient(0, 3, 0, 21);
  fill.addColorStop(0, light);
  fill.addColorStop(0.45, base);
  fill.addColorStop(1, dark);
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(4, 4, long - 8, 16, 5);
  c.fill();
  c.fillStyle = "#ffffff";
  c.fillRect(13, 10, long - 26, 4);
}

/** Two chevrons in a 100 × 70 box: green ones point up, red ones down. */
function paintArrow(c: C, down: boolean) {
  if (down) {
    c.translate(0, 70);
    c.scale(1, -1);
  }
  c.lineJoin = "round";
  for (const [color, width] of [
    [INK, 22],
    [down ? "#ff5a6e" : "#3ddc6a", 13],
    [down ? "#ffdfe3" : "#d8ffe0", 4],
  ] as const) {
    c.strokeStyle = color;
    c.lineWidth = width;
    for (const y of [12, 38]) {
      c.beginPath();
      c.moveTo(14, y + 22);
      c.lineTo(50, y);
      c.lineTo(86, y + 22);
      c.stroke();
    }
  }
}

function paintSpark(c: C, step: number, color: string) {
  const t = (step + 1) / SPARK_FRAMES;
  c.lineCap = "round";
  c.strokeStyle = color;
  c.lineWidth = 4 * (1 - t) + 1;
  for (let i = 0; i < 9; i += 1) {
    const angle = Math.PI + (i / 8) * Math.PI;
    const from = 16 + 26 * t;
    const to = from + 9 * (1 - t) + 2;
    c.beginPath();
    c.moveTo(50 + Math.cos(angle) * from, 56 + Math.sin(angle) * from);
    c.lineTo(50 + Math.cos(angle) * to, 56 + Math.sin(angle) * to);
    c.stroke();
  }
}

/** Traces the part of the floor between two cell edges and two sizes. */
export function slab(c: C, ground: Ground, left: number, right: number, far: number, near: number) {
  c.beginPath();
  c.moveTo(ground.x(left, far), ground.y(far));
  c.lineTo(ground.x(right, far), ground.y(far));
  c.lineTo(ground.x(right, near), ground.y(near));
  c.lineTo(ground.x(left, near), ground.y(near));
  c.closePath();
}

export function buildGround(
  ground: Ground,
  { light, style }: Theme,
  labels: Labels,
  chart: GroundChart,
  keys: readonly PlayKey[],
) {
  const { dpr, w, h, cell: cellW, noteH, lineY, sizeAt, x, y } = ground;
  const ink = light ? "#1d1714" : "#fff6e6";
  const quietInk = light ? "#4b4a6a" : "#c4c2e2";
  const halo = light ? "#ffffff" : INK;
  const text = (value: string, size: number, color = ink, maxWidth?: number) =>
    textSprite(
      value,
      size * dpr,
      color,
      color === ink || color === quietInk ? halo : INK,
      maxWidth,
    );
  const sprite = (
    width: number,
    height: number,
    boxW: number,
    boxH: number,
    paint: (c: C) => void,
  ) => {
    if (style === "blocks") {
      const block = Math.max(2, Math.round(2 * dpr));
      return pixelSprite(width / block, height / block, boxW, boxH, paint);
    }
    // smaller dots far away, so the shape stays readable
    const cell = cellOf(clamp(height / 4, 5, 8 * dpr));
    return asciiSprite(width, height, cell, boxW, boxH, paint, { light });
  };
  /** Smallest first, evenly from the far end to a little nearer than the line. */
  const inSizes = (
    width: number,
    height: number,
    boxW: number,
    boxH: number,
    paint: (c: C) => void,
  ) =>
    Array.from({ length: SIZES }, (_, i) => {
      const size = sizeAt(1) + ((1.1 - sizeAt(1)) * (i + 1)) / SIZES;
      return sprite(width * size, height * size, boxW, boxH, paint);
    });

  const near = (h - y(0)) / (lineY - y(0));
  const far = sizeAt(1);
  const floor = blank(w, h);
  {
    const c = floor.getContext("2d")!;
    const fill = c.createLinearGradient(0, y(far), 0, h);
    fill.addColorStop(0, light ? "rgba(214,220,244,0.55)" : "rgba(16,18,40,0.55)");
    fill.addColorStop(1, light ? "#eef1fb" : "#12142b");
    slab(c, ground, 0, CELLS, far, near);
    c.fillStyle = fill;
    c.fill();
    for (let i = 0; i < CELLS; i += 8) {
      slab(c, ground, i, i + 4, far, near);
      c.fillStyle = light ? "rgba(60,80,180,0.07)" : "rgba(130,150,255,0.07)";
      c.fill();
    }
    const quiet = light ? "#8d97c4" : "#4d5794";
    for (let i = 0; i <= CELLS; i += 1) {
      const edge = i === 0 || i === CELLS;
      const fourth = i % 4 === 0;
      c.globalAlpha = fourth ? 1 : 0.45;
      c.fillStyle = c.strokeStyle = edge ? "#8a6cff" : quiet;
      if (style === "blocks") {
        c.lineWidth = (edge ? 4 : fourth ? 1.8 : 1) * dpr;
        c.beginPath();
        c.moveTo(x(i, far), y(far));
        c.lineTo(x(i, near), y(near));
        c.stroke();
        continue;
      }
      for (let size = far; size < near; size += (9 * dpr * size) / (lineY - y(0))) {
        dot(c, x(i, size), y(size), (edge ? 2.6 : fourth ? 1.4 : 0.9) * dpr * size);
      }
    }
    c.globalAlpha = 1;
    // where notes are hit
    c.fillStyle = light ? "rgba(40,30,90,0.16)" : "rgba(255,255,255,0.14)";
    c.fillRect(x(0, 1), lineY - noteH / 2, cellW * CELLS, noteH);
    c.fillStyle = light ? "#5b3fd6" : "#c9bcff";
    c.fillRect(x(0, 1), lineY - dpr, cellW * CELLS, 2 * dpr);
    const top = lineY + noteH / 2;
    const rows = keys.at(-1)!.row + 1;
    const room = (h - top) / rows;
    for (const [at, key] of keys.entries()) {
      const middle = top + (key.row + 0.5) * room;
      const size = (middle - y(0)) / (lineY - y(0));
      // the stripes show which cells a key covers
      if (at % 2 === 0) {
        const upper = (top + key.row * room - y(0)) / (lineY - y(0));
        const lower = (top + (key.row + 1) * room - y(0)) / (lineY - y(0));
        slab(c, ground, key.left, key.left + key.width, upper, lower);
        c.fillStyle = light ? "rgba(91,63,214,0.12)" : "rgba(170,160,255,0.13)";
        c.fill();
      }
      const name = text(nameOf(key.code), clamp(room / dpr / 1.45, 8, 18));
      c.drawImage(
        name,
        x(key.left + key.width / 2, size) - name.width / 2,
        middle - name.height / 2,
      );
    }
    const width = Math.max(80 * dpr, w / 2 - 20 * dpr);
    const title = text(chart.title, 13, ink, width);
    c.drawImage(title, 6 * dpr, 4 * dpr);
    if (chart.mapper !== "") {
      const credit = text(labels.mapper(chart.mapper), 9, quietInk, width);
      c.drawImage(credit, 6 * dpr, 22 * dpr);
    }
  }

  const cell = (size: number) => ({ w: Math.round(size * dpr), h: Math.round(size * dpr) });
  const beam = floor.getContext("2d")!.createLinearGradient(0, y(sizeAt(0.4)), 0, lineY);
  beam.addColorStop(0, light ? "rgba(91,63,214,0)" : "rgba(160,190,255,0)");
  beam.addColorStop(1, light ? "rgba(91,63,214,0.4)" : "rgba(160,190,255,0.5)");
  const spark = (color: string) =>
    Array.from({ length: SPARK_FRAMES }, (_, step) =>
      sprite(cellW * 6, cellW * 3.8, 100, 63, (c) => paintSpark(c, step, color)),
    );
  const long = (24 * CELLS * cellW) / noteH;
  const bars = (look: NoteLook) =>
    inSizes(CELLS * cellW, noteH, long, 24, (c) => paintBar(c, NOTES[look], long));
  return {
    floor,
    text,
    beam,
    far,
    notes: { tap: bars("tap"), gold: bars("gold"), hold: bars("hold"), slide: bars("slide") },
    arrows: inSizes(cellW * 4, cellW * 2.6, 100, 70, (c) => paintArrow(c, false)),
    downArrows: inSizes(cellW * 4, cellW * 2.6, 100, 70, (c) => paintArrow(c, true)),
    /** The sprite to draw something of this size with. */
    pick: (set: readonly HTMLCanvasElement[], size: number) =>
      set[clamp(Math.ceil(((size - far) / (1.1 - far)) * SIZES) - 1, 0, SIZES - 1)]!,
    sparks: {
      good: spark(light ? "#e08a00" : "#ffe27a"),
      ok: spark(light ? "#4a78c8" : "#b8dcff"),
      air: spark("#3ddc6a"),
    },
    judge: {
      good: text(labels.good, 15, "#ffd23f"),
      ok: text(labels.ok, 15, "#9fd8ff"),
      bad: text(labels.bad, 15, "#ff7d8e"),
    },
    ready: text(labels.ready, 20, "#ffd23f"),
    clear: text(labels.clear, 9),
    combo: digitSprites(cell(clamp(ground.h / dpr / 48, 5, 11)), ink, halo),
    score: digitSprites(cell(3), ink, halo),
    bar: light ? "rgba(40,30,90,0.35)" : "rgba(255,255,255,0.3)",
    track: light ? "rgba(40,30,90,0.18)" : "rgba(255,255,255,0.16)",
  };
}

export type GroundSprites = ReturnType<typeof buildGround>;
