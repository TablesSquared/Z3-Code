/** Pictures the user picks in Settings, made into moving mascots for the two song games. */
import * as Predicate from "effect/Predicate";
import { create } from "zustand";

import { openScratch, readText, writeText, type FolderTarget } from "../wallpaper/folderWallpapers";
import { SHEETS, timingOf, type Sheet, type SheetName, type Sheets } from "./sheets";
import type { SongGame } from "./store";

export const MOODS = ["idle", "miss", "combo", "clear", "fail"] as const;
export type Mood = (typeof MOODS)[number];

export interface Mascot {
  /** Small copies of the pictures, as data URLs. */
  readonly pictures: Readonly<Partial<Record<Mood, string>>>;
  /** Empties a plain background around the figure. */
  readonly cut: boolean;
}
export const NO_MASCOT: Mascot = { pictures: {}, cut: true };

interface MascotsState {
  readonly mascots: Readonly<Record<SongGame, Mascot>>;
  readonly sheets: Readonly<Record<SongGame, Sheets>>;
}
export const useMascots = create<MascotsState>(() => ({
  mascots: { taiko: NO_MASCOT, chunithm: NO_MASCOT },
  sheets: { taiko: {}, chunithm: {} },
}));

const fileOf = (game: SongGame) => `drum-game/mascots/${game}.json`;
/** Longest side of a kept copy. */
const KEPT = 320;
const FRAME = { w: 208, h: 224 } as const;
/** How far a color may be from the corner's and still count as background. */
const TOLERANCE = 24;

/** What a mascot file holds. Anything odd is left out. */
export function readMascot(contents: string | null): Mascot {
  try {
    const json: unknown = JSON.parse(contents ?? "{}");
    if (!Predicate.isObject(json)) return NO_MASCOT;
    const { pictures, cut } = json as Record<string, unknown>;
    const from = Predicate.isObject(pictures) ? (pictures as Record<string, unknown>) : {};
    return {
      cut: cut !== false,
      pictures: Object.fromEntries(
        MOODS.flatMap((mood) => {
          const url = from[mood];
          return typeof url === "string" && /^data:image\/(?:webp|png);base64,/.test(url)
            ? [[mood, url]]
            : [];
        }),
      ),
    };
  } catch {
    return NO_MASCOT;
  }
}

interface Pixels {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

/** Empties what touches the edge and has a corner's color. Leaves see-through pictures alone. */
export function cutBackground({ data, width, height }: Pixels): void {
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 128) return;
  const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((at) => [
    data[at * 4]!,
    data[at * 4 + 1]!,
    data[at * 4 + 2]!,
  ]);
  const plain = (at: number) =>
    corners.some((corner) =>
      corner.every((value, i) => Math.abs(value - data[at * 4 + i]!) <= TOLERANCE),
    );
  const seen = new Uint8Array(width * height);
  const found: number[] = [];
  const visit = (at: number) => {
    if (seen[at] === 1) return;
    seen[at] = 1;
    if (plain(at)) found.push(at);
  };
  for (let x = 0; x < width; x += 1) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  for (let i = 0; i < found.length; i += 1) {
    const at = found[i]!;
    const x = at % width;
    if (x > 0) visit(at - 1);
    if (x < width - 1) visit(at + 1);
    if (at >= width) visit(at - width);
    if (at < width * (height - 1)) visit(at + width);
  }
  // [cheesecake] nearly all gone: it was no background
  if (found.length > width * height * 0.98) return;
  for (const at of found) data[at * 4 + 3] = 0;
}

/** The smallest box around what can be seen. */
export function boundsOf({ data, width, height }: Pixels) {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3]! < 64) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

