// Refraction and rim light of a rounded glass slab. The math follows kube.io/blog/liquid-glass-css-svg
// and archisvaze/liquid-glass (MIT, Archis Vaze).
const INDEX = 1.5;
/** Rim width and glass thickness in pixels; together they set how far light is bent. */
export const RIM = 44;
const THICKNESS = 60;
const SAMPLES = 128;

export interface GlassShape {
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  /** How far in from the edge the glass is curved, in pixels. */
  readonly rim: number;
}

/** Height of the glass from its edge (0) to where it is flat (1): the squircle Apple uses. */
const surface = (x: number) => (1 - (1 - x) ** 4) ** 0.25;

/** How many pixels further in light is taken from, for each step from the edge to the flat part. */
export function bendProfile(rim: number): readonly number[] {
  // a narrow rim is a thinner piece of the same glass, or a small pane bends more than it can show
  const thickness = (THICKNESS * rim) / RIM;
  return Array.from({ length: SAMPLES }, (_, i) => {
    const x = (i + 0.5) / SAMPLES;
    const slope = (1 - x) ** 3 / surface(x) ** 3;
    const into = Math.atan((slope * thickness) / rim);
    const inside = Math.asin(Math.sin(into) / INDEX);
    return Math.tan(into - inside) * thickness * (1 + surface(x));
  });
}

/** `scale` for `feDisplacementMap`: the map holds the strongest bend at full color. */
export const bendScale = (rim: number) => (Math.max(...bendProfile(rim)) * 255) / 127;

/** Pixels inside the edge, and the way out from there, seen from the middle of the slab. */
function edgeAt(px: number, py: number, { width, height, radius, rim }: GlassShape) {
  const x = Math.abs(px);
  const y = Math.abs(py);
  const round = Math.min(radius, width / 2, height / 2);
  const cornerX = x - (width / 2 - round);
  const cornerY = y - (height / 2 - round);
  const depth =
    cornerX > 0 && cornerY > 0
      ? round - Math.hypot(cornerX, cornerY)
      : round - Math.max(cornerX, cornerY);
  // The way out turns over the whole rim, not only over the corner, or the bend gets a crease.
  const turn = Math.min(Math.max(rim, round), width / 2, height / 2);
  const outX = Math.max(0, x - (width / 2 - turn));
  const outY = Math.max(0, y - (height / 2 - turn));
  const length = Math.hypot(outX, outY) || 1;
  return { depth, outX: (Math.sign(px) * outX) / length, outY: (Math.sign(py) * outY) / length };
}

/**
 * The bend of every pixel as red (sideways) and green (down), 128 for none, for `feDisplacementMap`.
 * Light comes from further inside the pane, so nothing outside it is ever needed.
 */
export function bendPixels(shape: GlassShape, scale = 1): Uint8ClampedArray {
  const { rim } = shape;
  const width = shape.width * scale;
  const height = shape.height * scale;
  const pixels = new Uint8ClampedArray(width * height * 4);
  new Uint32Array(pixels.buffer).fill(0xff808080);
  const profile = bendProfile(rim);
  const most = Math.max(...profile);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = (x + 0.5) / scale - shape.width / 2;
      const { depth, outX, outY } = edgeAt(px, (y + 0.5) / scale - shape.height / 2, shape);
      if (depth >= rim) continue;
      const step = Math.floor((Math.max(0, depth) / rim) * SAMPLES);
      const bend = (profile[step]! / most) * 127;
      const at = (y * width + x) * 4;
      pixels[at] = 128 - outX * bend;
      pixels[at + 1] = 128 - outY * bend;
    }
  }
  return pixels;
}

function toCanvas(width: number, height: number, pixels: Uint8ClampedArray) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context === null) return null;
  const image = context.createImageData(width, height);
  image.data.set(pixels);
  context.putImageData(image, 0, 0);
  return canvas;
}

/** The color of the map where nothing is bent. */
export const FLAT = "rgb(128,128,128)";

export interface BendTile {
  readonly image: string;
  /** Which corner or side it covers: -1 left or top, 1 right or bottom, 0 the stretch between. */
  readonly column: -1 | 0 | 1;
  readonly row: -1 | 0 | 1;
}

const TILE_SCALE = 2;
const tiles = new Map<string, { size: number; tiles: readonly BendTile[] } | null>();

/**
 * The bend as four corners and four sides for `feImage`; the sides are stretched. Chromium uploads
 * every `feImage` again for each frame behind the glass, so one picture as large as the pane costs
 * more than all the rest of it. Small tiles cost nothing, and fit a pane of any size.
 */
export function bendTiles(radius: number, rim: number) {
  const key = `${radius}/${rim}`;
  const known = tiles.get(key);
  if (known !== undefined) return known;
  const size = Math.ceil(Math.max(radius, rim));
  const side = size * 2 + 2;
  const shape = { width: side, height: side, radius, rim };
  const whole = toCanvas(side * TILE_SCALE, side * TILE_SCALE, bendPixels(shape, TILE_SCALE));
  const cut = (at: -1 | 0 | 1) => ({
    from: (at === -1 ? 0 : at === 0 ? size : size + 2) * TILE_SCALE,
    long: (at === 0 ? 2 : size) * TILE_SCALE,
  });
  const steps = [-1, 0, 1] as const;
  const made = steps.flatMap((row) =>
    steps.flatMap((column) => {
      if (whole === null || (row === 0 && column === 0)) return [];
      const x = cut(column);
      const y = cut(row);
      const canvas = document.createElement("canvas");
      canvas.width = x.long;
      canvas.height = y.long;
      canvas.getContext("2d")!.drawImage(whole, -x.from, -y.from);
      return [{ image: canvas.toDataURL(), column, row }];
    }),
  );
  const result = whole === null ? null : { size, tiles: made };
  tiles.set(key, result);
  return result;
}

/** Light falls from the upper left, and leaves the glass at the lower right. */
const LIGHT = { x: -0.5, y: -0.866 } as const;
const GLOW = 9;
const rims = new Map<string, { image: string; slice: number; size: number } | null>();

/**
 * The light on the rim as a `border-image`: only the corners are drawn, once for each radius, and the
 * browser stretches the sides. So a panel can change its size without a new picture.
 */
export function rimLight(radius: number, scale: number) {
  const key = `${radius}/${scale}`;
  const known = rims.get(key);
  if (known !== undefined) return known;
  const size = Math.ceil(Math.max(radius, GLOW * 2));
  const slice = Math.round(size * scale);
  const side = slice * 2 + 2;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  const full = side / scale;
  const shape = { width: full, height: full, radius, rim: 0 };
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const at = [(x + 0.5) / scale - full / 2, (y + 0.5) / scale - full / 2] as const;
      const { depth, outX, outY } = edgeAt(...at, shape);
      const toward = outX * LIGHT.x + outY * LIGHT.y;
      const facing = toward > 0 ? toward : -toward * 0.7;
      // [cheesecake] a hairline of light on the edge, and a soft glow inside it
      const cover = Math.min(1, Math.max(0, depth * scale + 0.5));
      const line = Math.max(0, 1 - Math.max(0, depth - 0.5) / 0.9);
      const glow = Math.max(0, 1 - depth / GLOW) ** 3;
      const light = line * (0.1 + 0.6 * facing ** 2) + glow * 0.13 * facing ** 2;
      pixels[(y * side + x) * 4 + 3] = 255 * cover * light;
    }
  }
  const canvas = toCanvas(side, side, pixels);
  const rim = canvas === null ? null : { image: canvas.toDataURL(), slice, size };
  rims.set(key, rim);
  return rim;
}
