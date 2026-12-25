/** Lily pads of square cells with a sign in each, drawn once and then only moved. */
const CELL = 5;
const VEINS = 9;
const FLOWER_SHARE = 0.4;
const MOST_PADS = 16;

export interface Pad {
  readonly radius: number;
  readonly picture: HTMLCanvasElement;
  /** Only its outline, in black, for the pond floor. */
  readonly shadow: HTMLCanvasElement;
  readonly seed: number;
  /** Where it belongs; the water moves it around this point. */
  readonly homeX: number;
  readonly homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  /** How far it is pushed into the water; below 0 it stands out. */
  sink: number;
  sinking: number;
  lift: number;
}

/** The same numbers every time, so the pads stay where they were. */
export function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

type Color = readonly [number, number, number];
const mix = (from: Color, to: Color, share: number): Color => [
  from[0] + (to[0] - from[0]) * share,
  from[1] + (to[1] - from[1]) * share,
  from[2] + (to[2] - from[2]) * share,
];
const css = (color: Color) => `rgb(${color.map(Math.round).join()})`;

const DEEP: Color = [22, 74, 44];
const LEAF: Color = [52, 128, 66];
const FRESH: Color = [118, 186, 92];
const PETAL: Color = [214, 178, 232];
const PETAL_TIP: Color = [246, 228, 250];
const HEART: Color = [246, 200, 84];

/** The flower's color at a point of the pad, or `null` beside it. */
function flowerAt(distance: number, angle: number, size: number): Color | null {
  if (distance < size * 0.2) return HEART;
  for (const [reach, turn] of [
    [0.68, 0.4],
    [1, 0],
  ] as const) {
    const petal = Math.abs(Math.cos(angle * 4 + turn * 4));
    const edge = size * reach * (0.42 + 0.58 * petal ** 0.8);
    if (distance < edge) {
      return mix(PETAL, PETAL_TIP, reach === 1 ? (distance / edge) * 0.45 : 0.55 + petal * 0.4);
    }
  }
  return null;
}

function drawPad(radius: number, seed: number, flower: boolean, sharp: number) {
  const random = dice(seed);
  const across = Math.ceil((radius * 2) / CELL) + 2;
  const make = () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.round(across * CELL * sharp);
    const pen = canvas.getContext("2d")!;
    pen.scale(sharp, sharp);
    return { canvas, pen };
  };
  const { canvas: picture, pen } = make();
  const { canvas: shadow, pen: dark } = make();
  pen.font = `600 ${CELL}px ui-monospace, Consolas, monospace`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  const middle = (across * CELL) / 2;
  const notch = 0.2 + random() * 0.12;
  const wave = random() * 6;
  const flowerX = (random() - 0.5) * radius * 0.25;
  const flowerY = (random() - 0.5) * radius * 0.25;
  for (let row = 0; row < across; row += 1) {
    for (let column = 0; column < across; column += 1) {
      const x = (column + 0.5) * CELL - middle;
      const y = (row + 0.5) * CELL - middle;
      const distance = Math.hypot(x, y);
      const angle = Math.atan2(y, x);
      const rim = radius * (0.96 + 0.04 * Math.sin(angle * 5 + wave));
      const grain = random();
      if (distance > rim || (Math.abs(angle) < notch && distance > radius * 0.14)) continue;
      const out = distance / rim;
      const vein =
        Math.abs(Math.sin((angle * VEINS) / 2)) * distance < CELL * 0.62 * (VEINS / 4) && out > 0.1;
      // light comes from the upper left
      const light = 0.5 - (x + y) / (radius * 3.2);
      let color = mix(DEEP, LEAF, Math.min(1, light + 0.2 + (grain - 0.5) * 0.35));
      if (vein) color = mix(color, FRESH, 0.62);
      if (out > 0.88) color = mix(color, light > 0.55 ? FRESH : DEEP, 0.45);
      const bloom = flower
        ? flowerAt(
            Math.hypot(x - flowerX, y - flowerY),
            Math.atan2(y - flowerY, x - flowerX) + wave,
            radius * 0.56,
          )
        : null;
      if (bloom !== null) color = mix(bloom, [150, 110, 190], grain * 0.22);
      dark.fillRect(column * CELL, row * CELL, CELL, CELL);
      pen.fillStyle = css(color);
      pen.fillRect(column * CELL, row * CELL, CELL, CELL);
      pen.fillStyle = css(mix(color, grain > 0.5 ? [255, 255, 255] : [0, 0, 0], 0.26));
      pen.fillText(
        "01:+"[Math.floor(grain * 40) % 4]!,
        (column + 0.5) * CELL,
        (row + 0.5) * CELL + 0.3,
      );
    }
  }
  return { picture, shadow };
}

/** Small groups of pads, mostly along the edges, so the koi and the text keep the middle. */
export function growPads(width: number, height: number, sharp: number): Pad[] {
  const random = dice(20);
  const pads: Pad[] = [];
  const want = Math.min(MOST_PADS, Math.max(4, Math.round((width * height) / 95_000)));
  const largest = Math.min(64, Math.max(34, Math.min(width, height) * 0.075));
  for (let tries = 0; tries < 400 && pads.length < want; tries += 1) {
    const radius =
      largest * (pads.length % 3 === 0 ? 0.85 + random() * 0.15 : 0.42 + random() * 0.4);
    const x = radius * 0.7 + random() * (width - radius * 1.4);
    const y = radius * 0.7 + random() * (height - radius * 1.4);
    const fromEdge = Math.min(x / width, 1 - x / width, y / height, 1 - y / height) * 2;
    if (random() < fromEdge * 0.9) continue;
    if (pads.some((pad) => Math.hypot(pad.x - x, pad.y - y) < (pad.radius + radius) * 1.18))
      continue;
    const seed = 100 + pads.length * 17;
    const flower = radius > largest * 0.6 && random() < FLOWER_SHARE * 1.6;
    pads.push({
      ...drawPad(radius, seed, flower, sharp),
      radius,
      seed,
      homeX: x,
      homeY: y,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: random() * Math.PI * 2,
      spin: 0,
      sink: 0,
      sinking: 0,
      lift: 0,
    });
  }
  return pads;
}