/** The figure in a picture, without the empty edge around it. */
export async function figureOf(url: string, cut: boolean): Promise<OffscreenCanvas | null> {
  // [cheesecake] the app's content policy blocks fetch on data URLs
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const { width, height } = bitmap;
  const whole = new OffscreenCanvas(width, height);
  const context = whole.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const pixels = context.getImageData(0, 0, width, height);
  if (cut) cutBackground(pixels);
  const box = boundsOf(pixels);
  if (box === null) return null;
  context.putImageData(pixels, 0, 0);
  const figure = new OffscreenCanvas(box.w, box.h);
  figure.getContext("2d")!.drawImage(whole, -box.x, -box.y);
  return figure;
}

interface Pose {
  readonly wide?: number;
  readonly tall?: number;
  /** Sideways, the feet stay put. */
  readonly lean?: number;
  /** Off the ground, in frame heights. */
  readonly lift?: number;
  readonly turn?: number;
}
interface Act {
  readonly mood: Mood;
  readonly frames: number;
  readonly beats?: number;
  readonly pose: (t: number) => Pose;
  /** Over a borrowed picture only: one picked for the mood shows it itself. */
  readonly tint?: string;
}

const wave = (t: number) => Math.sin(t * Math.PI * 2);
const lunge =
  (side: number) =>
  (t: number): Pose => ({
    wide: 1.25 - 0.25 * t,
    tall: 0.76 + 0.24 * t,
    lean: side * 0.38 * (1 - t),
  });
const bounce = (t: number): Pose => ({ wide: 1 - 0.05 * wave(t), tall: 1 + 0.07 * wave(t) });

const ACTS = {
  idle: { mood: "idle", frames: 8, beats: 2, pose: bounce },
  talk: { mood: "idle", frames: 8, beats: 1, pose: bounce },
  miss: {
    mood: "miss",
    frames: 6,
    beats: 2,
    pose: (t) => ({ wide: 1.2, tall: 0.66 + 0.03 * wave(t), lean: 0.05 * wave(2 * t) }),
    tint: "rgb(210 90 80 / 0.32)",
  },
  combo: {
    mood: "combo",
    frames: 8,
    beats: 2,
    pose: (t) => {
      const hop = Math.abs(wave(t));
      return {
        wide: 1.14 - 0.26 * hop,
        tall: 0.84 + 0.36 * hop,
        lean: 0.2 * wave(t),
        lift: 0.1 * hop,
      };
    },
  },
  "hit-red": { mood: "idle", frames: 5, pose: lunge(-1) },
  "hit-blue": { mood: "idle", frames: 5, pose: lunge(1) },
  jump: {
    mood: "idle",
    frames: 8,
    pose: (t) => ({ wide: 0.8, tall: 0.8, lift: 0.2 * Math.sin(t * Math.PI), turn: 360 * t }),
  },
  clear: {
    mood: "clear",
    frames: 8,
    beats: 2,
    pose: (t) => {
      const hop = Math.abs(wave(t));
      return { wide: 1.18 - 0.3 * hop, tall: 0.8 + 0.42 * hop, lift: 0.12 * hop };
    },
  },
  fail: {
    mood: "fail",
    frames: 4,
    beats: 4,
    pose: (t) => ({ wide: 1.3, tall: 0.5 + 0.02 * wave(t), lean: 0.1 }),
    tint: "rgb(96 128 190 / 0.42)",
  },
} as const satisfies Partial<Record<SheetName, Act>>;

function frameOf(figure: OffscreenCanvas, pose: Pose, tint: string | undefined): ImageBitmap {
  const { wide = 1, tall = 1, lean = 0, lift = 0, turn = 0 } = pose;
  const { w, h } = FRAME;
  const canvas = new OffscreenCanvas(w, h);
  const context = canvas.getContext("2d")!;
  // room for the widest and the tallest pose
  const fit = Math.min((w * 0.74) / figure.width, (h * 0.72) / figure.height);
  const size = [figure.width * fit * wide, figure.height * fit * tall] as const;
  context.imageSmoothingQuality = "high";
  context.translate(w / 2, h - lift * h);
  if (turn !== 0) {
    context.translate(0, -size[1] / 2);
    context.rotate((turn * Math.PI) / 180);
    context.translate(0, size[1] / 2);
  }
  context.transform(1, 0, -lean, 1, 0, 0);
  context.drawImage(figure, -size[0] / 2, -size[1], size[0], size[1]);
  if (tint !== undefined) {
    context.resetTransform();
    context.globalCompositeOperation = "source-atop";
    context.fillStyle = tint;
    context.fillRect(0, 0, w, h);
  }
  return canvas.transferToImageBitmap();
}

