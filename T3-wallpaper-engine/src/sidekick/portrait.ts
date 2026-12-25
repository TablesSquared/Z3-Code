/** Draws a character as text: the Claude mascot in large flat pixels, each two characters wide. */
import { MONO } from "../taiko/ascii";
import type { Character, Look } from "./characters";
import type { Mood } from "./script";

const WIDTH = 26;
const HEIGHT = 22;
const LETTER_PX = 12;
const RAMP = ".:-=+*#%@";
const INK = "#1b1420";
const CLAY = "#e58362";

export interface Pose {
  readonly mood: Mood;
  /** 0 shut to 1 wide open. */
  readonly mouth: number;
  readonly blink: boolean;
  readonly thinking: boolean;
}

/** Fills pixels from one corner to the other, both included. */
type Fill = (left: number, top: number, right: number, bottom: number, color: string) => void;

const channels = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
const darker = (hex: string) =>
  `#${channels(hex)
    .map((value) =>
      Math.round(value * 0.7)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

function paint(
  fill: Fill,
  { hair, hairColor, extra, suitColor }: Look,
  { mood, mouth, thinking }: Pose,
) {
  const both: Fill = (left, top, right, bottom, color) => {
    fill(left, top, right, bottom, color);
    fill(WIDTH - 1 - right, top, WIDTH - 1 - left, bottom, color);
  };
  if (hair === "long") both(4, 8, 6, 18, darker(hairColor));
  const cloth = suitColor ?? CLAY;
  both(4, 12, 5, 13, cloth);
  both(7, 18, 7, 19, cloth);
  both(9, 18, 9, 19, cloth);
  fill(6, 7, 19, 17, CLAY);
  if (suitColor !== null) {
    fill(6, 15, 19, 17, suitColor);
    fill(11, 15, 14, 15, "#1f9d63");
  }
  if (mouth > 0.12) fill(12, 14, 13, mouth > 0.6 ? 15 : 14, "#5a1a18");

  fill(7, 4, 18, 4, hairColor);
  fill(6, 5, 19, 5, hairColor);
  fill(5, 6, 20, 7, hairColor);
  both(5, 8, 6, 8, hairColor);
  both(9, 8, 10, 8, hairColor);
  if (hair === "long") both(5, 9, 5, 14, hairColor);
  else both(5, 9, 5, 10, hairColor);
  if (hair === "twintails") {
    both(2, 6, 3, 14, hairColor);
    both(2, 15, 2, 16, hairColor);
  } else if (hair === "drills") {
    for (let y = 8; y < 17; y += 2) {
      both(3, y, 4, y, hairColor);
      both(2, y + 1, 3, y + 1, darker(hairColor));
    }
  }

  if (extra === "ears") {
    both(6, 2, 6, 4, hairColor);
    both(7, 3, 7, 3, "#ff9db0");
    both(8, 3, 8, 3, hairColor);
  } else if (extra === "headphones") {
    fill(6, 3, 19, 3, "#d8dbe6");
    both(4, 4, 5, 8, "#d8dbe6");
    both(3, 9, 4, 12, "#3fd0c9");
  } else if (extra === "clips") {
    both(5, 3, 6, 5, "#d3142a");
  } else if (extra === "ribbon" && hair === "twintails") {
    both(4, 5, 4, 7, "#ffe04a");
  } else if (extra === "ribbon") {
    both(9, 1, 10, 3, "#e23a5f");
    both(11, 2, 12, 2, "#e23a5f");
  }

  if (thinking) {
    for (const x of [19, 21, 23]) fill(x, 1, x, 1, "#e8ecff");
  } else if (mood === "worried" || mood === "surprised") fill(23, 2, 23, 3, "#7fd4ff");
  else if (mood === "angry") {
    fill(22, 2, 24, 2, "#ff4a4a");
    fill(23, 1, 23, 3, "#ff4a4a");
  }
}

/** The left and right eye as one letter each; `null` for the mascot's own block eyes. */
const EYES: Record<Mood, readonly [string, string] | null> = {
  happy: ["^", "^"],
  calm: null,
  surprised: ["O", "O"],
  worried: ["o", "o"],
  angry: ["\\", "/"],
  smug: ["=", "="],
};

export class Portrait {
  private readonly pen: CanvasRenderingContext2D;
  private shown = "";

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.pen = canvas.getContext("2d")!;
  }

  /** Draws only when something changed. The mouth has three steps. */
  draw({ id, look, art }: Character, pose: Pose, light: boolean, scale: number): void {
    const mouth = Math.round(pose.mouth * 2) / 2;
    const key = [id, pose.mood, mouth, pose.blink, pose.thinking, light, scale].join();
    if (key === this.shown) return;
    this.shown = key;
    const { pen } = this;
    const letter = LETTER_PX * scale;
    pen.font = `bold ${letter}px ${MONO}`;
    const wide = pen.measureText("M".repeat(50)).width / 50;
    const pixel = wide * 2;
    this.canvas.width = Math.ceil(WIDTH * pixel);
    this.canvas.height = Math.ceil(HEIGHT * pixel);
    pen.textBaseline = "middle";
    if (art) {
      const lines = (pose.blink ? art.blink : mouth > 0 ? art.talk : art.idle).split(/\r?\n/);
      const columns = Math.max(1, ...lines.map((line) => line.length));
      const fit = Math.min((WIDTH * 2) / columns, (HEIGHT * pixel) / (lines.length * letter * 1.1));
      pen.font = `bold ${letter * fit}px ${MONO}`;
      pen.fillStyle = light ? INK : "#f2f2f2";
      for (const [row, line] of lines.entries()) {
        pen.fillText(line, 0, (row + 0.5) * letter * 1.1 * fit);
      }
      return;
    }

    const colors: string[] = [];
    paint(
      (left, top, right, bottom, color) => {
        for (let y = top; y <= bottom; y++) {
          for (let x = left; x <= right; x++) colors[y * WIDTH + x] = color;
        }
      },
      look,
      { ...pose, mouth },
    );
    pen.font = `bold ${letter}px ${MONO}`;
    for (const [at, color] of colors.entries()) {
      if (color === undefined) continue;
      const x = (at % WIDTH) * pixel;
      const y = Math.floor(at / WIDTH) * pixel;
      const bright = Math.max(...channels(color)) / 255;
      const sign = RAMP[Math.round(bright * (RAMP.length - 1))]!;
      pen.fillStyle = color;
      // [cheesecake] a tint behind the letters, so the colors stay strong
      pen.globalAlpha = 0.45;
      pen.fillRect(x, y, pixel, pixel);
      pen.globalAlpha = 1;
      pen.fillText(sign + sign, x, y + pixel / 2);
    }
    this.eyes(pose, look, pixel);
  }

  private eyes({ mood, blink }: Pose, { extra }: Look, pixel: number): void {
    const { pen } = this;
    const letters = blink ? (["-", "-"] as const) : EYES[mood];
    pen.fillStyle = INK;
    pen.textAlign = "center";
    pen.font = `900 ${pixel * 3.4}px ${MONO}`;
    for (const [side, left] of [8, 16].entries()) {
      if (letters) pen.fillText(letters[side]!, (left + 1) * pixel, 12 * pixel);
      else pen.fillRect((left + 0.4) * pixel, 10.6 * pixel, 1.2 * pixel, 2.6 * pixel);
    }
    pen.textAlign = "start";
    if (extra !== "glasses") return;
    pen.strokeStyle = "#f2f4ff";
    pen.lineWidth = pixel * 0.35;
    for (const left of [7.3, 15.3]) {
      pen.strokeRect(left * pixel, 10 * pixel, 3.4 * pixel, 3.8 * pixel);
    }
    pen.strokeRect(10.7 * pixel, 11.6 * pixel, 4.6 * pixel, 0);
  }
}
