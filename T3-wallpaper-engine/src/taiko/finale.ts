/**
 * The end of a chart: two small Claudes run apart and pull the verdict out between them, over the
 * stage that is still running. Everything follows the song's clock, so a pause holds it.
 */
import { INK } from "./art";
import { blank, cellOf, dot, MONO, type Cell } from "./ascii";
import type { Summary } from "./judge";

export type Verdict = "full" | "clear" | "fail";

export const verdictOf = ({ fullCombo, cleared }: Summary): Verdict =>
  fullCombo ? "full" : cleared ? "clear" : "fail";

/** Rest after the last note, so its own effects are over. */
export const FINALE_REST = 700;
export const FINALE_MS = 4_400;

type C = CanvasRenderingContext2D;

const BODY = "#d77757";
const TEAR = "#7cc8ff";
const HUES = 7;
const hue = (index: number) => `hsl(${((index % HUES) * 360) / HUES} 95% 64%)`;
const COLORS = { clear: ["#ffd23f"], fail: ["#8fa3c8"] } as const;
const CONFETTI = { clear: ["#ffd23f", "#ff9a1f", "#fff6c2", "#ff6f4a"], full: [] } as const;

/** [cheesecake] one unit is one dot; the feet stand on the bottom edge */
const BOX = { w: 26, h: 22 } as const;

interface Pose {
  readonly eyes: "open" | "happy" | "shut";
  readonly left: "up" | "out" | "down";
  readonly right: "up" | "out" | "down";
  /** Which feet are off the ground. */
  readonly step: 0 | 1 | 2;
  readonly sunk?: number;
}

const POSES = {
  runA: { eyes: "open", left: "out", right: "up", step: 1 },
  runB: { eyes: "open", left: "up", right: "out", step: 2 },
  danceA: { eyes: "happy", left: "up", right: "out", step: 1 },
  danceB: { eyes: "happy", left: "out", right: "up", step: 2 },
  joyA: { eyes: "happy", left: "up", right: "up", step: 0 },
  joyB: { eyes: "happy", left: "out", right: "out", step: 0 },
  sadA: { eyes: "shut", left: "down", right: "down", step: 0 },
  sadB: { eyes: "shut", left: "down", right: "down", step: 0, sunk: 1 },
  trudgeA: { eyes: "shut", left: "down", right: "down", step: 1, sunk: 1 },
  trudgeB: { eyes: "shut", left: "down", right: "down", step: 2 },
} as const satisfies Record<string, Pose>;
type PoseName = keyof typeof POSES;

const MOVES = {
  full: { run: ["runA", "runB"], dance: ["joyA", "danceB", "joyA", "danceA"] },
  clear: { run: ["runA", "runB"], dance: ["danceA", "danceB"] },
  fail: { run: ["trudgeA", "trudgeB"], dance: ["sadA", "sadB"] },
} as const satisfies Record<Verdict, Record<string, readonly PoseName[]>>;

function paintClaude(c: C, { eyes, left, right, step, sunk = 0 }: Pose): void {
  const top = 12 + sunk;
  c.fillStyle = BODY;
  c.fillRect(7, top, 12, 20 - top);
  for (const [i, x] of [8, 10, 15, 17].entries()) {
    const lifted = step !== 0 && i % 2 === step - 1;
    c.fillRect(x, 20, 1, lifted ? 1 : 2);
  }
  for (const [arm, side] of [
    [left, -1],
    [right, 1],
  ] as const) {
    const at = (reach: number, wide: number) => (side < 0 ? 7 - reach : 19 + reach - wide);
    if (arm === "up") {
      c.fillRect(at(2, 2), top + 2, 2, 2);
      c.fillRect(at(3, 2), top - 2, 2, 4);
    } else if (arm === "out") c.fillRect(at(3, 3), top + 4, 3, 2);
    else c.fillRect(at(1, 1), top + 4, 1, 3);
  }
  c.fillStyle = INK;
  for (const x of [9, 16]) {
    if (eyes === "open") c.fillRect(x, top + 2, 1, 2);
    else if (eyes === "shut") c.fillRect(x - 1, top + 4, 3, 1);
    else {
      c.fillRect(x, top + 2, 1, 1);
      c.fillRect(x - 1, top + 3, 1, 1);
      c.fillRect(x + 1, top + 3, 1, 1);
    }
  }
}