/** Stretches the pictures into every move. A mood without a picture borrows the usual one. */
async function moving({ pictures, cut }: Mascot): Promise<Sheets> {
  const figures = new Map<Mood, OffscreenCanvas>();
  await Promise.all(
    MOODS.map(async (mood) => {
      const url = pictures[mood];
      const figure = url === undefined ? null : await figureOf(url, cut).catch(() => null);
      if (figure) figures.set(mood, figure);
    }),
  );
  const sheets: Partial<Record<SheetName, Sheet>> = {};
  for (const [name, act] of Object.entries(ACTS) as [keyof typeof ACTS, Act][]) {
    const picked = figures.get(act.mood);
    const figure = picked ?? figures.get("idle");
    if (!figure) continue;
    const images = Array.from({ length: act.frames }, (_, i) =>
      frameOf(
        figure,
        act.pose("ms" in SHEETS[name] ? i / (act.frames - 1) : i / act.frames),
        picked ? undefined : act.tint,
      ),
    );
    const timing = timingOf(name, act.frames, act.beats ? { beats: act.beats } : undefined);
    sheets[name] = { images, colors: {}, ...FRAME, ...timing };
  }
  return sheets;
}

/** What each file held when it was last read. */
const shown = new Map<SongGame, string>();

function show(game: SongGame, mascot: Mascot): void {
  useMascots.setState(({ mascots }) => ({ mascots: { ...mascots, [game]: mascot } }));
}

/** Reads the picked pictures, for Settings. */
export async function loadMascots(target: FolderTarget): Promise<void> {
  await Promise.all(
    (["taiko", "chunithm"] as const).map(async (game) =>
      show(game, readMascot(await readText(target, fileOf(game)))),
    ),
  );
}

/** Reads the picked pictures and makes them move, for the games. Skips what has not changed. */
export async function scanMascots(target: FolderTarget): Promise<void> {
  await Promise.all(
    (["taiko", "chunithm"] as const).map(async (game) => {
      const text = (await readText(target, fileOf(game))) ?? "";
      if (text === (shown.get(game) ?? "")) return;
      shown.set(game, text);
      const made = await moving(readMascot(text));
      if (shown.get(game) !== text) return;
      useMascots.setState(({ sheets }) => ({ sheets: { ...sheets, [game]: made } }));
    }),
  );
}

/** The folder's animations with the picked pictures over them. */
export function dress(
  game: SongGame,
  folder: { readonly sheets: Sheets; readonly lane: Sheets | null },
  picked: Readonly<Record<SongGame, Sheets>>,
): Sheets {
  const drum = { ...folder.sheets, ...picked.taiko };
  return game === "taiko" ? drum : { ...(folder.lane ?? drum), ...picked.chunithm };
}

/** A small copy of a picture file, as a data URL. */
export async function shrink(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, KEPT / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(bitmap.width * scale)),
    Math.max(1, Math.round(bitmap.height * scale)),
  );
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(reader.error ?? new Error("Not readable")));
    reader.readAsDataURL(blob);
  });
}

let saving: Promise<void> = Promise.resolve();

/** One change at a time, each on top of what the file holds now. */
export function changeMascot(
  target: FolderTarget,
  game: SongGame,
  change: (mascot: Mascot) => Mascot,
): Promise<void> {
  const next = saving.then(async () => {
    await openScratch(target);
    const mascot = change(readMascot(await readText(target, fileOf(game))));
    await writeText(target, fileOf(game), `${JSON.stringify(mascot)}\n`);
    show(game, mascot);
  });
  saving = next.catch(() => {});
  return next;
}
