/** The pictures of Lilyfall: lily pads and petals, and the pond they fall into. */
import { asciiSprite, blank, dot, type Cell } from "./ascii.ts";

export interface Tone {
  readonly fill: string;
  readonly shade: string;
  readonly glint: string;
}

/** In the order J, O, S, I, T, Z, L: the colors people know the shapes by. */
export const TONES: readonly Tone[] = [
  { fill: "#4b7df0", shade: "#1f449c", glint: "#bcd0ff" },
  { fill: "#f2ad24", shade: "#a96a00", glint: "#ffe39a" },
  { fill: "#38b879", shade: "#14744a", glint: "#b4f0cd" },
  { fill: "#32a8cc", shade: "#0f6788", glint: "#b0e9f8" },
  { fill: "#8f76e8", shade: "#533bb0", glint: "#d6ccff" },
  { fill: "#ea4f5c", shade: "#a01d30", glint: "#ffc0c4" },
  { fill: "#f28436", shade: "#a84a0c", glint: "#ffd2ac" },
];

type Paint = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

function oval(c: Paint, x: number, y: number, rx: number, ry: number, angle: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, angle, 0, TAU);
  c.fill();
}

/** The body of a cell in a 100 × 100 box, each color with a mark of its own. */
function pad(c: Paint, color: number): void {
  const { fill, shade, glint } = TONES[color]!;
  const body = c.createRadialGradient(36, 32, 4, 50, 50, 70);
  body.addColorStop(0, glint);
  body.addColorStop(0.4, fill);
  body.addColorStop(1, shade);
  c.fillStyle = body;
  c.beginPath();
  c.roundRect(4, 4, 92, 92, 34);
  c.fill();
  c.strokeStyle = glint;
  c.fillStyle = shade;
  c.lineWidth = 7;
  c.lineCap = "round";
  c.beginPath();
  if (color === 0) {
    // lily pad: a notch and veins
    c.moveTo(50, 50);
    c.lineTo(76, 2);
    c.lineTo(100, 26);
    c.closePath();
    c.fill();
    c.beginPath();
    for (const angle of [1.1, 2.4, 3.7]) {
      c.moveTo(50, 52);
      c.lineTo(50 + Math.cos(angle) * 30, 52 + Math.sin(angle) * 30);
    }
    c.stroke();
  } else if (color === 1) {
    // ripple rings
    c.arc(50, 50, 27, 0, TAU);
    c.stroke();
    dot(c, 50, 50, 8);
  } else if (color === 2) {
    // leaf with a midrib
    c.moveTo(24, 76);
    c.lineTo(74, 26);
    c.moveTo(42, 58);
    c.lineTo(42, 34);
    c.moveTo(56, 44);
    c.lineTo(78, 46);
    c.stroke();
  } else if (color === 3) {
    // two waves
    for (const y of [40, 64]) {
      c.moveTo(20, y);
      c.bezierCurveTo(36, y - 18, 46, y + 14, 56, y);
      c.bezierCurveTo(64, y - 10, 72, y - 10, 80, y - 2);
    }
    c.stroke();
  } else if (color === 4) {
    // three petals
    for (const angle of [-Math.PI / 2, Math.PI / 6, (Math.PI * 5) / 6]) {
      oval(c, 50 + Math.cos(angle) * 18, 52 + Math.sin(angle) * 18, 20, 10, angle, glint);
    }
  } else {
    // four seeds
    c.fillStyle = glint;
    for (const [x, y] of [
      [34, 34],
      [66, 34],
      [34, 66],
      [66, 66],
    ] as const)
      dot(c, x, y, 9);
  }
}

