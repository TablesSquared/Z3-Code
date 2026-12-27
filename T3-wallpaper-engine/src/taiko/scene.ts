/**
 * Where everything sits for a stage size, and every sprite drawn once for it. One scene for both
 * styles: art is measured in art pixels (device pixels in ASCII, blocks of them in Blocks), and
 * lettering is drawn over it in device pixels, so names and numbers stay sharp.
 */
import {
  BALLOON,
  DON,
  INK,
  KA,
  MASCOT_BOX,
  paintDancer,
  paintDrum,
  paintFlame,
  paintFlash,
  paintMascot,
  paintNote,
  paintOrb,
  paintRing,
  POSES,
  ROLL,
  type PoseName,
} from "./art";
import {
  asciiSprite,
  blank,
  cellOf,
  digitSprites,
  dot,
  MONO,
  pixelSprite,
  textSprite,
  type Cell,
} from "./ascii";
import { buildFinale, type Finale, type Verdict } from "./finale";
import { frameAt, type Sheet, type SheetName, type Sheets } from "./sheets";
import type { TaikoStyle } from "./store";

export interface Theme {
  readonly light: boolean;
  readonly reducedMotion: boolean;
  readonly style: TaikoStyle;
  /** The user's own art, where there is any. */
  readonly sheets: Sheets;
}

