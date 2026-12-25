import assert from "node:assert/strict";
import { test } from "node:test";

import {
  COLUMNS,
  createGame,
  emptyBoard,
  fall,
  fallMs,
  hardDrop,
  HIDDEN,
  hold,
  lock,
  move,
  rotate,
  ROWS,
  spotsOf,
  type Board,
  type Game,
  type Kind,
  type LilyEvent,
  type Piece,
} from "./logic.ts";

const half = () => 0.5;

/** The lowest rows of the pond; anything but a dot is filled. */
function boardOf(...rows: string[]): Board {
  const board = [...emptyBoard()];
  rows.forEach((line, i) =>
    [...line].forEach((mark, x) => {
      if (mark !== ".") board[(ROWS - rows.length + i) * COLUMNS + x] = { color: 0, bloom: false };
    }),
  );
  return board;
}

/** A piece of this kind as it starts, by asking the bag for it. */
function pieceOf(kind: Kind, x: number, y: number, turns = 0): Piece {
  let game = createGame(half);
  const piece = [game.piece, ...game.next, hold(game, half)!.next.at(-1)!].find(
    (one) => one.kind === kind,
  )!;
  game = { ...game, board: emptyBoard(), piece: { ...piece, x: 3, y: 10 } };
  for (let i = 0; i < turns; i += 1) game = rotate(game, 1)!;
  return { ...game.piece, x, y };
}
const gameWith = (board: Board, piece: Piece, more: Partial<Game> = {}): Game => ({
  ...createGame(half),
  board,
  piece,
  ...more,
});
const washed = (events: readonly LilyEvent[]) => events.find((event) => event.type === "washed");

test("each bag of seven holds every kind once", () => {
  let game = createGame(Math.random);
  const seen: Kind[] = [];
  for (let i = 0; i < 21; i += 1) {
    seen.push(game.piece.kind);
    game = { ...hardDrop(game, Math.random).game, board: emptyBoard() };
  }
  for (const from of [0, 7, 14]) assert.equal(new Set(seen.slice(from, from + 7)).size, 7);
});

test("one to four rows pay 100, 300, 500 and 800 times the level", () => {
  for (const [count, points] of [
    [1, 100],
    [2, 300],
    [3, 500],
    [4, 800],
  ] as const) {
    const rows = Array.from({ length: count }, () => "#########.");
    const board = boardOf("#.........", ...rows);
    const upright = pieceOf("I", 7, ROWS - 4, 1);
    const { events } = lock(gameWith(board, upright, { level: 2 }), half);
    assert.equal(washed(events)!.points, points * 2);
  }
});

test("rows above a clear sink by as many rows as went", () => {
  const board = boardOf("#.........", "#########.", ".#........", "#########.");
  const { game } = lock(gameWith(board, pieceOf("I", 7, ROWS - 4, 1)), half);
  const filled = game.board.flatMap((lily, at) =>
    lily ? [[at % COLUMNS, Math.floor(at / COLUMNS)]] : [],
  );
  assert.deepEqual(filled, [
    [0, ROWS - 2],
    [9, ROWS - 2],
    [1, ROWS - 1],
    [9, ROWS - 1],
  ]);
});

test("four rows twice in a row pay half as much again, plus the combo", () => {
  const four = () => boardOf("#.........", ...Array.from({ length: 4 }, () => "#########."));
  const first = lock(gameWith(four(), pieceOf("I", 7, ROWS - 4, 1)), half).game;
  assert.equal(first.backToBack, true);
  const { events } = lock({ ...first, board: four(), piece: pieceOf("I", 7, ROWS - 4, 1) }, half);
  assert.equal(washed(events)!.points, 800 * 1.5 + 50);
  assert.equal(washed(events)!.name, "Back-to-back Four");
});

test("a plain clear ends back-to-back and an empty lock ends the combo", () => {
  const board = boardOf("#.........", "#########.");
  const start = gameWith(board, pieceOf("I", 7, ROWS - 4, 1), { backToBack: true, combo: 2 });
  const after = lock(start, half).game;
  assert.equal(after.backToBack, false);
  assert.equal(after.combo, 3);
  assert.equal(lock({ ...after, board: emptyBoard() }, half).game.combo, -1);
});

test("an empty pond is an all clear", () => {
  const { events } = lock(gameWith(boardOf("######...."), pieceOf("I", 6, ROWS - 2)), half);
  assert.partialDeepStrictEqual(washed(events), { name: "All clear", points: 100 + 800 });
});

test("a T turned under an overhang is a T-spin double", () => {
  const board = boardOf("#..#......", "...#######", "#.########");
  // pointing left, resting over the slot
  let game = gameWith(board, pieceOf("T", 0, ROWS - 3, 1));
  assert.ok(spotsOf(game.piece).every(([x, y]) => board[y * COLUMNS + x] === null));
  game = rotate(game, 1)!;
  assert.equal(game.kick, 0);
  const { events } = lock(game, half);
  assert.partialDeepStrictEqual(washed(events), { name: "T-spin Double", points: 1200 });
});

test("a T moved into the same place without a turn is no T-spin", () => {
  const board = boardOf("#..#......", "...#######", "#.########");
  const { events } = lock(gameWith(board, pieceOf("T", 0, ROWS - 3, 2)), half);
  assert.partialDeepStrictEqual(washed(events), { name: "Double", points: 300 });
});