const LETTER = { w: 76, h: 100 } as const;

function paintLetter(c: C, letter: string, color: string): void {
  c.font = `900 124px ${MONO}`;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.lineJoin = "round";
  c.lineWidth = 13;
  c.strokeStyle = INK;
  c.strokeText(letter, LETTER.w / 2, 90, LETTER.w);
  c.fillStyle = color;
  c.fillText(letter, LETTER.w / 2, 90, LETTER.w);
}

interface Room {
  readonly lane: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly drum: number;
  /** Where the hit circle ends. */
  readonly from: number;
  readonly centerY: number;
  readonly k: number;
  readonly dpr: number;
}

interface Tools {
  readonly blocks: boolean;
  readonly sprite: (
    width: number,
    height: number,
    grid: Cell,
    boxW: number,
    boxH: number,
    paint: (context: C) => void,
  ) => HTMLCanvasElement;
  /** Draws a picture the first time it is asked for. */
  readonly once: (key: string, make: () => HTMLCanvasElement) => HTMLCanvasElement;
}

/** The pictures of one verdict, sized to the free part of the lane. */
export function buildFinale(room: Room, tools: Tools, verdict: Verdict, text: string) {
  const { lane, from: left, centerY, k, dpr } = room;
  const { blocks, sprite, once } = tools;
  const width = lane.x + lane.w - left;
  const small = cellOf(Math.max(4 * dpr, lane.h / 13));
  const grain = blocks ? 1 : small.w;
  const unit = grain * Math.max(1, Math.round((lane.h * 0.86) / BOX.h / grain));
  const [mascotW, mascotH] = [BOX.w * unit, BOX.h * unit];

  const letters = Array.from(text);
  const spans = letters.map((letter) => (letter === " " ? 0.5 : 1));
  const total = spans.reduce((sum, span) => sum + span, 0);
  const free = width - mascotW * 2 - 8 * k;
  const step = Math.max(4, Math.min((lane.h * 0.95 * LETTER.w) / LETTER.h, free / total));
  const letterH = (step * LETTER.h) / LETTER.w;
  let from = (-total * step) / 2;
  const colors =
    verdict === "full" ? Array.from({ length: HUES }, (_, i) => hue(i)) : COLORS[verdict];
  const word = letters.flatMap((letter, i) => {
    const x = from + (spans[i]! * step) / 2;
    from += spans[i]! * step;
    if (letter === " ") return [];
    const looks = colors.map((color) =>
      once(`finale:${letter}:${color}`, () =>
        sprite(step, letterH, small, LETTER.w, LETTER.h, (c) => paintLetter(c, letter, color)),
      ),
    );
    return [{ x, looks }];
  });
  const pose = (name: PoseName) =>
    once(`finale:${name}`, () =>
      sprite(mascotW, mascotH, small, BOX.w, BOX.h, (c) => paintClaude(c, POSES[name])),
    );
  const moves = MOVES[verdict];
  const reach = (total * step + mascotW) / 2;

  /** Rows of rainbow dots the two leave behind them. */
  const trail = () => {
    const canvas = blank(reach + grain * 4, unit * HUES * 1.6);
    const c = canvas.getContext("2d")!;
    const row = canvas.height / HUES;
    const gap = Math.max(2, grain * 2);
    for (let i = 0; i < HUES; i += 1) {
      c.fillStyle = hue(i);
      for (let x = gap / 2; x < canvas.width; x += gap) {
        if (blocks) c.fillRect(Math.round(x), Math.round(i * row), 1, Math.max(1, Math.round(row)));
        else dot(c, x, (i + 0.5) * row, Math.min(row, gap) * 0.36);
      }
    }
    return canvas;
  };

  return {
    verdict,
    word,
    run: moves.run.map(pose),
    dance: moves.dance.map(pose),
    trail: verdict === "full" ? once("finale:trail", trail) : null,
    grain,
    unit,
    reach,
    center: left + width / 2,
    centerY,
    ground: Math.round(centerY + mascotH / 2),
    floor: { x: lane.x + room.drum, y: lane.y, w: lane.w - room.drum, h: lane.h },
    k,
    blocks,
  };
}

