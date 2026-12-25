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
