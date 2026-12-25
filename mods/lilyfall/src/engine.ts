/**
 * Runs a game of Lilyfall on one canvas: gravity, held keys and the washing animations. The frame
 * loop only goes while something can move.
 */
import { dot, MONO, textSprite } from "./ascii.ts";
import { lilySprite, pondSprite, TONES } from "./art.ts";
import {
  COLUMNS,
  createGame,
  fall,
  fallMs,
  ghostY,
  hardDrop,
  HIDDEN,
  hold as holdPiece,
  lock,
  move,
  rotate,
  spotsOf,
  type Board,
  type Fall,
  type Game,
  type LilyEvent,
  type Piece,
  type Placed,
  type Turn,
  VISIBLE,
} from "./logic.ts";
import type { LilySound } from "./sound.ts";

export interface Labels {
  readonly score: string;
  readonly best: string;
  readonly level: string;
  readonly next: string;
  readonly hold: string;
  readonly freed: string;
  readonly rate: string;
}

export interface Look {
  readonly style: Z3Look["style"];
  readonly light: boolean;
  readonly reducedMotion: boolean;
  /** The panel's text color. */
  readonly color: string;
}

export interface Hooks {
  /** The score rose by this much. */
  readonly scored: (gained: number) => void;
  readonly over: (score: number, best: number) => void;
}

const FRAME_MS = 1000 / 60;
const REPEAT_WAIT_MS = 150;
const REPEAT_MS = 40;
const SOFT_MS = 45;
const LOCK_MS = 500;
const LOCK_RESETS = 15;
const BURST_MS = 190;
const SINK_MS = 190;
const MOST_PARTICLES = 240;
const GLYPHS = ["✿", "❀", "*", "o", "•", "~"];
const PAD = 6;
const GAP = 10;

/** One stretch of animation: the board it shows, and what is special about it. */
type Phase =
  | { readonly kind: "burst"; readonly board: Board; readonly rows: readonly number[] }
  | { readonly kind: "sink"; readonly board: Board; readonly falls: readonly Fall[] };

interface Step {
  readonly phase: Phase;
  readonly ms: number;
  /** Once, as it starts. */
  readonly start?: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  readonly life: number;
  readonly sway: number;
  readonly image: HTMLCanvasElement;
}

interface Popup {
  age: number;
  readonly x: number;
  readonly y: number;
  readonly image: HTMLCanvasElement;
}

/** Everything in device pixels. */
interface Layout {
  readonly dpr: number;
  readonly width: number;
  readonly height: number;
  readonly cell: number;
  readonly wellX: number;
  readonly wellY: number;
  readonly hudX: number;
  readonly hudW: number;
}

const without = (board: Board, cells: readonly Placed[]): Board => {
  const next = [...board];
  for (const { x, y } of cells) next[y * COLUMNS + x] = null;
  return next;
};

export class Engine {
  private readonly context: CanvasRenderingContext2D;
  private game: Game;
  private best = 0;
  private running = false;
  private started = false;
  private evil = false;
  private freed = 0;
  private layout: Layout | null = null;
  private pond: HTMLCanvasElement | null = null;
  private readonly sprites = new Map<string, HTMLCanvasElement>();
  private readonly glyphs = new Map<string, HTMLCanvasElement>();
  private frame = 0;
  private last = 0;
  private dirty = true;
  private gravity = 0;
  private locking = 0;
  private resets = 0;
  private held = 0;
  private heldFor = 0;
  private soft = false;
  private steps: Step[] = [];
  private stepAge = 0;
  private particles: Particle[] = [];
  private popups: Popup[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly sound: LilySound,
    private readonly hooks: Hooks,
    private readonly labels: Labels,
    private look: Look,
    private readonly random: () => number = Math.random,
  ) {
    this.context = canvas.getContext("2d")!;
    this.game = createGame(random);
  }

  setLook(look: Look): void {
    this.look = look;
    this.build();
    this.redraw();
  }

  setBest(best: number): void {
    this.best = best;
    this.redraw();
  }

  setEvil(evil: boolean): void {
    this.evil = evil;
    this.redraw();
  }

  /** How many characters this run has paid for. */
  get earned(): number {
    return this.freed;
  }