test("an open corner at the front makes it a mini", () => {
  const board = boardOf("..........", "#.#.......");
  // flat on the floor of row two, pointing up: both lower corners filled, one upper by the wall
  const wall = boardOf("#.........", "..........", "#.#.......");
  const piece = pieceOf("T", 0, ROWS - 3);
  assert.partialDeepStrictEqual(lock(gameWith(wall, piece, { kick: 0 }), half).events[1], {
    type: "spin",
    name: "Mini T-spin",
    points: 100,
  });
  assert.equal(lock(gameWith(board, piece, { kick: 0 }), half).events.length, 1);
  assert.partialDeepStrictEqual(lock(gameWith(wall, piece, { kick: 4 }), half).events[1], {
    name: "T-spin",
    points: 400,
  });
});

test("a mini T-spin single scores 200 and clears as a difficult line", () => {
  const board = boardOf(
    "...#......",
    "###...####",
    "...#.#....",
    "..........",
    "..........",
    "..........",
    "..........",
  );
  const piece = pieceOf("T", 3, ROWS - 7);
  assert.ok(spotsOf(piece).every(([x, y]) => board[y * COLUMNS + x] === null));
  const game = gameWith(board, piece, { kick: 0 });
  const { game: after, events } = lock(game, half);
  assert.partialDeepStrictEqual(washed(events), {
    name: "Mini T-spin Single",
    points: 200,
  });
  assert.equal(after.backToBack, true);
});

test("kicks follow the standard tables", () => {
  // off the left wall: an upright J has its empty column outside
  const upright = pieceOf("J", -1, 10, 1);
  assert.equal(rotate(gameWith(emptyBoard(), upright), 1)!.piece.x, 0);
  // off the floor: a flat I on the bottom row turns up into the pond
  const flat = gameWith(emptyBoard(), pieceOf("I", 3, ROWS - 2));
  const up = rotate(flat, 1)!;
  assert.deepEqual([up.piece.x, up.piece.y, up.kick], [4, ROWS - 4, 4]);
  // the other way, the same I takes the mirrored kick
  const down = rotate(flat, -1)!;
  assert.deepEqual([down.piece.x, down.piece.y, down.kick], [2, ROWS - 4, 3]);
});

test("four turns either way bring every kind back", () => {
  for (const kind of ["I", "O", "T", "S", "Z", "J", "L"] as const) {
    for (const turn of [1, -1] as const) {
      let game = gameWith(emptyBoard(), pieceOf(kind, 3, 10));
      const before = spotsOf(game.piece).map(String).sort();
      for (let i = 0; i < 4; i += 1) game = rotate(game, turn)!;
      assert.deepEqual(spotsOf(game.piece).map(String).sort(), before);
    }
  }
});

test("all SRS orientation transitions rotate both ways", () => {
  for (const kind of ["I", "T", "S", "Z", "J", "L"] as const) {
    for (let way = 0; way < 4; way += 1) {
      const start = gameWith(emptyBoard(), pieceOf(kind, 3, 10, way));
      assert.equal(rotate(start, 1)?.piece.way, (way + 1) % 4);
      assert.equal(rotate(start, -1)?.piece.way, (way + 3) % 4);
    }
  }
});

test("a drop pays two points a row", () => {
  const { game } = hardDrop(gameWith(emptyBoard(), pieceOf("O", 4, ROWS - 7)), half);
  assert.equal(game.score, 10);
});

test("hold swaps once for each piece and forgets the turn", () => {
  const start = rotate(createGame(half), 1)!;
  const once = hold(start, half)!;
  assert.equal(once.held!.way, 0);
  assert.equal(once.held!.kind, start.piece.kind);
  assert.equal(once.next.length, 5);
  assert.equal(hold(once, half), null);
  const later = hold(lock(once, half).game, half)!;
  assert.equal(later.piece.kind, start.piece.kind);
});

test("it ends when a new piece has no room, or one rests above the pond", () => {
  const tall = boardOf(...Array.from({ length: ROWS - 2 }, () => "....##...."));
  assert.equal(lock(gameWith(tall, pieceOf("I", 0, ROWS - 2)), half).game.over, true);
  const { game, events } = lock(gameWith(emptyBoard(), pieceOf("O", 0, HIDDEN - 2)), half);
  assert.equal(game.over, true);
  assert.deepEqual(events.at(-1), { type: "over" });
});

test("it gets faster every ten rows", () => {
  const board = boardOf("#.........", "#########.");
  const { game } = lock(gameWith(board, pieceOf("I", 7, ROWS - 4, 1), { rows: 9 }), half);
  assert.equal(game.level, 2);
  assert.equal(fallMs(1), 1000);
  assert.equal(Math.round(fallMs(2)), 793);
  assert.equal(fallMs(20), 16);
});

test("random play never breaks the pond", () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 40; round += 1) {
    let game = createGame(random);
    for (let i = 0; i < 4000 && !game.over; i += 1) {
      const way = Math.floor(random() * 7);
      if (way < 2) game = move(game, way ? 1 : -1) ?? game;
      else if (way < 4) game = rotate(game, way === 2 ? 1 : -1) ?? game;
      else if (way === 4) game = hold(game, random) ?? game;
      else if (way === 5) game = fall(game) ?? lock(game, random).game;
      else if (random() < 0.3) game = hardDrop(game, random).game;
      assert.equal(game.board.length, COLUMNS * ROWS);
      assert.equal(game.board.filter(Boolean).length % 2, 0);
    }
    assert.equal(game.over, true);
  }
});
