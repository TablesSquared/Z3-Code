/**
 * Turns simple shapes into dot art. A painter draws in its own units; each cell then becomes one
 * round dot in the color under it, larger where the picture is brighter.
 */

/** Samples per dot, each way. */
const FINE = 3;
export const MONO = 'Consolas, "Cascadia Mono", "DejaVu Sans Mono", ui-monospace, monospace';

export interface AsciiStyle {
  readonly light: boolean;
  /** Color of dark outlines where they meet the empty background on a dark panel. */
  readonly rim?: string;
}

export interface Cell {
  readonly w: number;
  readonly h: number;
}

/** A character cell of `height` device pixels. */
export const cellOf = (height: number): Cell => {
  const h = Math.max(5, Math.round(height));
  return { w: Math.max(3, Math.round(h * 0.56)), h };
};

export function blank(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function dot(context: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}

/**
 * `paint` draws in a `boxW` × `boxH` space. The result is `width` × `height` device pixels,
 * rounded to whole dots, which sit one cell's width apart.
 */
export function asciiSprite(
  width: number,
  height: number,
  cell: Cell,
  boxW: number,
  boxH: number,
  paint: (context: CanvasRenderingContext2D) => void,
  style: AsciiStyle,
): HTMLCanvasElement {
  const pitch = cell.w;
  const columns = Math.max(1, Math.round(width / pitch));
  const rows = Math.max(1, Math.round(height / pitch));
  const source = blank(columns * FINE, rows * FINE);
  const painter = source.getContext("2d", { willReadFrequently: true })!;
  painter.scale(source.width / boxW, source.height / boxH);
  paint(painter);
  const { data } = painter.getImageData(0, 0, source.width, source.height);
  const out = blank(columns * pitch, rows * pitch);
  const context = out.getContext("2d")!;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      let cover = 0;
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let i = 0; i < FINE * FINE; i += 1) {
        const x = column * FINE + (i % FINE);
        const at = ((row * FINE + Math.floor(i / FINE)) * source.width + x) * 4;
        const alpha = data[at + 3]! / 255;
        cover += alpha;
        red += data[at]! * alpha;
        green += data[at + 1]! * alpha;
        blue += data[at + 2]! * alpha;
      }
      const share = cover / (FINE * FINE);
      if (share < 0.3) continue;
      red = Math.round(red / cover);
      green = Math.round(green / cover);
      blue = Math.round(blue / cover);
      const luma = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
      const density = style.light ? 1 - luma * 0.6 : 0.25 + luma * 0.75;
      // [cheesecake] an outline on a dark panel would vanish, so it takes the rim's color
      const rim = !style.light && style.rim !== undefined && share < 0.95 && luma < 0.35;
      if (share > 0.6) {
        // a dim fill, so what is behind does not show between the dots
        context.fillStyle = `rgb(${red * 0.45},${green * 0.45},${blue * 0.45})`;
        context.fillRect(column * pitch, row * pitch, pitch, pitch);
      }
      context.fillStyle = rim ? style.rim! : `rgb(${red},${green},${blue})`;
      dot(
        context,
        (column + 0.5) * pitch,
        (row + 0.5) * pitch,
        pitch * (rim ? 0.3 : 0.2 + 0.32 * density),
      );
    }
  }
  return out;
}

/**
 * The same painter as fine square pixels: drawn small, edges kept hard. `rim` rings the shape so it
 * stands out on a dark panel.
 */
export function pixelSprite(
  width: number,
  height: number,
  boxW: number,
  boxH: number,
  paint: (context: CanvasRenderingContext2D) => void,
  rim?: string,
): HTMLCanvasElement {
  const canvas = blank(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.scale(canvas.width / boxW, canvas.height / boxH);
  paint(context);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  for (let at = 3; at < data.length; at += 4) data[at] = data[at]! > 110 ? 255 : 0;
  context.putImageData(image, 0, 0);
  if (rim !== undefined) {
    const solid = (x: number, y: number) =>
      x >= 0 &&
      y >= 0 &&
      x < canvas.width &&
      y < canvas.height &&
      data[(y * canvas.width + x) * 4 + 3] === 255;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = rim;
    for (let y = 0; y < canvas.height; y += 1) {
      for (let x = 0; x < canvas.width; x += 1) {
        if (solid(x, y)) continue;
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
          context.fillRect(x, y, 1, 1);
        }
      }
    }
  }
  return canvas;
}

/** A line of monospace lettering on its own canvas, with an outline so it reads over anything. */
export function textSprite(
  text: string,
  size: number,
  color: string,
  outline?: string,
  maxWidth = 2_000,
): HTMLCanvasElement {
  const probe = blank(1, 1).getContext("2d")!;
  const font = `900 ${Math.round(size)}px ${MONO}`;
  probe.font = font;
  const pad = Math.ceil(size * 0.22);
  const width = Math.min(maxWidth, Math.ceil(probe.measureText(text).width) + pad * 2);
  const canvas = blank(width, Math.ceil(size * 1.4));
  const context = canvas.getContext("2d")!;
  context.font = font;
  context.textAlign = "center";
  context.textBaseline = "middle";
  if (outline !== undefined) {
    context.strokeStyle = outline;
    context.lineWidth = Math.max(2, size * 0.2);
    context.lineJoin = "round";
    context.strokeText(text, width / 2, canvas.height / 2, width - pad);
  }
  context.fillStyle = color;
  context.fillText(text, width / 2, canvas.height / 2, width - pad);
  return canvas;
}

const DIGITS = [
  "####.##.##.####",
  "..#..#..#..#..#",
  "###..#####..###",
  "###..####..####",
  "#.##.####..#..#",
  "####..###..####",
  "####..####.####",
  "###..#..#..#..#",
  "####.#####.####",
  "####.####..####",
];

/** 0 to 9 in solid blocks, three wide and five tall, edged so they read on any color. */
export function digitSprites(cell: Cell, color: string, outline: string): HTMLCanvasElement[] {
  const edge = Math.max(1, Math.round(cell.w * 0.4));
  return DIGITS.map((bits) => {
    const canvas = blank(cell.w * 3 + edge * 2, cell.h * 5 + edge * 2);
    const context = canvas.getContext("2d")!;
    const fill = (grow: number) => {
      for (let i = 0; i < bits.length; i += 1) {
        if (bits[i] !== "#") continue;
        const x = edge + (i % 3) * cell.w - grow;
        const y = edge + Math.floor(i / 3) * cell.h - grow;
        context.fillRect(x, y, cell.w + grow * 2, cell.h + grow * 2);
      }
    };
    context.fillStyle = outline;
    fill(edge);
    context.fillStyle = color;
    fill(0);
    return canvas;
  });
}