  resize(width: number, height: number, dpr: number): void {
    if (width < 40 || height < 40) return;
    const compact = width < 440;
    const hud = compact ? 76 : 0;
    const rough = Math.floor((height - PAD * 2) / VISIBLE);
    const hudW = compact ? hud : Math.round(Math.min(200, Math.max(120, rough * 6)));
    const css = Math.min(rough, Math.floor((width - PAD * 2 - GAP - hudW) / COLUMNS));
    const cell = Math.max(4, Math.floor(css * dpr));
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    const total = cell * COLUMNS + Math.round((GAP + hudW) * dpr);
    const wellX = Math.round((w - total) / 2);
    this.layout = {
      dpr,
      width: w,
      height: h,
      cell,
      wellX,
      wellY: Math.round((h - cell * VISIBLE) / 2),
      hudX: wellX + cell * COLUMNS + Math.round(GAP * dpr),
      hudW: Math.round(hudW * dpr),
    };
    this.canvas.width = w;
    this.canvas.height = h;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.particles = [];
    this.popups = [];
    this.build();
    this.redraw();
  }

  start(): void {
    this.started = true;
    this.game = createGame(this.random);
    this.freed = 0;
    this.steps = [];
    this.particles = [];
    this.popups = [];
    this.gravity = this.locking = this.resets = this.held = 0;
    this.soft = false;
    this.run();
  }

  run(): void {
    this.running = true;
    this.redraw();
  }

  pause(): void {
    this.running = false;
    this.held = 0;
    this.soft = false;
    this.stopLoop();
    this.sound.rest();
    this.draw();
  }

  destroy(): void {
    this.running = false;
    this.steps = [];
    this.particles = [];
    this.popups = [];
    this.stopLoop();
  }

  private get playable(): boolean {
    return this.running && !this.game.over && this.steps.length === 0;
  }

  /** The game is lost and its last wash is done, so only petals still move. */
  private get ending(): boolean {
    return this.game.over && this.steps.length === 0;
  }

  /** Left is -1. Repeats while held. */
  press(dx: -1 | 1): void {
    if (!this.running) return;
    this.held = dx;
    this.heldFor = -REPEAT_WAIT_MS;
    this.shift(dx);
  }

  release(dx: -1 | 1): void {
    if (this.held === dx) this.held = 0;
  }

  setSoft(soft: boolean): void {
    if (soft && !this.soft) this.gravity = Infinity;
    this.soft = soft && this.running;
  }

  turn(way: 1 | -1): void {
    if (!this.playable) return;
    if (this.apply(rotate(this.game, way))) this.sound.turn();
  }

  drop(): void {
    if (this.playable) this.settle(hardDrop(this.game, this.random));
  }

  hold(): void {
    if (!this.playable) return;
    this.apply(holdPiece(this.game, this.random));
  }

  private shift(dx: number): void {
    if (this.playable) this.apply(move(this.game, dx));
  }

  private apply(moved: Game | null): boolean {
    if (!moved) return false;
    this.game = moved;
    if (this.resets < LOCK_RESETS && this.locking > 0) {
      this.locking = 0;
      this.resets += 1;
    }
    this.redraw();
    if (moved.over) this.finish();
    return true;
  }

  private settle({ game, events }: Turn): void {
    const before = this.game.score;
    let board = this.game.board;
    this.game = game;
    this.gravity = this.locking = this.resets = 0;
    const quick = this.look.reducedMotion;
    for (const event of events) board = this.show(event, board, quick);
    const gained = game.score - before;
    if (gained > 0) {
      if (this.evil) this.freed += gained;
      this.hooks.scored(gained);
    }
    this.redraw();
    if (this.steps.length === 0) this.finish();
    else this.steps[0]!.start?.();
  }

  /** Queues what an event looks and sounds like, and gives the board after it. */
  private show(event: LilyEvent, board: Board, quick: boolean): Board {
    switch (event.type) {
      case "placed":
        this.sound.place();
        return event.board;
      case "washed": {
        const bare = without(board, event.cells);
        const { chain, points, cells } = event;
        this.steps.push({
          phase: { kind: "burst", board: bare, rows: event.rows },
          ms: quick ? 90 : BURST_MS,
          start: () => {
            this.sound.wash(chain, 0.05);
            this.burst(cells);
            const row = event.rows[0]!;
            this.popup(chain > 1 ? `+${points}  x${chain}` : `+${points}`, row, chain);
            // the name goes over the points
            if (event.name) this.popup(event.name, Math.max(row, HIDDEN + 3) - 2, chain);
          },
        });
        this.steps.push({
          phase: { kind: "sink", board: event.board, falls: event.falls },
          ms: quick ? 60 : SINK_MS,
        });
        return event.board;
      }
      case "spin":
        this.sound.turn();
        this.popup(`${event.name} +${event.points}`, event.row, 1);
        return board;
      case "level":
        this.sound.level();
        return board;
      case "over":
        return board;
    }
  }

