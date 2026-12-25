/** The rules of Lilyfall: the classic seven-piece game. No drawing, no clock. */

export const COLUMNS = 10;
/** Rows above the pond that are never drawn. A piece starts there and may be turned into them. */
export const HIDDEN = 4;
export const VISIBLE = 20;
export const ROWS = HIDDEN + VISIBLE;
const AHEAD = 5;
const LINES_PER_LEVEL = 10;

export type Random = () => number;
export type Spot = readonly [x: number, y: number];
export type Kind = "I" | "O" | "T" | "S" | "Z" | "J" | "L";

export interface Lily {
  readonly color: number;
  readonly bloom: boolean;
}
export type Board = readonly (Lily | null)[];

export interface Piece {
  readonly kind: Kind;
  readonly size: number;
  readonly cells: readonly Spot[];
  /** Quarter turns to the right from how it starts. */
  readonly way: number;
  readonly color: number;
  /** Which cell carries the flower. */
  readonly bloom: number;
  readonly x: number;
  readonly y: number;
}

export interface Placed extends Lily {
  readonly x: number;
  readonly y: number;
}

export interface Fall {
  readonly x: number;
  readonly from: number;
  readonly to: number;
}

export interface Game {
  readonly board: Board;
  readonly piece: Piece;
  readonly next: readonly Piece[];
  readonly held: Piece | null;
  readonly holdUsed: boolean;
  readonly bag: readonly Kind[];
  readonly score: number;
  readonly rows: number;
  readonly level: number;
  readonly combo: number;
  readonly backToBack: boolean;
  /** Which kick the last turn used, or null if the piece moved since. */
  readonly kick: number | null;
  readonly over: boolean;
}

export type LilyEvent =
  | { readonly type: "placed"; readonly cells: readonly Placed[]; readonly board: Board }
  | {
      readonly type: "washed";
      readonly cells: readonly Placed[];
      readonly rows: readonly number[];
      readonly chain: number;
      readonly points: number;
      readonly name: string;
      readonly falls: readonly Fall[];
      readonly board: Board;
    }
  /** A T-spin that cleared nothing. */
  | { readonly type: "spin"; readonly name: string; readonly points: number; readonly row: number }
  | { readonly type: "level"; readonly level: number }
  | { readonly type: "over" };

export interface Turn {
  readonly game: Game;
  readonly events: readonly LilyEvent[];
}

const SHAPES: Readonly<Record<Kind, { color: number; rows: readonly string[] }>> = {
  I: { color: 3, rows: ["....", "####", "....", "...."] },
  O: { color: 1, rows: ["##", "##"] },
  T: { color: 4, rows: [".#.", "###", "..."] },
  S: { color: 2, rows: [".##", "##.", "..."] },
  Z: { color: 5, rows: ["##.", ".##", "..."] },
  J: { color: 0, rows: ["#..", "###", "..."] },
  L: { color: 6, rows: ["..#", "###", "..."] },
};
const KINDS = Object.keys(SHAPES) as Kind[];

const pick = (random: Random, count: number) => Math.min(count - 1, Math.floor(random() * count));

export const emptyBoard = (): Board => Array<Lily | null>(COLUMNS * ROWS).fill(null);

/** Time for one row. The usual curve, down to one row a frame. */
export const fallMs = (level: number): number => {
  const at = Math.min(level, 20) - 1;
  return Math.max(16, 1000 * (0.8 - at * 0.007) ** at);
};

function createPiece(kind: Kind, bloom: number): Piece {
  const { color, rows } = SHAPES[kind];
  const cells = rows.flatMap((row, y) =>
    [...row].flatMap((mark, x): Spot[] => (mark === "#" ? [[x, y]] : [])),
  );
  const size = rows.length;
  const x = Math.floor((COLUMNS - size) / 2);
  return { kind, size, cells, way: 0, color, bloom, x, y: HIDDEN - 2 };
}

/** Every seven pieces hold each kind once. */
function takePiece(bag: readonly Kind[], random: Random): [Piece, readonly Kind[]] {
  const fresh = [...bag];
  if (fresh.length === 0) {
    fresh.push(...KINDS);
    for (let i = fresh.length - 1; i > 0; i -= 1) {
      const j = pick(random, i + 1);
      [fresh[i], fresh[j]] = [fresh[j]!, fresh[i]!];
    }
  }
  return [createPiece(fresh[0]!, pick(random, 4)), fresh.slice(1)];
}

