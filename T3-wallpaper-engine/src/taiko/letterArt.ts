/** Any picture as colored characters, made on this computer. */
import { cellOf, MONO } from "./ascii";

/** From empty to full. */
const RAMP = " .,:;ox%#@";
const MOST_LIFT = 1.7;

/** The character and color for one spot: brightness picks the character, so its color is lifted. */
export function letterFor(
  red: number,
  green: number,
  blue: number,
): { char: string; color: string } {
  const luma = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  const char = RAMP[Math.min(RAMP.length - 1, Math.floor(luma ** 0.7 * RAMP.length))]!;
  const lift = Math.min(MOST_LIFT, 255 / Math.max(1, red, green, blue));
  const lifted = [red, green, blue].map((value) => Math.min(255, Math.round(value * lift)));
  return { char, color: `rgb(${lifted.join(",")})` };
}

export type Picture = HTMLImageElement | ImageBitmap | HTMLCanvasElement;

/** Fills the canvas with the middle of the picture, plain or as characters. */
export function drawPicture(canvas: HTMLCanvasElement, picture: Picture, plain: boolean) {
  const dpr = canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * dpr);
  const height = Math.round(canvas.clientHeight * dpr);
  if (width === 0 || height === 0) return;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  const [fullW, fullH] =
    "naturalWidth" in picture
      ? [picture.naturalWidth, picture.naturalHeight]
      : [picture.width, picture.height];
  const scale = Math.max(width / fullW, height / fullH);
  const cutW = width / scale;
  const cutH = height / scale;
  const cut = [(fullW - cutW) / 2, (fullH - cutH) / 2, cutW, cutH] as const;
  context.imageSmoothingQuality = "high";
  if (plain) {
    context.drawImage(picture, ...cut, 0, 0, width, height);
    return;
  }
  // dark behind the characters in every theme, as their brightness is the picture
  context.fillStyle = "#0c0e0f";
  context.fillRect(0, 0, width, height);
  const cell = cellOf(Math.max(6 * dpr, width / 48));
  const columns = Math.ceil(width / cell.w);
  const rows = Math.ceil(height / cell.h);
  const small = document.createElement("canvas");
  small.width = columns;
  small.height = rows;
  const sampler = small.getContext("2d", { willReadFrequently: true })!;
  sampler.imageSmoothingQuality = "high";
  sampler.drawImage(picture, ...cut, 0, 0, columns, rows);
  const { data } = sampler.getImageData(0, 0, columns, rows);
  // a dim copy underneath keeps shapes readable at this size
  context.imageSmoothingEnabled = false;
  context.globalAlpha = 0.5;
  context.drawImage(small, 0, 0, columns * cell.w, rows * cell.h);
  context.globalAlpha = 1;
  context.font = `700 ${cell.h}px ${MONO}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const at = (row * columns + column) * 4;
      const { char, color } = letterFor(data[at]!, data[at + 1]!, data[at + 2]!);
      if (char === " ") continue;
      context.fillStyle = color;
      context.fillText(char, (column + 0.5) * cell.w, (row + 0.5) * cell.h);
    }
  }
}
