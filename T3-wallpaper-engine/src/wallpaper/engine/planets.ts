const SIZE = 44;

type Color = readonly [number, number, number];
interface Kind {
  readonly colors: readonly Color[];
  /** Stripes around the planet, or patches such as land. */
  readonly striped: boolean;
  readonly ring?: Color;
}

const KINDS: readonly Kind[] = [
  {
    colors: [
      [214, 178, 132],
      [178, 122, 82],
      [236, 214, 178],
      [150, 92, 62],
    ],
    striped: true,
  },
  {
    colors: [
      [226, 204, 150],
      [196, 168, 112],
      [240, 226, 184],
    ],
    striped: true,
    ring: [206, 184, 140],
  },
  {
    colors: [
      [38, 92, 168],
      [46, 108, 188],
      [74, 142, 82],
      [232, 238, 242],
    ],
    striped: false,
  },
  {
    colors: [
      [186, 84, 48],
      [148, 62, 38],
      [214, 122, 78],
    ],
    striped: false,
  },
  {
    colors: [
      [92, 188, 204],
      [128, 212, 222],
      [68, 156, 188],
    ],
    striped: true,
    ring: [140, 190, 204],
  },
  {
    colors: [
      [52, 38, 40],
      [74, 48, 46],
      [255, 122, 40],
    ],
    striped: false,
  },
  {
    colors: [
      [132, 98, 196],
      [98, 70, 160],
      [178, 142, 224],
    ],
    striped: true,
  },
  {
    colors: [
      [150, 150, 154],
      [118, 118, 124],
      [178, 178, 182],
    ],
    striped: false,
  },
];

/** Smooth noise from a few random waves, about -1 to 1. */
function waves(): (x: number, y: number) => number {
  const parts = Array.from({ length: 5 }, (_, i) => {
    const turn = Math.random() * 6.28;
    const often = 2 + i * 1.6;
    return { x: Math.cos(turn) * often, y: Math.sin(turn) * often, from: Math.random() * 6.28 };
  });
  return (x, y) =>
    parts.reduce((sum, part) => sum + Math.sin(x * part.x + y * part.y + part.from), 0) / 3;
}

/** A random planet in large pixels, lit from the upper left. */
export function drawPlanet(): HTMLCanvasElement {
  const { colors, striped, ring } = KINDS[Math.floor(Math.random() * KINDS.length)]!;
  const canvas = document.createElement("canvas");
  canvas.width = ring ? SIZE * 2 : SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(canvas.width, SIZE);
  const noise = waves();
  const lean = (Math.random() - 0.5) * 0.8;
  const paint = (x: number, y: number, color: Color, light: number) => {
    const at = (y * canvas.width + x) * 4;
    for (let i = 0; i < 3; i += 1) image.data[at + i] = color[i]! * light;
    image.data[at + 3] = 255;
  };
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const px = (x + 0.5 - canvas.width / 2) / (SIZE / 2);
      const py = (y + 0.5 - SIZE / 2) / (SIZE / 2);
      const flat = px * px + py * py;
      if (flat < 0.96) {
        const pz = Math.sqrt(1 - flat);
        const across = py + px * lean;
        const value = striped ? noise(0.3, across * 1.6) + noise(px, py) * 0.25 : noise(px, py);
        const pick = Math.floor(((value + 1) / 2) * colors.length);
        const color = colors[Math.min(colors.length - 1, Math.max(0, pick))]!;
        paint(x, y, color, 0.18 + 0.95 * Math.max(0, pz * 0.62 - px * 0.55 - py * 0.5));
      }
      if (ring) {
        const ry = (py + px * 0.18) / 0.26;
        const far = Math.hypot(px, ry);
        const inFront = ry > 0 || flat >= 0.96;
        if (far > 1.35 && far < 1.95 && Math.abs(far - 1.66) > 0.05 && inFront) {
          paint(x, y, ring, 0.55 + 0.35 * Math.sin(far * 26));
        }
      }
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