export function createGame(random: Random): Game {
  let bag: readonly Kind[] = [];
  const pieces: Piece[] = [];
  for (let i = 0; i <= AHEAD; i += 1) {
    const [piece, rest] = takePiece(bag, random);
    pieces.push(piece);
    bag = rest;
  }
  const game: Game = {
    board: emptyBoard(),
    piece: pieces[0]!,
    next: pieces.slice(1),
    held: null,
    holdUsed: false,
    bag,
    score: 0,
    rows: 0,
    level: 1,
    combo: -1,
    backToBack: false,
    kick: null,
    over: false,
  };
  return enter(game, game.piece);
}

export const spotsOf = ({ cells, x, y }: Piece): Spot[] =>
  cells.map(([cx, cy]) => [cx + x, cy + y]);

const taken = (board: Board, x: number, y: number) =>
  x < 0 || x >= COLUMNS || y < 0 || y >= ROWS || board[y * COLUMNS + x] !== null;

const fits = (board: Board, piece: Piece) => spotsOf(piece).every(([x, y]) => !taken(board, x, y));

/** Puts a piece in play just above the pond, and a row lower at once if there is room. */
function enter(game: Game, piece: Piece): Game {
  if (!fits(game.board, piece)) return { ...game, piece, kick: null, over: true };
  const lower = { ...piece, y: piece.y + 1 };
  return { ...game, piece: fits(game.board, lower) ? lower : piece, kick: null };
}

function shifted(game: Game, dx: number, dy: number): Game | null {
  const piece = { ...game.piece, x: game.piece.x + dx, y: game.piece.y + dy };
  return !game.over && fits(game.board, piece) ? { ...game, piece, kick: null } : null;
}
export const move = (game: Game, dx: number): Game | null => shifted(game, dx, 0);
export const fall = (game: Game): Game | null => shifted(game, 0, 1);

// [cheesecake] the standard kick tables (SRS), with y pointing up as they are always printed
const SIDE_KICKS: readonly (readonly Spot[])[] = [
  [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  [
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ],
  [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  [
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ],
];
const LONG_KICKS: readonly (readonly Spot[])[] = [
  [
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, -1],
    [1, 2],
  ],
  [
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, 2],
    [2, -1],
  ],
];

function kicksOf(kind: Kind, from: number, to: number): readonly Spot[] {
  if (kind === "O") return [[0, 0]];
  if (kind !== "I") {
    return SIDE_KICKS[from]!.map(([x, y], i) => {
      const [tx, ty] = SIDE_KICKS[to]![i]!;
      return [x - tx, y - ty];
    });
  }
  // a turn to the left undoes the turn to the right that led here
  const right = to === (from + 1) % 4;
  const way = right ? from : to;
  const sign = right === way < 2 ? 1 : -1;
  return LONG_KICKS[way % 2]!.map(([x, y]) => [x * sign, y * sign]);
}

export function rotate(game: Game, turn: 1 | -1): Game | null {
  const { piece } = game;
  if (game.over) return null;
  const last = piece.size - 1;
  const cells = piece.cells.map(([x, y]): Spot => (turn === 1 ? [last - y, x] : [y, last - x]));
  const way = (piece.way + turn + 4) % 4;
  const kicks = kicksOf(piece.kind, piece.way, way);
  for (let kick = 0; kick < kicks.length; kick += 1) {
    const [dx, up] = kicks[kick]!;
    const turned = { ...piece, cells, way, x: piece.x + dx, y: piece.y - up };
    if (fits(game.board, turned)) return { ...game, piece: turned, kick };
  }
  return null;
}

export function ghostY({ board, piece }: Game): number {
  let { y } = piece;
  while (fits(board, { ...piece, y: y + 1 })) y += 1;
  return y;
}

const CORNERS: readonly Spot[] = [
  [0, 0],
  [2, 0],
  [2, 2],
  [0, 2],
];

/** Three filled corners after a turn make a T-spin; an open one at its front makes it a mini. */
function spinOf({ board, piece, kick }: Game): "full" | "mini" | null {
  if (piece.kind !== "T" || kick === null) return null;
  const filled = CORNERS.map(([x, y]) => taken(board, piece.x + x, piece.y + y));
  if (filled.filter(Boolean).length < 3) return null;
  const front = filled[piece.way]! && filled[(piece.way + 1) % 4]!;
  // the last kick, one across and two down, always counts in full
  return front || kick === 4 ? "full" : "mini";
}