export type Finale = ReturnType<typeof buildFinale>;

/** Both stand together for a moment, then run. */
const STAND_MS = 260;
const RUN_MS = { full: 560, clear: 640, fail: 1_500 } as const;
const POP_MS = 260;
const CONFETTI_COUNT = { full: 84, clear: 40 } as const;
const CONFETTI_MS = 1_500;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
/** Steady numbers from 0 to 1, so no confetti has to be remembered. */
const scatter = (index: number, salt: number) => {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43_758.5453;
  return value - Math.floor(value);
};

const eased = (verdict: Verdict, part: number) =>
  verdict === "fail" ? part : 1 - (1 - part) ** 2.4;

/** How far the two are from the middle, in art pixels. */
export function spreadAt(verdict: Verdict, reach: number, time: number, still = false): number {
  return still ? reach : reach * eased(verdict, clamp01((time - STAND_MS) / RUN_MS[verdict]));
}

/** When the runner passes a letter `away` from the middle. */
export function passedAt(verdict: Verdict, reach: number, away: number): number {
  const part = clamp01(Math.abs(away) / reach);
  const share = verdict === "fail" ? part : 1 - (1 - part) ** (1 / 2.4);
  return STAND_MS + share * RUN_MS[verdict];
}

function drawConfetti(c: C, finale: Finale, time: number): void {
  const { verdict, center, centerY, floor, k, grain, blocks } = finale;
  if (verdict === "fail") return;
  const count = CONFETTI_COUNT[verdict];
  const fade = clamp01((FINALE_MS - time) / 400);
  for (let i = 0; i < count; i += 1) {
    // a full clear keeps throwing, a clear throws twice
    const since = time - STAND_MS - scatter(i, 1) * 500;
    const turn = Math.floor(since / CONFETTI_MS);
    if (since < 0 || (verdict === "clear" && turn > 1)) continue;
    const age = (since - turn * CONFETTI_MS) / 1_000;
    const seed = i + turn * count;
    const side = scatter(seed, 2) * 2 - 1;
    const x = center + side * floor.w * (0.12 + 0.36 * age);
    const y = centerY - (90 + 130 * scatter(seed, 3)) * k * age + 150 * k * age * age;
    c.globalAlpha = fade * clamp01((CONFETTI_MS / 1_000 - age) * 3);
    c.fillStyle =
      verdict === "full" ? hue(seed + Math.floor(time / 90)) : CONFETTI.clear[seed % 4]!;
    const size = grain * (0.4 + 0.5 * scatter(seed, 4));
    if (blocks) c.fillRect(Math.round(x), Math.round(y), 1 + (seed & 1), 1);
    else dot(c, x, y, size);
  }
  c.globalAlpha = 1;
}

