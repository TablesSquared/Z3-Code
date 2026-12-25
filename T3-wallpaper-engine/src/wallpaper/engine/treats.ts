/** What the user copied, as food: it floats in pieces, crumbles slowly, and the koi bite it away. */
import { wrapText, type Copied } from "./clipboard";
import type { Pellet, Pond } from "./pond";

const PICTURE_WIDTH = 150;
const PICTURE_HEIGHT = 120;
const PICTURE_CELL = 7;
const MOST_TEXT = 120;
const LETTER_WIDTH = 10;
const LETTER_HEIGHT = 19;
const MOST_TREATS = 3;
const FALL_SECONDS = 0.28;
/** One bite after the other is offered, so it lasts. */
const BITE_EVERY = 1.15;
const FIRST_BITES = 3;
const SOAK_SECONDS = 3;
const FALLS_APART_AT = 26;
const CRUMB_SECONDS = 1.9;

interface Tile {
  readonly column: number;
  readonly row: number;
  /** The bite this tile goes with. */
  readonly bite: number;
  /** Seconds from now until it comes off, `null` while it holds. */
  loose: number | null;
}

interface Crumb {
  readonly column: number;
  readonly row: number;
  x: number;
  y: number;
  readonly vx: number;
  readonly vy: number;
  /** Eaten ones shrink into the mouth, the others drift off and sink. */
  readonly eaten: boolean;
  age: number;
}

interface Treat {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly whole: HTMLCanvasElement;
  readonly left: HTMLCanvasElement;
  tiles: Tile[];
  crumbs: Crumb[];
  readonly bites: readonly { readonly x: number; readonly y: number; pellet: Pellet | null }[];
  offered: number;
  age: number;
  soak: number;
}

const SHARP = 2;

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * SHARP);
  canvas.height = Math.ceil(height * SHARP);
  const pen = canvas.getContext("2d")!;
  pen.scale(SHARP, SHARP);
  return { canvas, pen };
}

/** The thing cut into cells, with the cells that hold something. */
function cut(copied: Copied, dark: boolean) {
  if ("image" in copied) {
    const { image } = copied;
    const scale = Math.min(PICTURE_WIDTH / image.width, PICTURE_HEIGHT / image.height);
    const width = Math.max(PICTURE_CELL * 2, Math.round(image.width * scale));
    const height = Math.max(PICTURE_CELL * 2, Math.round(image.height * scale));
    const { canvas, pen } = makeCanvas(width, height);
    pen.drawImage(image, 0, 0, width, height);
    image.close();
    const cells: [number, number][] = [];
    for (let row = 0; row * PICTURE_CELL < height; row += 1) {
      for (let column = 0; column * PICTURE_CELL < width; column += 1) cells.push([column, row]);
    }
    return { canvas, width, height, cellWidth: PICTURE_CELL, cellHeight: PICTURE_CELL, cells };
  }
  const { text } = copied;
  const lines = wrapText(text.length > MOST_TEXT ? `${text.slice(0, MOST_TEXT)}…` : text);
  const longest = Math.max(1, ...lines.map((line) => [...line].length));
  const width = longest * LETTER_WIDTH;
  const height = Math.max(1, lines.length) * LETTER_HEIGHT;
  const { canvas, pen } = makeCanvas(width, height);
  pen.font = `700 17px ui-monospace, Consolas, monospace`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = dark ? "#ffe3b3" : "#7a3d12";
  const cells: [number, number][] = [];
  for (const [row, line] of lines.entries()) {
    const signs = [...line];
    const start = Math.floor((longest - signs.length) / 2);
    for (const [at, sign] of signs.entries()) {
      if (sign.trim() === "") continue;
      pen.fillText(sign, (start + at + 0.5) * LETTER_WIDTH, (row + 0.5) * LETTER_HEIGHT);
      cells.push([start + at, row]);
    }
  }
  return { canvas, width, height, cellWidth: LETTER_WIDTH, cellHeight: LETTER_HEIGHT, cells };
}

