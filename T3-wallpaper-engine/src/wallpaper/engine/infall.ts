/** A thing on its way into the hole, cut into tiles that each fall on their own. */
export interface Victim {
  readonly picture: HTMLCanvasElement;
  /** Tile size on screen and in the picture. */
  readonly tile: number;
  readonly cut: number;
  readonly pieces: Piece[];
  /** Pull, set so that everything needs about the same time from where it was dropped. */
  readonly pull: number;
  /** Where the uncut thing lies while it hangs. */
  readonly whole: { x: number; y: number; width: number; height: number };
  age: number;
}

export interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  readonly sx: number;
  readonly sy: number;
}

/** Seconds a thing hangs in space before it starts to fall. */
export const HANG = 0.5;
const FALL_SECONDS = 3.6;
const LAST_SECONDS = 9;

/** Cuts `picture` into tiles around `x`, `y`, seen from the hole's middle. Clear tiles are left out. */
export function cutUp(
  picture: HTMLCanvasElement,
  size: { width: number; height: number },
  tile: number,
  x: number,
  y: number,
): Victim {
  const columns = Math.max(1, Math.round(size.width / tile));
  const rows = Math.max(1, Math.round(size.height / tile));
  const cut = picture.width / columns;
  const small = document.createElement("canvas");
  small.width = columns;
  small.height = rows;
  const context = small.getContext("2d")!;
  context.drawImage(picture, 0, 0, columns, rows);
  const alpha = context.getImageData(0, 0, columns, rows).data;
  const far = Math.max(120, Math.hypot(x, y));
  const pull = ((Math.PI / 2 / FALL_SECONDS) ** 2 * far ** 3) / 2;
  const speed = 0.5 * Math.sqrt(pull / far);
  const pieces: Piece[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (alpha[(row * columns + column) * 4 + 3]! < 12) continue;
      pieces.push({
        x: x + (column - columns / 2) * tile,
        y: y + (row - rows / 2) * tile,
        // [cheesecake] sideways, along with the gas, so it spirals in
        vx: (y / far) * speed,
        vy: (-x / far) * speed,
        sx: column * cut,
        sy: row * cut,
      });
    }
  }
  const whole = {
    x: x - ((columns + 1) / 2) * tile,
    y: y - ((rows + 1) / 2) * tile,
    width: columns * tile,
    height: rows * tile,
  };
  return { picture, tile, cut, pieces, pull, whole, age: 0 };
}

/**
 * Moves the pieces and drops the swallowed ones; returns how many. Every piece feels the pull at its
 * own place, so the near side runs ahead: the thing stretches by itself, then tears apart.
 */
export function fall(victim: Victim, dt: number, radius: number): number {
  victim.age += dt;
  if (victim.age < HANG) return 0;
  const { pieces } = victim;
  const pull = victim.pull * (1 + ((victim.age - HANG) / 4) ** 2);
  const late = victim.age > LAST_SECONDS;
  let kept = 0;
  const steps = Math.max(1, Math.ceil(dt / 0.02));
  const h = dt / steps;
  for (const piece of pieces) {
    let swallowed = false;
    for (let i = 0; i < steps && !swallowed; i += 1) {
      const r = Math.hypot(piece.x, piece.y);
      swallowed = late || r < radius;
      const g = pull / Math.max(r, radius) ** 3;
      piece.vx -= piece.x * g * h;
      piece.vy -= piece.y * g * h;
      if (r < radius * 4) {
        // [cheesecake] gas brakes what passes close, or it would swing back out
        const drag = Math.exp(-1.8 * h);
        const shake = (1 - r / (radius * 4)) * 700 * h;
        piece.vx = piece.vx * drag + (Math.random() - 0.5) * shake;
        piece.vy = piece.vy * drag + (Math.random() - 0.5) * shake;
      }
      piece.x += piece.vx * h;
      piece.y += piece.vy * h;
    }
    if (!swallowed) pieces[kept++] = piece;
  }
  const eaten = pieces.length - kept;
  pieces.length = kept;
  return eaten;
}