/** `time` runs from the start of the finale; `beat` is the song's. */
export function drawFinale(c: C, finale: Finale, time: number, beat: number, still: boolean): void {
  const { verdict, word, center, centerY, floor, reach, unit, k, grain, blocks } = finale;
  const sad = verdict === "fail";
  const spread = spreadAt(verdict, reach, time, still);
  const running = !still && time < STAND_MS + RUN_MS[verdict];
  const enter = still ? 1 : clamp01(time / 200);

  c.fillStyle = sad ? "#0d1226" : "#120c1c";
  c.globalAlpha = enter * 0.55;
  c.fillRect(floor.x, floor.y, floor.w, floor.h);
  c.globalAlpha = 1;

  const { trail } = finale;
  if (trail && spread > 1) {
    const length = Math.min(Math.round(spread), trail.width);
    const gap = Math.max(2, grain * 2);
    const slide = still ? 0 : Math.floor((time / 24) % gap);
    const top = Math.round(centerY - trail.height / 2);
    const shown = Math.max(1, length - gap);
    c.globalAlpha = running ? 0.6 : 0.2;
    c.drawImage(trail, gap - slide, 0, shown, trail.height, center, top, shown, trail.height);
    c.save();
    c.translate(center, 0);
    c.scale(-1, 1);
    c.drawImage(trail, gap - slide, 0, shown, trail.height, 0, top, shown, trail.height);
    c.restore();
    c.globalAlpha = 1;
  }

  const wave = (beat - Math.floor(beat)) * Math.PI;
  for (let i = 0; i < word.length; i += 1) {
    const { x, looks } = word[i]!;
    const age = still ? POP_MS : time - passedAt(verdict, reach, x);
    if (age <= 0) continue;
    const part = clamp01(age / POP_MS);
    const look = looks[still ? i % looks.length : (i + Math.floor(time / 80)) % looks.length]!;
    let size = 1;
    let lift = 0;
    let tilt = 0;
    if (!still) {
      if (sad) {
        // each letter lands, then gives up and leans
        lift = (1 - part) * 10 * k;
        const slump = clamp01((time - STAND_MS - RUN_MS.fail - 120 - i * 70) / 260) ** 2;
        tilt = slump * (i % 2 === 0 ? -0.13 : 0.11);
        lift -= slump * (2 + (i % 3)) * k;
      } else {
        size = part < 0.55 ? 0.3 + (part / 0.55) * 1 : 1.3 - ((part - 0.55) / 0.45) * 0.3;
        if (part === 1) {
          lift = Math.max(0, Math.sin(wave - i * 0.35)) * (verdict === "full" ? 7 : 4) * k;
        }
      }
    }
    const w = look.width * size;
    const h = look.height * size;
    if (tilt === 0) {
      c.drawImage(
        look,
        Math.round(center + x - w / 2),
        Math.round(centerY - h / 2 - lift),
        Math.round(w),
        Math.round(h),
      );
      continue;
    }
    c.save();
    c.translate(Math.round(center + x), Math.round(centerY - lift));
    c.rotate(tilt);
    c.drawImage(look, -w / 2, -h / 2);
    c.restore();
  }

  const set = running ? finale.run : finale.dance;
  const move = still ? 0 : running ? Math.floor(time / (sad ? 260 : 90)) : Math.floor(beat);
  for (const side of [-1, 1] as const) {
    // the two take turns: when one has an arm up, the other has it down
    const at = (((move + (side < 0 ? 0 : 1)) % set.length) + set.length) % set.length;
    const picture = set[at]!;
    const hop =
      still || sad
        ? 0
        : running
          ? Math.abs(Math.sin(time / 58)) * 5 * k
          : Math.sin(wave) * (verdict === "full" ? 17 : 8) * k;
    const drop = (1 - enter) * -30 * k;
    // together at first, shoulder to shoulder
    const x = center + side * Math.max(spread, picture.width * 0.4);
    const y = finale.ground - picture.height - hop + drop;
    c.globalAlpha = enter;
    c.drawImage(picture, Math.round(x - picture.width / 2), Math.round(y));
    if (sad && !still) {
      for (let drop = 0; drop < 2; drop += 1) {
        const fall = ((time + drop * 430 + (side + 1) * 160) % 860) / 860;
        const eye = (drop === 0 ? 9.5 : 16.5) - BOX.w / 2;
        c.globalAlpha = enter * (1 - fall * 0.7);
        c.fillStyle = TEAR;
        const [tx, ty] = [x + eye * unit, finale.ground - (4.5 - fall * 4.5) * unit];
        if (blocks) c.fillRect(Math.round(tx), Math.round(ty), 1, 2);
        else dot(c, tx, ty, unit * 0.62);
      }
    }
    c.globalAlpha = 1;
  }
  if (!still) drawConfetti(c, finale, time);
}