export function openTreats(pond: Pond, onSplash: (x: number, y: number, size: number) => void) {
  let treats: Treat[] = [];

  const offer = (treat: Treat, landed: boolean) => {
    const bite = treat.bites[treat.offered]!;
    treat.offered += 1;
    const x = treat.x + bite.x;
    const y = treat.y + bite.y;
    const land = landed ? pond.time : pond.time + FALL_SECONDS;
    bite.pellet = {
      x,
      y,
      x0: x,
      y0: y,
      born: pond.time,
      land,
      landed,
      eaten: -1,
      claim: 0,
      seed: treat.offered * 131,
    };
    pond.food.push(bite.pellet);
  };

  const crumble = (treat: Treat, tile: Tile, eaten: boolean) => {
    const { cellWidth, cellHeight } = treat;
    treat.left
      .getContext("2d")!
      .clearRect(tile.column * cellWidth, tile.row * cellHeight, cellWidth, cellHeight);
    const x = (tile.column + 0.5) * cellWidth - treat.width / 2;
    const y = (tile.row + 0.5) * cellHeight - treat.height / 2;
    const bite = treat.bites[tile.bite]!;
    const away = Math.atan2(y, x) + (Math.random() - 0.5) * 1.6;
    const speed = 4 + Math.random() * 11;
    treat.crumbs.push({
      column: tile.column,
      row: tile.row,
      x,
      y,
      eaten,
      age: 0,
      vx: eaten ? (bite.x - x) * 2.2 : Math.cos(away) * speed,
      vy: eaten ? (bite.y - y) * 2.2 : Math.sin(away) * speed,
    });
  };

  const live = (treat: Treat, dt: number) => {
    const before = treat.age;
    treat.age += dt;
    if (before < FALL_SECONDS && treat.age >= FALL_SECONDS) {
      onSplash(treat.x, treat.y, Math.min(treat.width, treat.height) / 2);
    }
    const due = FIRST_BITES + Math.floor((treat.age - FALL_SECONDS) / BITE_EVERY);
    while (treat.offered < Math.min(treat.bites.length, due)) offer(treat, true);
    for (const [at, bite] of treat.bites.entries()) {
      const { pellet } = bite;
      if (pellet === null) continue;
      if (pellet.eaten >= 0) {
        bite.pellet = null;
        onSplash(pellet.x, pellet.y, 3);
        for (const tile of treat.tiles) {
          if (tile.bite === at) tile.loose ??= Math.random() * 0.35;
        }
        continue;
      }
      // it floats for as long as there is something of it around
      const held = treat.tiles.some((tile) => tile.bite === at);
      if (!held) {
        pellet.land = -1000;
        bite.pellet = null;
      } else if (pellet.landed) {
        pellet.land = pond.time - 0.5;
        pellet.x = treat.x + bite.x;
        pellet.y = treat.y + bite.y;
      }
    }
    // the water takes the outside first, slowly at the start
    treat.soak += dt * Math.max(0, treat.age - SOAK_SECONDS) * (treat.tiles.length / 260 + 0.12);
    if (treat.age > FALLS_APART_AT) treat.soak += dt * 60;
    for (; treat.soak >= 1 && treat.tiles.length > 0; treat.soak -= 1) {
      let pick = treat.tiles[0]!;
      let farthest = -1;
      for (let tries = 0; tries < 5; tries += 1) {
        const tile = treat.tiles[Math.floor(Math.random() * treat.tiles.length)]!;
        const out = Math.hypot(
          ((tile.column + 0.5) * treat.cellWidth) / treat.width - 0.5,
          ((tile.row + 0.5) * treat.cellHeight) / treat.height - 0.5,
        );
        if (out > farthest) [pick, farthest] = [tile, out];
      }
      crumble(treat, pick, false);
      treat.tiles = treat.tiles.filter((tile) => tile !== pick);
    }
    treat.tiles = treat.tiles.filter((tile) => {
      if (tile.loose === null || (tile.loose -= dt) > 0) return true;
      crumble(treat, tile, Math.random() < 0.8);
      return false;
    });
    for (const crumb of treat.crumbs) {
      crumb.age += dt * (crumb.eaten ? 4 : 1);
      crumb.x += crumb.vx * dt;
      crumb.y += crumb.vy * dt;
    }
    treat.crumbs = treat.crumbs.filter(({ age }) => age < CRUMB_SECONDS);
  };

  return {
    add(copied: Copied, x: number, y: number, dark: boolean) {
      const { canvas, cells, ...shape } = cut(copied, dark);
      if (cells.length === 0) return;
      const { width, height, cellWidth, cellHeight } = shape;
      const copy = makeCanvas(width, height);
      copy.pen.drawImage(canvas, 0, 0, width, height);
      const many = Math.min(16, Math.max(3, Math.round((width * height) / 1100)));
      const order = cells.toSorted(() => Math.random() - 0.5).slice(0, many);
      const bites = order.map(([column, row]) => ({
        x: (column + 0.5) * cellWidth - width / 2,
        y: (row + 0.5) * cellHeight - height / 2,
        pellet: null,
      }));
      const tiles = cells.map(([column, row]) => {
        const tileX = (column + 0.5) * cellWidth - width / 2;
        const tileY = (row + 0.5) * cellHeight - height / 2;
        const far = bites.map((bite) => Math.hypot(bite.x - tileX, bite.y - tileY));
        return { column, row, bite: far.indexOf(Math.min(...far)), loose: null };
      });
      const treat: Treat = {
        x,
        y,
        ...shape,
        whole: canvas,
        left: copy.canvas,
        tiles,
        crumbs: [],
        bites,
        offered: 0,
        age: 0,
        soak: 0,
      };
      while (treat.offered < Math.min(FIRST_BITES, bites.length)) offer(treat, false);
      treats.push(treat);
      if (treats.length > MOST_TREATS) treats[0]!.age = Math.max(treats[0]!.age, FALLS_APART_AT);
    },
    advance(dt: number) {
      for (const treat of treats) live(treat, dt);
      treats = treats.filter(({ tiles, crumbs }) => tiles.length + crumbs.length > 0);
    },
    draw(pen: CanvasRenderingContext2D, sharp: number) {
      for (const treat of treats) {
        const { width, height, cellWidth, cellHeight, age } = treat;
        const fall = Math.min(1, age / FALL_SECONDS);
        const size = 1 + (1 - fall) * 0.5;
        const x = treat.x;
        const y = treat.y + Math.sin(age * 1.1) * 1.5;
        pen.setTransform(sharp * size, 0, 0, sharp * size, x * sharp, y * sharp);
        pen.globalAlpha = fall;
        pen.drawImage(treat.left, -width / 2, -height / 2, width, height);
        for (const crumb of treat.crumbs) {
          const share = crumb.age / CRUMB_SECONDS;
          const shrink = crumb.eaten ? 1 - share : 1 - share * 0.55;
          pen.globalAlpha = (1 - share) ** (crumb.eaten ? 0.5 : 1);
          pen.drawImage(
            treat.whole,
            crumb.column * cellWidth * SHARP,
            crumb.row * cellHeight * SHARP,
            cellWidth * SHARP,
            cellHeight * SHARP,
            crumb.x - (cellWidth * shrink) / 2,
            crumb.y - (cellHeight * shrink) / 2,
            cellWidth * shrink,
            cellHeight * shrink,
          );
        }
      }
      pen.globalAlpha = 1;
      pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    },
    get spots() {
      return treats.map(({ x, y, width, height }) => ({
        x,
        y,
        reach: Math.max(width, height) / 2 + 24,
      }));
    },
  };
}