const PLAIN = [0, 100, 300, 500, 800];
const FULL_SPIN = [400, 800, 1200, 1600];
const MINI_SPIN = [100, 200, 400];
const ALL_CLEAR = [0, 800, 1200, 1800, 2000];
const NAMES = ["", "Single", "Double", "Triple", "Four"];

/** Takes the full rows out and pays for them. `board` already has the piece in it. */
function clearRows(game: Game, board: Board, spin: "full" | "mini" | null, events: LilyEvent[]) {
  const rows: number[] = [];
  const cells: Placed[] = [];
  const falls: Fall[] = [];
  const left: (Lily | null)[] = [...emptyBoard()];
  for (let y = ROWS - 1; y >= 0; y -= 1) {
    const line = board.slice(y * COLUMNS, (y + 1) * COLUMNS);
    const full = line.every((lily) => lily !== null);
    if (full) rows.unshift(y);
    line.forEach((lily, x) => {
      if (lily === null) return;
      if (full) {
        cells.push({ ...lily, x, y });
        return;
      }
      const to = y + rows.length;
      left[to * COLUMNS + x] = lily;
      if (to !== y) falls.push({ x, from: y, to });
    });
  }
  const count = rows.length;
  const base = (spin === "full" ? FULL_SPIN : spin === "mini" ? MINI_SPIN : PLAIN)[count] ?? 0;
  const spinName = spin === null ? "" : spin === "mini" ? "Mini T-spin" : "T-spin";
  if (count === 0) {
    const points = base * game.level;
    if (spin) events.push({ type: "spin", name: spinName, points, row: game.piece.y });
    return { ...game, board, score: game.score + points, combo: -1 };
  }
  const hard = count === 4 || spin !== null;
  const again = hard && game.backToBack;
  const combo = game.combo + 1;
  const empty = left.every((lily) => lily === null);
  const bonus = empty ? (count === 4 && again ? 3200 : ALL_CLEAR[count]!) : 0;
  const points = (base * (again ? 1.5 : 1) + 50 * combo + bonus) * game.level;
  const total = game.rows + count;
  const level = Math.max(game.level, 1 + Math.floor(total / LINES_PER_LEVEL));
  const name = empty
    ? "All clear"
    : [again ? "Back-to-back" : "", spinName, spin || count > 1 ? NAMES[count]! : ""]
        .filter(Boolean)
        .join(" ");
  events.push({ type: "washed", cells, rows, chain: combo + 1, points, name, falls, board: left });
  if (level > game.level) events.push({ type: "level", level });
  const score = game.score + points;
  return { ...game, board: left, score, rows: total, level, combo, backToBack: hard };
}

export function lock(game: Game, random: Random): Turn {
  if (game.over) return { game, events: [] };
  const { color, bloom } = game.piece;
  const board = [...game.board];
  const cells = spotsOf(game.piece).map(([x, y], i): Placed => {
    const lily = { color, bloom: i === bloom };
    board[y * COLUMNS + x] = lily;
    return { ...lily, x, y };
  });
  const events: LilyEvent[] = [{ type: "placed", cells, board }];
  const settled = clearRows(game, board, spinOf({ ...game, board }), events);
  const [last, bag] = takePiece(settled.bag, random);
  const queue = [...settled.next, last];
  // resting wholly above the pond ends the game too
  const out = cells.every(({ y }) => y < HIDDEN);
  const ready: Game = { ...settled, next: queue.slice(1), bag, holdUsed: false, over: out };
  const after = out ? ready : enter(ready, queue[0]!);
  if (after.over) events.push({ type: "over" });
  return { game: after, events };
}

export function hardDrop(game: Game, random: Random): Turn {
  if (game.over) return { game, events: [] };
  const y = ghostY(game);
  const distance = y - game.piece.y;
  if (distance === 0) return lock(game, random);
  const piece = { ...game.piece, y };
  return lock({ ...game, piece, kick: null, score: game.score + distance * 2 }, random);
}

/** Swaps the piece with the held one, once for each piece. */
export function hold(game: Game, random: Random): Game | null {
  if (game.over || game.holdUsed) return null;
  const held = createPiece(game.piece.kind, game.piece.bloom);
  if (game.held) return enter({ ...game, held, holdUsed: true }, game.held);
  const [last, bag] = takePiece(game.bag, random);
  const queue = [...game.next, last];
  return enter({ ...game, held, holdUsed: true, next: queue.slice(1), bag }, queue[0]!);
}
