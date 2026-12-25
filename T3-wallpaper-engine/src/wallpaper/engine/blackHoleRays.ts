// Ray table after "black-hole" of ascii.rest (MIT, github.com/bas3line/ascii): the light is traced
// through bent space once, then only the gas turns.
const DISTANCE = 30;
export const INNER = 2.1;
export const OUTER = 9;
const TILT = 0.2;
export const BANDS = 12;
const TURNS = 256;
const PATHS = 1100;
const WIDEST = 12;
const STEP = 0.025;
/** Rays per cell, across and down. */
const ACROSS = 2;
const DOWN = 3;

/** How large the shadow looks from here, as a tangent, like `cell` below. */
export const SHADOW = 0.0855;
/** Half the width and height that the disk fills. */
export const REACH = { x: 0.33, y: 0.17 } as const;

function paths(): Float32Array[] {
  const bend = (u: number) => 1.5 * u * u - u;
  return Array.from({ length: PATHS }, (_, n) => {
    const b = ((n + 0.5) / PATHS) * WIDEST;
    let u = 1 / DISTANCE;
    let w = Math.sqrt(1 - (b / DISTANCE) ** 2) / b;
    const path = [u];
    while (u < 1 && (u > 1 / (OUTER + 1) || w > 0)) {
      const k1 = w;
      const l1 = bend(u);
      const k2 = w + (STEP / 2) * l1;
      const l2 = bend(u + (STEP / 2) * k1);
      const k3 = w + (STEP / 2) * l2;
      const l3 = bend(u + (STEP / 2) * k2);
      const k4 = w + STEP * l3;
      const l4 = bend(u + STEP * k3);
      u += (STEP / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
      w += (STEP / 6) * (l1 + 2 * l2 + 2 * l3 + l4);
      path.push(u);
    }
    return Float32Array.from(path);
  });
}

export interface LitCell {
  /** Cells from the hole's middle. */
  readonly x: number;
  readonly y: number;
  /** Four numbers for each crossing of the disk: ring, share of the next ring, angle, light. */
  readonly light: Float32Array;
}

/** The cells the disk lights. `cell` is a cell's size as a tangent, `roll` turns the view. */
export function traceDisk(cell: { width: number; height: number }, roll: number): LitCell[] {
  const s = Math.sin(TILT);
  const c = Math.cos(TILT);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const table = paths();
  const lit: LitCell[] = [];
  const halfX = Math.ceil((REACH.x * Math.abs(cr) + REACH.y * Math.abs(sr)) / cell.width);
  const halfY = Math.ceil((REACH.y * Math.abs(cr) + REACH.x * Math.abs(sr)) / cell.height);
  for (let row = -halfY; row <= halfY; row += 1) {
    for (let column = -halfX; column <= halfX; column += 1) {
      const light: number[] = [];
      for (let ray = 0; ray < ACROSS * DOWN; ray += 1) {
        const sx = (column - 0.5 + ((ray % ACROSS) + 0.5) / ACROSS) * cell.width;
        const sy = -(row - 0.5 + (Math.floor(ray / ACROSS) + 0.5) / DOWN) * cell.height;
        const x = sx * cr - sy * sr;
        const y = sx * sr + sy * cr;
        const n = Math.hypot(x, y, 1);
        const d1 = (y * c - s) / n;
        const d2 = (y * s + c) / n;
        const out = d1 * s - d2 * c;
        const side = Math.sqrt(1 - out * out);
        const e0 = x / n / side;
        const e1 = (d1 - out * s) / side;
        const e2 = (d2 + out * c) / side;
        const path = table[Math.min(PATHS - 1, Math.floor((DISTANCE * side * PATHS) / WIDEST))]!;
        const end = Math.min((path.length - 1) * STEP, 5.6);
        let seen = 1;
        let angle = (Math.atan2(-s, e1) + 2 * Math.PI) % Math.PI;
        for (; angle < end; angle += Math.PI) {
          const p = angle / STEP;
          const q = Math.floor(p);
          const r = 1 / (path[q]! + (path[q + 1]! - path[q]!) * (p - q));
          if (r <= INNER || r >= OUTER) continue;
          const phi = Math.atan2(Math.sin(angle) * e2 - Math.cos(angle) * c, Math.sin(angle) * e0);
          const edge = Math.min(1, (r - INNER) / 0.35) * (1 - ((r - INNER) / (OUTER - INNER)) ** 2);
          const nearer = 1 - 0.62 * Math.cos(phi);
          const place = ((r - INNER) / (OUTER - INNER)) * (BANDS - 1);
          const ring = Math.min(BANDS - 2, Math.floor(place));
          light.push(
            ring,
            place - ring,
            phi,
            (seen * edge * nearer * (INNER / r) ** 1.3) / (ACROSS * DOWN),
          );
          seen *= 0.45;
        }
      }
      if (light.length > 0) lit.push({ x: column, y: row, light: Float32Array.from(light) });
    }
  }
  return lit;
}

export interface GasRing {
  readonly glow: Float32Array;
  /** Turns a minute; the inner rings lap the outer ones. */
  readonly turns: number;
}

/** Each ring's gas is a sum of whole waves, so it closes. */
export function gasRings(random: () => number): GasRing[] {
  return Array.from({ length: BANDS }, (_, band) => {
    const r = INNER + ((OUTER - INNER) * band) / (BANDS - 1);
    const waves = [2, 3, 5, 8, 13].map((k) => ({
      k,
      from: random() * 2 * Math.PI,
      high: (0.5 + random()) / Math.sqrt(k),
    }));
    const raw = Array.from({ length: TURNS }, (_unused, i) =>
      waves.reduce(
        (sum, { k, from, high }) => sum + high * Math.sin((k * 2 * Math.PI * i) / TURNS + from),
        0,
      ),
    );
    const low = Math.min(...raw);
    const span = Math.max(...raw) - low;
    return {
      glow: Float32Array.from(raw, (value) => 0.35 + (0.65 * (value - low)) / span),
      turns: Math.max(1, Math.round(7 * (INNER / r) ** 1.5)),
    };
  });
}

/** How bright the gas of a ring is at an angle. */
export function glowAt(ring: GasRing, angle: number): number {
  const i = Math.floor((angle / (2 * Math.PI)) * TURNS) % TURNS;
  return ring.glow[i < 0 ? i + TURNS : i]!;
}