export interface Labels {
  readonly good: string;
  readonly ok: string;
  readonly bad: string;
  readonly don: string;
  readonly ka: string;
  readonly bigDon: string;
  readonly bigKa: string;
  readonly clear: string;
  readonly roll: string;
  /** Shown while a song waits for smooth frames. */
  readonly ready: string;
  /** Shown when a song passes its best score so far. */
  readonly record: string;
  /** What the end of a chart says. */
  readonly verdict: Readonly<Record<Verdict, string>>;
  readonly combo: (count: number) => string;
  readonly mapper: (name: string) => string;
  readonly volume: (percent: number) => string;
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The sheets that take the mascot's place. */
const MASCOT_SHEETS = [
  "idle",
  "talk",
  "combo",
  "hit-red",
  "hit-blue",
  "miss",
  "jump",
  "clear",
  "fail",
] as const satisfies readonly SheetName[];

const MASCOT_COLUMNS = 52;
const MASCOT_ROWS = 28;
const HEADER = 42;
const LABELS = 17;
const LIGHT_CREDIT = "#7a4a12";
/** Room for the buttons over the top right corner. */
export const CORNER = 258;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function computeLayout(width: number, height: number, dpr: number, style: TaikoStyle) {
  // [cheesecake] device pixels per art pixel: blocks of about 3 CSS px, whole so they stay square
  const f = style === "blocks" ? Math.max(2, Math.round(clamp(width / 380, 2, 3.2) * dpr)) : 1;
  const k = dpr / f;
  const space = height - HEADER - 4;
  const mascotCell = clamp(Math.floor(Math.min(space / MASCOT_ROWS, (width * 0.31) / 29)), 5, 10);
  const cell = cellOf(mascotCell * dpr);
  const mascotW = (MASCOT_COLUMNS * cell.w) / dpr;
  const mascotH = (MASCOT_ROWS * cell.h) / dpr;
  const laneX = mascotW + 8;
  const laneW = width - laneX - 10;
  // [cheesecake] tied to the lane's length, so notes a quarter beat apart do not overlap
  const laneH = Math.round(clamp(Math.min(space * 0.36, laneW * 0.13), 52, 136));
  const gaugeH = 18;
  const block = gaugeH + 6 + laneH + LABELS;
  const under = clamp(space - block, 0, 120);
  const top = HEADER + Math.max(0, (space - block - under) / 2);
  const laneY = top + gaugeH + 6;
  const center = laneY + laneH / 2;
  const note = laneH * 0.56;
  const big = laneH * 0.9;
  const ringX = laneX + laneH + big / 2 + 6;
  // [cheesecake] a quarter beat at SliderMultiplier 1.4 is one note wide, up to four beats on screen
  const beats = clamp((laneX + laneW - ringX) / (note * 4), 2, 4);
  const px = (value: number) => Math.round(value * k);
  const box = (x: number, y: number, w: number, h: number): Box => ({
    x: px(x),
    y: px(y),
    w: px(w),
    h: px(h),
  });
  // [cheesecake] 50 whole segments, ending where the orb still fits inside the lane
  const orb = px(gaugeH + 14) + 2;
  const gaugeW = Math.max(2, Math.floor((px(laneW) - orb) / 50)) * 50;
  return {
    dpr,
    k,
    f,
    width: px(width),
    height: px(height),
    inkWidth: Math.round(width * dpr),
    inkHeight: Math.round(height * dpr),
    cell,
    mascot: box(
      2,
      clamp(center - mascotH * 0.55, 4, Math.max(4, height - mascotH - 2)),
      mascotW,
      mascotH,
    ),
    lane: box(laneX, laneY, laneW, laneH),
    gauge: { x: px(laneX) + px(laneW) - orb - gaugeW, y: px(top), w: gaugeW, h: px(gaugeH) },
    under: box(laneX, laneY + laneH + LABELS, laneW, height - (laneY + laneH + LABELS)),
    labelY: px(laneY + laneH + LABELS / 2),
    drum: px(laneH),
    ringX: px(ringX),
    /** Time the ring takes to cross the lane, times scroll. */
    crossing: beats * 1.4 * 60_000,
    centerY: px(center),
    note: px(note),
    big: px(big),
    /** CSS pixels from the left edge to the free space beside the mascot. */
    menuLeft: Math.round(mascotW + 6),
  };
}

export type Layout = ReturnType<typeof computeLayout>;

const PLAIN = "#ffffff";

function eachMark(
  lines: readonly string[],
  { colors }: Sheet,
  draw: (mark: string, color: string, column: number, row: number) => void,
) {
  lines.forEach((line, row) =>
    [...line].forEach((mark, column) => {
      if (mark !== " ") draw(mark, colors[mark] ?? PLAIN, column, row);
    }),
  );
}

/** A text frame with its characters as typed, standing on the bottom of the canvas. */
function textFrame(width: number, height: number, lines: readonly string[], sheet: Sheet) {
  const canvas = blank(width, height);
  const context = canvas.getContext("2d")!;
  const scale = Math.min(canvas.width / sheet.w, canvas.height / sheet.h);
  const left = (canvas.width - sheet.w * scale) / 2;
  const top = canvas.height - sheet.h * scale;
  context.font = `700 ${scale * 1.8}px ${MONO}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  // [cheesecake] a dim plate of its own color behind each mark, so it reads over the scene
  const plate = (color: string, alpha: number) =>
    eachMark(lines, sheet, (_, own, column, row) => {
      context.globalAlpha = alpha;
      context.fillStyle = color || own;
      context.fillRect(left + column * scale, top + row * 2 * scale, scale * 1.05, scale * 2.05);
    });
  plate("#0e0a18", 1);
  plate("", 0.75);
  context.globalAlpha = 1;
  eachMark(lines, sheet, (mark, color, column, row) => {
    context.fillStyle = color;
    context.fillText(mark, left + (column + 0.5) * scale, top + (row * 2 + 1) * scale);
  });
  return canvas;
}

/** One frame of a sheet, whole and undistorted, standing on the bottom of a `w` × `h` box. */
function paintFrame(
  context: CanvasRenderingContext2D,
  sheet: Sheet,
  frame: number,
  w: number,
  h: number,
) {
  const image = sheet.images[frame];
  if (!image) return;
  const scale = Math.min(w / sheet.w, h / sheet.h);
  if (!("width" in image)) {
    const left = (w - sheet.w * scale) / 2;
    const top = h - sheet.h * scale;
    eachMark(image, sheet, (_, color, column, row) => {
      context.fillStyle = color;
      // a little over, so blocks have no seams
      context.fillRect(left + column * scale, top + row * 2 * scale, scale * 1.05, scale * 2.05);
    });
    return;
  }
  const width = image.width * scale;
  const height = image.height * scale;
  // small art stays hard-edged when it is drawn larger
  context.imageSmoothingEnabled = context.getTransform().a * scale < 1;
  context.drawImage(image, (w - width) / 2, h - height, width, height);
}

/** A long roll body, or its rounded end, in a box 100 tall. */
function paintRoll(context: CanvasRenderingContext2D, width: number, end: boolean) {
  const right = end ? width - 60 : width + 20;
  context.beginPath();
  context.moveTo(-20, 8);
  context.lineTo(right, 8);
  if (end) context.quadraticCurveTo(width + 15, 50, right, 92);
  else context.lineTo(right, 92);
  context.lineTo(-20, 92);
  context.closePath();
  context.fillStyle = ROLL;
  context.fill();
  context.fillStyle = "#ffe784";
  context.fillRect(-20, 24, right + 20, 18);
  context.lineWidth = 9;
  context.strokeStyle = INK;
  context.stroke();
}

function paintBalloon(context: CanvasRenderingContext2D) {
  context.beginPath();
  context.moveTo(2, 50);
  context.lineTo(20, 38);
  context.lineTo(20, 62);
  context.closePath();
  context.ellipse(62, 50, 46, 46, 0, 0, Math.PI * 2);
  context.fillStyle = "#ff8fb3";
  context.fill();
  context.lineWidth = 6;
  context.strokeStyle = INK;
  context.stroke();
  context.beginPath();
  context.ellipse(48, 30, 12, 8, -0.6, 0, Math.PI * 2);
  context.fillStyle = "#ffe0ea";
  context.fill();
}

/** A row of dots, `reach` of a step in radius, or of solid blocks. */
function strip(
  width: number,
  height: number,
  reach: number,
  color: string,
  step: number,
  blocks: boolean,
) {
  const canvas = blank(width, height);
  const context = canvas.getContext("2d")!;
  const gap = Math.max(1, step);
  context.fillStyle = color;
  if (blocks) {
    const solid = Math.max(1, Math.round(gap * 0.66));
    for (let x = 0; x < canvas.width; x += gap) {
      context.fillRect(Math.round(x), Math.round(canvas.height * 0.25), solid, canvas.height);
    }
    return canvas;
  }
  for (let x = gap / 2; x < canvas.width; x += gap) {
    dot(context, x, canvas.height / 2, Math.min(gap, height) * reach);
  }
  return canvas;
}

/** Rings of sparks flying out from the hit ring. */
function burstFrames(size: number, inner: string, outer: string, count: number, blocks: boolean) {
  return Array.from({ length: count }, (_, frame) => {
    const canvas = blank(size, size);
    const context = canvas.getContext("2d")!;
    const reach = (size / 2) * (0.42 + (0.5 * (frame + 1)) / count);
    context.globalAlpha = 1 - (frame / count) * 0.6;
    const arm = Math.max(1, Math.round(size * 0.045));
    for (let i = 0; i < 16; i += 1) {
      const angle = (i / 16) * Math.PI * 2;
      const at = i % 2 === 0 ? reach : reach * 0.76;
      const x = size / 2 + Math.cos(angle) * at;
      const y = size / 2 + Math.sin(angle) * at;
      context.fillStyle = i % 2 === 0 ? outer : inner;
      if (!blocks) dot(context, x, y, size * (i % 2 === 0 ? 0.035 : 0.022));
      else {
        // a thin sparkle: solid squares this size read as blocks of dirt
        context.fillRect(Math.round(x), Math.round(y) - arm, 1, arm * 2 + 1);
        context.fillRect(Math.round(x) - arm, Math.round(y), arm * 2 + 1, 1);
      }
    }
    return canvas;
  });
}

export function buildSprites(layout: Layout, theme: Theme, labels: Labels) {
  const { dpr, k, note, big, lane, gauge, under, cell } = layout;
  const { light } = theme;
  const blocks = theme.style === "blocks";
  const ink = light ? "#1d1714" : "#f6f0e6";
  const halo = light ? "#fffaf0" : "#14100e";
  const fine = cellOf(clamp(lane.h / k / 16, 5, 8) * dpr);

  /** One painter, drawn as characters or as hard square pixels. */
  const sprite = (
    width: number,
    height: number,
    grid: Cell,
    boxW: number,
    boxH: number,
    paint: (context: CanvasRenderingContext2D) => void,
    rim?: string,
    onPanel = false,
  ) => {
    if (blocks) return pixelSprite(width, height, boxW, boxH, paint, light ? undefined : rim);
    // the lane stays dark in the light theme, so only what sits on the panel is drawn for light
    const style = { light: light && onPanel, ...(rim === undefined ? {} : { rim }) };
    return asciiSprite(width, height, grid, boxW, boxH, paint, style);
  };
  const art = (size: number, paint: (context: CanvasRenderingContext2D) => void) =>
    sprite(size, size, fine, 100, 100, paint);
  const { sheets } = theme;
  /** A frame of the user's: characters as typed in ASCII, everything else like our own art. */
  const ownSprite = (w: number, h: number, grid: Cell, sheet: Sheet, frame: number) => {
    const lines = sheet.images[frame];
    if (!blocks && lines && !("width" in lines)) return textFrame(w, h, lines, sheet);
    const boxW = (100 * w) / h;
    const paint = (c: CanvasRenderingContext2D) => paintFrame(c, sheet, frame, boxW, 100);
    return sprite(w, h, grid, boxW, 100, paint, undefined, true);
  };
  const head = (color: string, size: number, isBig: boolean, sheet?: Sheet) =>
    sheet ? ownSprite(size, size, fine, sheet, 0) : art(size, (c) => paintNote(c, color, isBig));

  const artOr = (
    sheet: Sheet | undefined,
    size: number,
    paint: (c: CanvasRenderingContext2D) => void,
  ) => (sheet ? ownSprite(size, size, fine, sheet, 0) : art(size, paint));
  /** The user's effect at the engine's pace of one picture every `step` milliseconds. */
  const effect = (sheet: Sheet, size: number, step: number) => {
    const frames = Array.from({ length: sheet.frames }, (_, i) =>
      ownSprite(size, size, fine, sheet, i),
    );
    return Array.from(
      { length: Math.max(1, Math.round(sheet.ms / step)) },
      (_, i) => frames[frameAt(sheet, i * step)]!,
    );
  };
  /** A word over the art, which is drawn in device pixels. */
  const word = (sheet: Sheet | undefined, text: string, size: number, color: string) => {
    if (!sheet) return textSprite(text, size * dpr, color, INK);
    const h = size * 1.8 * dpr;
    const w = Math.min(h * 5, (h * sheet.w) / sheet.h);
    const small = ownSprite(w / layout.f, h / layout.f, fine, sheet, 0);
    const canvas = blank(w, h);
    const context = canvas.getContext("2d")!;
    context.imageSmoothingEnabled = false;
    context.drawImage(small, 0, 0, canvas.width, canvas.height);
    return canvas;
  };

  const drawn = new Map<string, HTMLCanvasElement>();
  const once = (key: string, make: () => HTMLCanvasElement) => {
    const canvas = drawn.get(key) ?? make();
    drawn.set(key, canvas);
    return canvas;
  };
  const { w: standW, h: standH } = layout.mascot;
  const { w: boxW, h: boxH } = MASCOT_BOX;
  /** A pose of the built-in mascot. */
  const mascot = (name: PoseName) =>
    once(name, () => {
      const paint = (c: CanvasRenderingContext2D) => paintMascot(c, POSES[name]);
      return sprite(standW, standH, cell, boxW, boxH, paint, "#ffb590", true);
    });
  /** A frame of the user's own. */
  const own = (name: SheetName, frame: number) =>
    once(`${name}:${frame}`, () => {
      const sheet = sheets[name];
      return sheet ? ownSprite(standW, standH, cell, sheet, frame) : blank(1, 1);
    });

  const finales = new Map<Verdict, Finale>();
  const finale = (verdict: Verdict) => {
    const made =
      finales.get(verdict) ??
      buildFinale(
        { ...layout, from: layout.ringX + (layout.big >> 1) },
        { blocks, sprite, once },
        verdict,
        labels.verdict[verdict],
      );
    finales.set(verdict, made);
    return made;
  };

  const segment = Math.max(2, Math.round(gauge.w / 50));
  const gaugeStrip = (color: (index: number) => string) => {
    const canvas = blank(segment * 50, gauge.h);
    const context = canvas.getContext("2d")!;
    for (let i = 0; i < 50; i += 1) {
      // [cheesecake] segments step up in height, as the arcade's gauge does past the clear line
      const inset = i >= 40 ? 0 : Math.round(gauge.h * 0.22);
      const x = i * segment;
      context.fillStyle = "#1c1424";
      if (!blocks) context.fillRect(x, inset, segment, gauge.h - inset);
      context.fillStyle = color(i);
      if (!blocks) {
        const across = segment / 3;
        for (let y = inset + across / 2; y < gauge.h; y += across) {
          dot(context, x + across * 0.7, y, across * 0.44);
          dot(context, x + across * 1.7, y, across * 0.44);
        }
      } else {
        context.fillRect(x, inset, segment - 1, gauge.h - inset);
        context.fillStyle = "rgba(255,255,255,0.32)";
        context.fillRect(x, inset, segment - 1, Math.max(1, Math.round(gauge.h * 0.2)));
      }
    }
    return canvas;
  };

  /** The full gauge: ten strips, each one color step on, so the rainbow runs along it. */
  const rainbow = (step: number) =>
    once(`rainbow:${step}`, () => gaugeStrip((i) => `hsl(${((i - step + 10) % 10) * 36} 95% 60%)`));

  const dancerH = clamp(under.h - 16 * k, 0, 84 * k);
  const dancerSheet = sheets.dancer;
  const dancerCell = cellOf(Math.max(5 * dpr, dancerH / 14));
  const dancers =
    dancerH < 34 * k
      ? []
      : dancerSheet
        ? [
            Array.from({ length: dancerSheet.frames }, (_, i) =>
              ownSprite(dancerH, dancerH, dancerCell, dancerSheet, i),
            ),
          ]
        : ["#e8452f", "#2f8fd8", "#3fa457"].map((coat) =>
            [false, true].map((up) =>
              sprite(
                dancerH * 0.6,
                dancerH,
                dancerCell,
                60,
                100,
                (c) => paintDancer(c, coat, up),
                undefined,
                true,
              ),
            ),
          );

  const { width: stageW, height: stageH } = layout;
  /** The user's own background, if there is one. Dots sit on a dim copy of it, so the gaps are not black. */
  const background = () => {
    const own = sheets.background?.images[0];
    if (!own || !("width" in own)) return null;
    const paint = (c: CanvasRenderingContext2D) => {
      const scale = Math.max(stageW / own.width, stageH / own.height);
      const w = own.width * scale;
      const h = own.height * scale;
      c.drawImage(own, (stageW - w) / 2, (stageH - h) / 2, w, h);
    };
    if (blocks) return pixelSprite(stageW, stageH, stageW, stageH, paint);
    const canvas = blank(stageW, stageH);
    const context = canvas.getContext("2d")!;
    paint(context);
    context.fillStyle = "rgba(16,10,30,0.62)";
    context.fillRect(0, 0, stageW, stageH);
    const grid = cellOf(8 * dpr);
    const dots = asciiSprite(stageW, stageH, grid, stageW, stageH, paint, { light: false });
    context.drawImage(dots, 0, 0, stageW, stageH);
    return canvas;
  };

  const drift = blank(lane.w + 64 * k, Math.max(1, under.h));
  {
    const context = drift.getContext("2d")!;
    context.fillStyle = light ? "rgba(60,40,20,0.3)" : "rgba(255,250,220,0.2)";
    const speck = Math.max(1, Math.round(3 * k));
    const stepX = Math.max(2, 64 * k);
    for (let y = 8 * k, row = 0; y < drift.height; y += Math.max(2, 16 * k), row += 1) {
      for (let x = (row % 2) * stepX * 0.5; x < drift.width; x += stepX) {
        if (!blocks) dot(context, x, y, 2 * k);
        else context.fillRect(Math.round(x), Math.round(y), speck, speck);
      }
    }
  }

  const countCell = cellOf(clamp(lane.h / k / 10, 6, 11) * dpr);
  const countdown = ["3", "2", "1"].map((digit) =>
    sprite(
      lane.h * 1.2,
      lane.h * 1.6,
      countCell,
      75,
      100,
      (c) => {
        c.font = "900 108px Arial, sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineWidth = 9;
        c.strokeStyle = INK;
        c.strokeText(digit, 37, 56);
        c.fillStyle = "#ffd23f";
        c.fillText(digit, 37, 56);
      },
      "#fff0c0",
    ),
  );

  // lettering, drawn in device pixels over the art
  const bubble = blank(96 * dpr, 46 * dpr);
  {
    const context = bubble.getContext("2d")!;
    context.fillStyle = "#fffaf0";
    context.fillRect(6 * dpr, 6 * dpr, 84 * dpr, 30 * dpr);
    context.font = `900 ${11 * dpr}px ${MONO}`;
    context.textAlign = "center";
    context.fillStyle = "#3a2a18";
    context.fillText(".------------.", 48 * dpr, 8 * dpr);
    context.fillText("'----.  .----'", 48 * dpr, 39 * dpr);
    context.fillText("\\/", 48 * dpr, 45 * dpr);
    for (const y of [18, 28]) {
      context.fillText("|", 8 * dpr, y * dpr);
      context.fillText("|", 88 * dpr, y * dpr);
    }
  }
  const countSize = clamp(lane.h / k / 17, 4, 7) * dpr;
  const text = (value: string, size: number, color: string = ink, maxWidth?: number) =>
    textSprite(
      value,
      size * dpr,
      color,
      color === ink || color === LIGHT_CREDIT ? halo : INK,
      maxWidth,
    );
  const barW = Math.max(1, Math.round(2 * k));
  const progressW = under.w - 20 * k;

  return {
    mascot,
    own,
    /** Draws every pose ahead of the song, so no frame has to. */
    prepare: () => {
      if (!sheets.idle) for (const name of Object.keys(POSES) as PoseName[]) mascot(name);
      for (const name of MASCOT_SHEETS) {
        for (let i = 0; i < (sheets[name]?.frames ?? 0); i += 1) own(name, i);
      }
      for (let step = 0; step < 10; step += 1) rainbow(step);
      for (const verdict of ["full", "clear", "fail"] as const) finale(verdict);
    },
    finale,
    prepared: (use: (picture: HTMLCanvasElement) => void) => drawn.forEach(use),
    ready: textSprite(labels.ready, 20 * dpr, "#ffd23f", INK),
    don: head(DON, note, false, sheets["note-red"]),
    ka: head(KA, note, false, sheets["note-blue"]),
    bigDon: head(DON, big, true, sheets["note-red"]),
    bigKa: head(KA, big, true, sheets["note-blue"]),
    rollHead: head(ROLL, note, false, sheets["note-roll"]),
    bigRollHead: head(ROLL, big, true, sheets["note-roll"]),
    balloonHead: head(BALLOON, note, false, sheets["note-balloon"]),
    rollBody: [note, big].map((size) => {
      const body = (width: number, end: boolean) => {
        const boxW = (width * 100) / size;
        return sprite(width, size, fine, boxW, 100, (c) => paintRoll(c, boxW, end));
      };
      return { body: body(lane.w, false), end: body(size, true) };
    }),
    balloon: [0, 1, 2, 3, 4].map((step) => {
      const size = note * (1 + step * 0.13);
      return sprite(size * 1.1, size, fine, 110, 100, paintBalloon, "#ffd0de");
    }),
    ring: artOr(sheets.ring, Math.round(big * 1.06), paintRing),
    flash: [DON, KA].map((color) => art(Math.round(big * 1.06), (c) => paintFlash(c, color))),
    drum: (
      [
        ["none", sheets.drum],
        ["don", sheets["drum-red"] ?? sheets.drum],
        ["ka", sheets["drum-blue"] ?? sheets.drum],
      ] as const
    ).map(([lit, sheet]) => artOr(sheet, lane.h, (c) => paintDrum(c, lit))),
    flames: sheets["effect-fire"]
      ? effect(sheets["effect-fire"], big * 1.2, 90)
      : [0, 1, 2, 3].map((frame) =>
          sprite(big * 1.1, big * 1.2, fine, 100, 110, (c) => paintFlame(c, frame)),
        ),
    orb: [false, true].map((lit) => art(gauge.h + 14 * k, (c) => paintOrb(c, lit))),
    dancers,
    drift,
    background,
    countdown,
    goodBurst: sheets["effect-good"]
      ? effect(sheets["effect-good"], Math.round(big * 2), 45)
      : burstFrames(Math.round(big * 2), "#fff6c2", "#ffc61a", 6, blocks),
    okBurst: sheets["effect-ok"]
      ? effect(sheets["effect-ok"], Math.round(big * 1.5), 45)
      : burstFrames(Math.round(big * 1.5), "#ffffff", "#d8d2c8", 4, blocks),
    bar: strip(barW, lane.h, 0, "#8d877f", lane.h, true),
    tick: strip(Math.max(1, 6 * k), Math.max(1, 8 * k), 0.4, "#b9b2a8", 6 * k, blocks),
    segment,
    gaugeEmpty: gaugeStrip((i) => (i >= 40 ? "#6b6238" : "#5a453c")),
    gaugeFull: gaugeStrip((i) => (i >= 40 ? "#ffd21f" : i >= 30 ? "#ff9a1f" : "#f0492f")),
    rainbow,
    glint: strip(segment * 4, gauge.h, 0.3, "#ffffff", segment, blocks),
    progress: [
      strip(progressW, 11 * k, 0.16, light ? "#b7ab9a" : "#5d554c", 8 * k, blocks),
      strip(progressW, 11 * k, 0.36, light ? "#d9622b" : "#ffb45c", 8 * k, blocks),
    ] as const,
    bubble,
    judge: {
      good: word(sheets["judge-good"], labels.good, 22, "#ffcf2e"),
      ok: word(sheets["judge-ok"], labels.ok, 20, "#f4f4f4"),
      bad: word(sheets["judge-bad"], labels.bad, 20, "#6db4ff"),
    },
    names: {
      don: textSprite(labels.don, 11 * dpr, "#fff4e8", INK),
      ka: textSprite(labels.ka, 11 * dpr, "#fff4e8", INK),
      bigDon: textSprite(labels.bigDon, 12 * dpr, "#ffd84a", INK),
      bigKa: textSprite(labels.bigKa, 12 * dpr, "#ffd84a", INK),
    },
    clearMark: textSprite(labels.clear, 10 * dpr, ink, halo),
    rollLabel: textSprite(labels.roll, 10 * dpr, "#fff4c8", INK),
    score: digitSprites({ w: Math.round(4 * dpr), h: Math.round(4 * dpr) }, ink, halo),
    combo: digitSprites(cellOf(countSize), "#fff8e8", INK),
    bigCombo: digitSprites(cellOf(countSize), "#ffd23f", INK),
    text,
  };
}

export type Sprites = ReturnType<typeof buildSprites>;

/** The parts of the play screen that never move, drawn once per song. */
export function paintBackdrop(
  layout: Layout,
  sprites: Sprites,
  theme: Theme,
  labels: Labels,
  song: { readonly title: string; readonly mapper: string },
) {
  const { dpr, k, f, lane, gauge, under } = layout;
  const blocks = theme.style === "blocks";
  const art = blank(layout.width, layout.height);
  const context = art.getContext("2d")!;
  const unit = (value: number) => Math.max(1, Math.round(value * k));
  const background = sprites.background();
  if (background) {
    context.drawImage(background, 0, 0);
    // the title and score sit on a shaded strip
    context.fillStyle = "rgba(24,12,48,0.66)";
    context.fillRect(0, 0, layout.width, Math.min(unit(HEADER - 4), gauge.y));
  }
  // lane, with its frame
  context.fillStyle = "#24202a";
  context.fillRect(lane.x, lane.y, lane.w, lane.h);
  context.fillStyle = "#3a2f36";
  context.fillRect(lane.x, lane.y, layout.drum + unit(4), lane.h);
  context.fillStyle = "#4a4350";
  context.fillRect(lane.x, lane.y + lane.h, lane.w, unit(LABELS));
  const rails = [lane.y - unit(4), lane.y + lane.h - unit(4), lane.y + lane.h + unit(LABELS - 4)];
  const divider = lane.x + layout.drum + unit(4);
  if (blocks) {
    context.fillStyle = "#c9a15a";
    for (const y of rails) context.fillRect(lane.x, y + unit(2), lane.w, unit(4));
    context.fillRect(divider, lane.y, unit(3), lane.h + unit(LABELS));
    context.fillStyle = "#f0d296";
    for (const y of rails) context.fillRect(lane.x, y + unit(2), lane.w, 1);
  } else {
    const rail = strip(lane.w, unit(8), 0.36, "#c9a15a", unit(6), false);
    for (const y of rails) context.drawImage(rail, lane.x, y);
    context.fillStyle = "#c9a15a";
    for (let y = lane.y + unit(6); y < lane.y + lane.h + unit(LABELS); y += unit(8)) {
      dot(context, divider, y, unit(2));
      dot(context, lane.x + lane.w - unit(2), y, unit(2));
    }
  }
  context.drawImage(sprites.gaugeEmpty, gauge.x, gauge.y);
  context.drawImage(sprites.progress[0], under.x + unit(10), layout.height - unit(14));

  const room = layout.inkWidth - (CORNER + 150) * dpr;
  const clear = sprites.clearMark;
  // the panel is pale in the light theme, a background's strip is always dark
  const [title, credit] =
    theme.light && !background ? ["#1d1714", LIGHT_CREDIT] : ["#ffffff", "#ffe9b8"];
  return {
    art,
    lettering: [
      [sprites.text(song.title, 15, title, room), 4 * dpr, 2 * dpr],
      ...(song.mapper === ""
        ? []
        : ([
            [sprites.text(labels.mapper(song.mapper), 10, credit, room), 4 * dpr, 23 * dpr],
          ] as const)),
      [clear, (gauge.x + sprites.segment * 40) * f, gauge.y * f - clear.height + 3 * dpr],
    ] as const,
  };
}

export type Backdrop = ReturnType<typeof paintBackdrop>;