function flower(c: Paint): void {
  for (let i = 0; i < 5; i += 1) {
    const angle = -Math.PI / 2 + (i * TAU) / 5;
    const x = 50 + Math.cos(angle) * 24;
    const y = 52 + Math.sin(angle) * 24;
    oval(c, x, y, 25, 18, angle, "#5a2244");
    oval(c, x, y, 21, 14, angle, "#fff6f8");
  }
  c.fillStyle = "#8a4b00";
  dot(c, 50, 52, 16);
  c.fillStyle = "#ffd42a";
  dot(c, 50, 52, 12);
}

/** Lifts the dim ground between the dots toward a color, so dot art does not read muddy. */
function tint(c: Paint, color: string, width: number, height: number, alpha: number): void {
  c.save();
  c.globalCompositeOperation = "source-atop";
  c.globalAlpha = alpha;
  c.fillStyle = color;
  c.fillRect(0, 0, width, height);
  c.restore();
}

export function lilySprite(
  size: number,
  color: number,
  bloom: boolean,
  style: Z3Look["style"],
  light: boolean,
): HTMLCanvasElement {
  if (style === "blocks") {
    const canvas = blank(size, size);
    const c = canvas.getContext("2d")!;
    c.scale(size / 100, size / 100);
    pad(c, color);
    if (bloom) flower(c);
    return canvas;
  }
  const pitch = Math.max(3, Math.round(size / 9));
  const cell: Cell = { w: pitch, h: pitch * 2 };
  const dots = asciiSprite(size, size, cell, 100, 100, (c) => pad(c, color), { light });
  const canvas = blank(size, size);
  const c = canvas.getContext("2d")!;
  c.drawImage(dots, 0, 0, size, size);
  tint(c, TONES[color]!.fill, size, size, 0.3);
  if (!bloom) return canvas;
  // [cheesecake] a ring of round dots stays a flower at any size, a sampled one turns to mush
  c.scale(size / 100, size / 100);
  c.fillStyle = "#4a1838";
  dot(c, 50, 50, 42);
  for (let i = 0; i < 5; i += 1) {
    const angle = -Math.PI / 2 + (i * TAU) / 5;
    c.fillStyle = "#fff6f8";
    dot(c, 50 + Math.cos(angle) * 27, 50 + Math.sin(angle) * 27, 14.5);
  }
  c.fillStyle = "#ffcc1f";
  dot(c, 50, 50, 14);
  return canvas;
}

/** The still water of the well: depth, faint ripples and a few specks. */
export function pondSprite(cell: number, columns: number, rows: number, light: boolean) {
  const width = cell * columns;
  const height = cell * rows;
  const canvas = blank(width, height);
  const c = canvas.getContext("2d")!;
  const water = c.createLinearGradient(0, 0, 0, height);
  water.addColorStop(0, light ? "#e4f6f3" : "#0d2c36");
  water.addColorStop(1, light ? "#bfe1e8" : "#0b1830");
  c.fillStyle = water;
  c.fillRect(0, 0, width, height);
  c.strokeStyle = light ? "rgb(20 110 130 / 0.16)" : "rgb(140 220 230 / 0.11)";
  c.lineWidth = Math.max(1, cell * 0.07);
  // [cheesecake] fixed spots, so a resize does not shuffle the pond
  for (const [x, y, r] of [
    [0.22, 0.14, 1.5],
    [0.78, 0.33, 2.2],
    [0.3, 0.57, 2.6],
    [0.72, 0.78, 1.7],
    [0.14, 0.9, 1.3],
  ] as const) {
    for (let ring = 1; ring <= 3; ring += 1) {
      c.beginPath();
      c.ellipse(x * width, y * height, r * cell * ring * 0.55, r * cell * ring * 0.24, 0, 0, TAU);
      c.stroke();
    }
  }
  c.fillStyle = light ? "rgb(20 110 130 / 0.22)" : "rgb(160 225 235 / 0.2)";
  for (let y = 1; y < rows; y += 1) {
    for (let x = 1; x < columns; x += 1) {
      dot(c, x * cell, y * cell, Math.max(0.7, cell * 0.04));
    }
  }
  return canvas;
}