  private finish(): void {
    if (!this.game.over || !this.running) return;
    this.running = false;
    this.sound.over();
    const { score } = this.game;
    const before = this.best;
    this.best = Math.max(before, score);
    this.hooks.over(score, before);
    this.redraw();
  }

  private redraw(): void {
    this.dirty = true;
    this.wake();
  }

  private wake(): void {
    if (this.frame !== 0 || this.layout === null) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private readonly tick = (now: number): void => {
    this.frame = 0;
    const passed = now - this.last;
    // [cheesecake] a fast screen calls more often than the game needs
    if (passed < FRAME_MS - 2 && !this.dirty) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    const ms = Math.min(50, Math.max(0, passed));
    this.last = now;
    this.advance(ms);
    if (this.dirty) this.draw();
    const moving =
      this.running || (this.ending && (this.particles.length > 0 || this.popups.length > 0));
    if (moving && this.frame === 0) this.frame = requestAnimationFrame(this.tick);
  };

  private advance(ms: number): void {
    // [cheesecake] a pause freezes the washing too
    if (!this.running && !this.ending) return;
    if (this.particles.length > 0 || this.popups.length > 0) {
      this.drift(ms);
      this.dirty = true;
    }
    const step = this.steps[0];
    if (step) {
      this.stepAge += ms;
      this.dirty = true;
      if (this.stepAge < step.ms) return;
      this.stepAge = 0;
      this.steps.shift();
      if (this.steps.length === 0) this.finish();
      else this.steps[0]!.start?.();
      return;
    }
    if (!this.running) return;
    if (this.held !== 0) {
      this.heldFor += ms;
      while (this.heldFor >= REPEAT_MS) {
        this.heldFor -= REPEAT_MS;
        this.shift(this.held);
      }
    }
    const lower = fall(this.game);
    if (!lower) {
      this.gravity = 0;
      this.locking += ms;
      if (this.locking >= LOCK_MS) this.settle(lock(this.game, this.random));
      return;
    }
    const slow = fallMs(this.game.level);
    const every = this.soft ? Math.min(SOFT_MS, Math.max(16, slow / 20)) : slow;
    this.gravity = Math.min(this.gravity + ms, every);
    if (this.gravity < every) return;
    this.gravity = 0;
    this.locking = 0;
    this.game = lower;
    if (this.soft) {
      this.game = { ...this.game, score: this.game.score + 1 };
      if (this.evil) this.freed += 1;
      this.hooks.scored(1);
    }
    this.dirty = true;
  }

  private drift(ms: number): void {
    const { cell } = this.layout!;
    const s = ms / 1000;
    this.particles = this.particles.filter((p) => {
      p.age += ms;
      p.vy += cell * 7 * s;
      p.vx *= 1 - 1.6 * s;
      p.x += (p.vx + Math.sin(p.age / 140 + p.sway) * cell * 2) * s;
      p.y += p.vy * s;
      return p.age < p.life;
    });
    this.popups = this.popups.filter((p) => (p.age += ms) < 1200);
  }

  private burst(cells: readonly Placed[]): void {
    const layout = this.layout;
    if (!layout || this.look.reducedMotion) return;
    const { cell, wellX, wellY } = layout;
    const each = cells.length > 40 ? 2 : 3;
    for (const { x, y, color } of cells) {
      for (let i = 0; i < each && this.particles.length < MOST_PARTICLES; i += 1) {
        this.particles.push({
          x: wellX + (x + 0.5) * cell,
          y: wellY + (y - HIDDEN + 0.5) * cell,
          vx: (Math.random() - 0.5) * cell * 9,
          vy: -Math.random() * cell * 6,
          age: 0,
          life: 600 + Math.random() * 600,
          sway: Math.random() * 6,
          image: this.glyph(color, Math.floor(Math.random() * GLYPHS.length)),
        });
      }
    }
  }

  private glyph(color: number, shape: number): HTMLCanvasElement {
    const key = `${color}:${shape}`;
    let made = this.glyphs.get(key);
    if (!made) {
      const { fill, shade, glint } = TONES[color]!;
      const size = Math.max(11 * this.layout!.dpr, this.layout!.cell * 0.85);
      made = this.look.light
        ? textSprite(GLYPHS[shape]!, size, shade)
        : textSprite(GLYPHS[shape]!, size, shape % 2 ? glint : fill);
      this.glyphs.set(key, made);
    }
    return made;
  }

  private popup(text: string, row: number, chain: number): void {
    const layout = this.layout;
    if (!layout) return;
    const { cell, dpr, wellX, wellY } = layout;
    const size = Math.max(13 * dpr, cell * (0.9 + Math.min(4, chain - 1) * 0.22));
    this.popups.push({
      age: 0,
      x: wellX + (cell * COLUMNS) / 2,
      y: wellY + Math.max(2, row - HIDDEN - 1) * cell,
      image: textSprite(text, size, chain > 1 ? "#ffd84a" : "#ffffff", "#10222b", cell * COLUMNS),
    });
  }

  private build(): void {
    const layout = this.layout;
    this.sprites.clear();
    this.glyphs.clear();
    if (!layout) return;
    const { light } = this.look;
    this.pond = pondSprite(layout.cell, COLUMNS, VISIBLE, light);
  }

  private lily(size: number, color: number, bloom: boolean): HTMLCanvasElement {
    const key = `${size}:${color}:${bloom}`;
    let made = this.sprites.get(key);
    if (!made) {
      made = lilySprite(size, color, bloom, this.look.style, this.look.light);
      this.sprites.set(key, made);
    }
    return made;
  }

  private draw(): void {
    const { layout, context: c, game } = this;
    if (!layout || !this.pond) return;
    this.dirty = false;
    const { cell, wellX, wellY, width, height, dpr } = layout;
    c.clearRect(0, 0, width, height);
    c.drawImage(this.pond, wellX, wellY);
    const step = this.steps[0];
    const done = step ? Math.min(1, this.stepAge / step.ms) : 0;
    c.save();
    c.beginPath();
    c.rect(wellX, wellY, cell * COLUMNS, cell * VISIBLE);
    c.clip();
    this.drawBoard(step?.phase ?? null, done);
    if (!step && this.started && !game.over) this.drawPiece();
    c.restore();
    c.strokeStyle = this.look.light ? "#4f9aa8" : "#3d8794";
    c.lineWidth = Math.max(1, Math.round(1.5 * dpr));
    c.beginPath();
    c.roundRect(wellX - 1, wellY - 1, cell * COLUMNS + 2, cell * VISIBLE + 2, 4 * dpr);
    c.stroke();
    this.drawHud();
    for (const p of this.particles) {
      c.globalAlpha = Math.min(1, (1 - p.age / p.life) * 2);
      c.drawImage(p.image, p.x - p.image.width / 2, p.y - p.image.height / 2);
    }
    for (const p of this.popups) {
      const rise = this.look.reducedMotion ? 0 : Math.min(1, p.age / 1200) * cell * 2;
      c.globalAlpha = Math.min(1, (1200 - p.age) / 300);
      c.drawImage(p.image, p.x - p.image.width / 2, p.y - rise - p.image.height / 2);
    }
    c.globalAlpha = 1;
  }

  private drawBoard(phase: Phase | null, done: number): void {
    const { context: c } = this;
    const { cell, wellX, wellY } = this.layout!;
    const board = phase?.board ?? this.game.board;
    const from = new Map(
      phase?.kind === "sink" ? phase.falls.map((f) => [f.to * COLUMNS + f.x, f.from]) : [],
    );
    const top = wellY - HIDDEN * cell;
    for (let at = 0; at < board.length; at += 1) {
      const lily = board[at];
      if (!lily) continue;
      const x = at % COLUMNS;
      let y = Math.floor(at / COLUMNS);
      const start = from.get(at);
      if (start !== undefined) y = start + (y - start) * done * done;
      c.drawImage(this.lily(cell, lily.color, lily.bloom), wellX + x * cell, top + y * cell);
    }
    if (phase?.kind === "burst") {
      c.globalAlpha = (1 - done) * 0.7;
      c.fillStyle = "#ffffff";
      for (const row of phase.rows) c.fillRect(wellX, top + row * cell, cell * COLUMNS, cell);
      c.globalAlpha = 1;
    }
  }

  private drawPiece(): void {
    const { context: c, game } = this;
    const { cell, wellX, wellY, dpr } = this.layout!;
    const { piece } = game;
    const top = wellY - HIDDEN * cell;
    const down = ghostY(game) - piece.y;
    const spots = spotsOf(piece);
    const tone = TONES[piece.color]!;
    c.strokeStyle = this.look.light ? tone.shade : tone.glint;
    c.lineWidth = Math.max(1.5, 1.5 * dpr);
    const inset = c.lineWidth;
    if (down > 0) {
      for (const [x, y] of spots) {
        c.beginPath();
        c.roundRect(
          wellX + x * cell + inset,
          top + (y + down) * cell + inset,
          cell - inset * 2,
          cell - inset * 2,
          cell * 0.3,
        );
        c.stroke();
      }
    }
    spots.forEach(([x, y], i) => {
      c.drawImage(
        this.lily(cell, piece.color, i === piece.bloom),
        wellX + x * cell,
        top + y * cell,
      );
    });
  }

  private text(
    text: string,
    x: number,
    y: number,
    px: number,
    color: string,
    weight = 700,
  ): number {
    const { context: c } = this;
    const { dpr, hudW } = this.layout!;
    c.font = `${weight} ${Math.round(px * dpr)}px ${MONO}`;
    c.textBaseline = "top";
    c.fillStyle = color;
    c.fillText(text, x, y, hudW);
    return Math.round(px * dpr * 1.25);
  }

  /** A number with its name over it, or beside it where the stage is short. */
  private drawHud(): void {
    const { context: c, game, labels, look } = this;
    const { cell, dpr, hudX: x, hudW, wellY } = this.layout!;
    const ink = look.color;
    const soft = look.light ? "#4a5a63" : "#a3bcc4";
    const px = (css: number) => Math.round(css * dpr);
    const tall = cell * VISIBLE;
    const roomy = tall >= px(380);
    const short = tall < px(280);
    const gap = px(roomy ? 10 : short ? 2 : 4);
    let y = wellY;
    const stat = (name: string, value: number, size: number) => {
      y += this.text(name, x, y, 11, soft, 400);
      y += this.text(String(value), x, y, size, ink) + gap;
    };
    const big = hudW > px(100) ? 26 : 19;
    stat(labels.score, game.score, roomy ? big : 16);
    const best = Math.max(this.best, game.score);
    if (short) {
      y += this.text(`${labels.best} ${best}`, x, y, 11, soft, 400);
      y += this.text(`${labels.level} ${game.level}`, x, y, 11, soft, 400) + gap;
    } else {
      stat(labels.best, best, roomy ? 15 : 13);
      stat(labels.level, game.level, roomy ? 15 : 13);
    }
    y += this.text(labels.next, x, y, 11, soft, 400) + px(2);
    const mini = Math.max(px(6), Math.min(px(14), Math.floor(cell * 0.6)));
    for (const piece of game.next.slice(0, short ? 2 : tall >= px(520) ? 5 : 3)) {
      y += this.preview(piece, x, y, mini) + Math.round(mini * 0.6);
    }
    y += gap;
    y += this.text(labels.hold, x, y, 11, soft, 400) + px(2);
    if (game.held) {
      c.globalAlpha = game.holdUsed ? 0.4 : 1;
      this.preview(game.held, x, y, mini);
      c.globalAlpha = 1;
    }
    y += mini * 2 + gap;
    if (!this.evil) return;
    const evil = look.light ? "#b3261e" : "#ff8a80";
    y += this.text(`${labels.freed} ${this.freed}`, x, y, 11, evil);
    // the rate needs two short lines where the column is narrow
    c.font = `400 ${px(11)}px ${MONO}`;
    let line = "";
    for (const word of labels.rate.split(" ")) {
      const longer = line === "" ? word : `${line} ${word}`;
      if (line !== "" && c.measureText(longer).width > hudW) {
        y += this.text(line, x, y, 11, evil, 400);
        line = word;
      } else line = longer;
    }
    this.text(line, x, y, 11, evil, 400);
  }

  private preview(piece: Piece, x: number, y: number, mini: number): number {
    const xs = piece.cells.map(([cx]) => cx);
    const ys = piece.cells.map(([, cy]) => cy);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    piece.cells.forEach(([cx, cy], i) => {
      const px = x + (cx - left) * mini;
      const py = y + (cy - top) * mini;
      if (mini < 14 * this.layout!.dpr && this.look.style === "ascii") {
        // too small for dot art: one plain dot, a white heart for the flower
        this.context.fillStyle = TONES[piece.color]!.fill;
        dot(this.context, px + mini / 2, py + mini / 2, mini * 0.46);
        if (i === piece.bloom) {
          this.context.fillStyle = "#fff6f8";
          dot(this.context, px + mini / 2, py + mini / 2, mini * 0.22);
        }
        return;
      }
      this.context.drawImage(this.lily(mini, piece.color, i === piece.bloom), px, py);
    });
    return (Math.max(...ys) - top + 1) * mini;
  }
}
