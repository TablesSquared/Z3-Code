/** The rules of Context Storm: fixed 60 Hz steps, seeded chance, no DOM. */
import { CARDS, runWave } from "./patterns.ts";

export const W = 384;
export const H = 512;
export const MAX_BULLETS = 700;
export const HITBOX = 2.5;
export const SAFE_SPAWN = 60;
/** The same for bullets an enemy fires from its own body. */
const CLOSE_SPAWN = 18;
/** The part of an enemy that hurts to touch. */
const BODY = 0.7;
export const BANNER = 90;
const GRAZE_BAND = 12;
const SPEED = 200;
const SLOW = 90;
const INVULNERABLE = 120;
const BOMB_SAFE = 130;
/** Ticks the laser of a bomb burns, and half its width. */
export const BOMB = 90;
export const LASER = 46;

export const LEVELS = [
  { name: "Easy", count: 0.65, speed: 0.8 },
  { name: "Normal", count: 1, speed: 1 },
  { name: "Lunatic", count: 1.35, speed: 1.2 },
] as const;

export interface Input {
  left?: boolean;
  right?: boolean;
  up?: boolean;
  down?: boolean;
  focus?: boolean;
  fire?: boolean;
  bomb?: boolean;
}

/** The last three take the place of words: a small ball, a large one, and a grain along its way. */
export type Shape = "dot" | "star" | "knife" | "ball" | "orb" | "rice";

export interface Bullet {
  shape: Shape;
  /** Which way the capsule lies: along the letters, or along a blade. */
  ux: number;
  uy: number;
  /** Side walls it still bounces off. */
  bounce: number;
  /** Harmless, and shown to be. */
  fake: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Half length of the capsule that hits, and its radius. */
  hx: number;
  hy: number;
  text: string | null;
  color: number;
  big: boolean;
  dim: boolean;
  /** Drawn but harmless. */
  ghost: boolean;
  grazed: boolean;
  tag: number;
  born: number;
}

export interface Shot {
  x: number;
  y: number;
  vx: number;
}

export interface Beam {
  x: number;
  y: number;
  dx: number;
  dy: number;
  half: number;
  /** Radians it swings each step while live. */
  turn: number;
  label: string;
  warn: number;
  live: number;
}

export interface Foe {
  kind: "helper" | "boss" | "sub";
  x: number;
  y: number;
  r: number;
  hp: number;
  max: number;
  hurt: number;
  age: number;
  /** Which of its kind, for movement and pattern. */
  n: number;
}

export interface Item {
  x: number;
  y: number;
  vy: number;
}

export type GameEvent =
  | "shot"
  | "graze"
  | "hit"
  | "bomb"
  | "card"
  | "clear"
  | "break"
  | "item"
  | "tick"
  | "end";

export interface Game {
  rng: number;
  level: number;
  words: string[];
  short: string[];
  phase: "wave" | "card" | "won" | "lost";
  card: number;
  boss: number;
  /** Classic bullets instead of words. */
  plain: boolean;
  /** One boss only. */
  practice: boolean;
  t: number;
  tick: number;
  player: { x: number; y: number; safe: number; cool: number; lean: number; bombing: number };
  bullets: Bullet[];
  spare: Bullet[];
  /** Where bullets were wiped in this step, for the effects. */
  gone: { x: number; y: number; color: number }[];
  shots: Shot[];
  beams: Beam[];
  foes: Foe[];
  items: Item[];
  /** Ticks in which every bullet stands still. */
  halt: number;
  /** Scratch value of the running card. */
  mark: number;
  lives: number;
  bombs: number;
  score: number;
  graze: number;
  /** No hit and no bomb on this card so far. */
  clean: boolean;
  bonus: number;
  bombHeld: boolean;
  events: GameEvent[];
}

const BUILT_IN = (
  "the a plan diff test file read edit bash grep token context think search merge commit branch " +
  "build fix done sure great let me check that looks good error retry patch agent task tool " +
  "model prompt cache stream parse return const await"
).split(" ");

export interface Message {
  readonly role: string;
  readonly text: string;
}

export function wordsOf(chat: readonly Message[]): string[] {
  const found = new Set<string>();
  for (let i = chat.length - 1; i >= 0 && found.size < 300; i -= 1) {
    for (const [part] of String(chat[i]!.text)
      .slice(0, 4000)
      .matchAll(/[!-~]+/g)) {
      found.add(part.slice(0, 10));
      if (found.size >= 300) break;
    }
  }
  return found.size < 20 ? [...found, ...BUILT_IN] : [...found];
}

export function random(g: Game): number {
  g.rng = (g.rng + 0x6d2b79f5) | 0;
  let v = Math.imul(g.rng ^ (g.rng >>> 15), 1 | g.rng);
  v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
  return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
}

export function newGame(
  seed: number,
  level: number,
  chat: readonly Message[],
  practise?: number,
  plain = false,
): Game {
  const words = wordsOf(chat);
  const short = words.filter((word) => word.length <= 6);
  const g: Game = {
    rng: seed | 0,
    level,
    words,
    short: short.length > 8 ? short : BUILT_IN,
    phase: "wave",
    card: -1,
    boss: practise ?? 0,
    plain,
    practice: practise !== undefined,
    t: 0,
    tick: 0,
    player: { x: W / 2, y: H - 60, safe: 0, cool: 0, lean: 0, bombing: 0 },
    bullets: [],
    spare: [],
    gone: [],
    shots: [],
    beams: [],
    foes: [],
    items: [],
    halt: 0,
    mark: 0,
    lives: 3,
    bombs: 3,
    score: 0,
    graze: 0,
    clean: true,
    bonus: 0,
    bombHeld: false,
    events: [],
  };
  // practice skips the helpers
  if (g.practice) startCard(g, firstCard(g));
  return g;
}

const firstCard = (g: Game) => CARDS.findIndex((card) => card.boss === g.boss);

export interface Look {
  text?: string | null;
  color?: number;
  big?: boolean;
  dim?: boolean;
  tag?: number;
  shape?: Shape;
}

/** Velocity is in units per second before the difficulty's factor. */
export function spawn(g: Game, x: number, y: number, vx: number, vy: number, look: Look = {}) {
  if (g.bullets.length >= MAX_BULLETS) return null;
  const { color = 0, big = false, dim = false, tag = 0 } = look;
  let { text = null, shape = "dot" } = look;
  if (g.plain && shape === "dot" && !dim) {
    shape = big ? "orb" : text !== null && text.length > 3 ? "rice" : "ball";
    text = null;
  }
  const knife = shape === "knife";
  const long = knife || shape === "rice";
  const length = Math.hypot(vx, vy) || 1;
  const hx = text !== null ? text.length * (big ? 3 : 2) : knife ? 7 : long ? 4 : 0;
  const hy = knife
    ? 1.2
    : shape === "orb"
      ? 8
      : long
        ? 2.2
        : big
          ? 4.5
          : text === null && dim
            ? 2.5
            : 3;
  const dx = Math.max(Math.abs(g.player.x - x) - hx, 0);
  // [cheesecake] sitting on an enemy must not silence it
  const fired = g.foes.some((foe) => Math.hypot(foe.x - x, foe.y - y) < foe.r + 12);
  if (Math.hypot(dx, g.player.y - y) < (fired ? CLOSE_SPAWN : SAFE_SPAWN)) return null;
  const bullet = g.spare.pop() ?? ({} as Bullet);
  const speed = LEVELS[g.level]!.speed / 60;
  bullet.shape = shape;
  bullet.ux = long ? vx / length : 1;
  bullet.uy = long ? vy / length : 0;
  bullet.bounce = 0;
  bullet.fake = false;
  bullet.x = x;
  bullet.y = y;
  bullet.vx = vx * speed;
  bullet.vy = vy * speed;
  bullet.hx = hx;
  bullet.hy = hy;
  bullet.text = text;
  bullet.color = color;
  bullet.big = big;
  bullet.dim = dim;
  bullet.ghost = false;
  bullet.grazed = false;
  bullet.tag = tag;
  bullet.born = g.tick;
  g.bullets.push(bullet);
  return bullet;
}

export function removeBullet(g: Game, index: number): void {
  const last = g.bullets.pop()!;
  if (index < g.bullets.length) {
    g.spare.push(g.bullets[index]!);
    g.bullets[index] = last;
  } else g.spare.push(last);
}

export function clearBullets(g: Game, x = 0, y = 0, radius = Infinity): void {
  for (let i = g.bullets.length - 1; i >= 0; i -= 1) {
    const b = g.bullets[i]!;
    if (Math.hypot(b.x - x, b.y - y) >= radius) continue;
    g.gone.push({ x: b.x, y: b.y, color: b.color });
    removeBullet(g, i);
  }
}

export function addFoe(g: Game, kind: Foe["kind"], x: number, y: number, hp: number, n = 0): Foe {
  const r = kind === "boss" ? 32 : kind === "sub" ? 19 : 14;
  const foe = { kind, x, y, r, hp, max: hp, hurt: 0, age: 0, n };
  g.foes.push(foe);
  return foe;
}

export function startCard(g: Game, index: number): void {
  const card = CARDS[index]!;
  g.phase = "card";
  g.card = index;
  g.boss = card.boss;
  g.t = 0;
  g.halt = 0;
  g.mark = 0;
  g.clean = true;
  g.beams.length = 0;
  g.foes.length = 0;
  clearBullets(g);
  const bodies = card.split ?? 1;
  const kind = bodies === 4 ? "sub" : "boss";
  for (let n = 0; n < bodies; n += 1) addFoe(g, kind, W / 2, 90, card.hp / bodies, n);
  g.events.push("card");
}

function endCard(g: Game, beaten: boolean): void {
  g.bonus = 0;
  if (beaten) {
    g.events.push("clear");
    g.score += 2000;
    if (g.clean) {
      g.bonus = 10000 * (g.level + 1);
      g.score += g.bonus;
    }
  }
  const next = CARDS[g.card + 1];
  if (next?.boss === g.boss) return startCard(g, g.card + 1);
  g.foes.length = 0;
  g.beams.length = 0;
  g.halt = 0;
  clearBullets(g);
  if (next && !g.practice) {
    // on to the next boss, by way of its helpers
    g.boss = next.boss;
    g.phase = "wave";
    g.t = 0;
    return;
  }
  g.score += g.lives * 5000 * (g.level + 1);
  g.phase = "won";
  g.events.push("end");
}

/** Distance from a point to the middle line of a bullet's capsule. */
function reach(b: Bullet, x: number, y: number): number {
  const along = Math.min(b.hx, Math.max(-b.hx, (x - b.x) * b.ux + (y - b.y) * b.uy));
  return Math.hypot(x - b.x - along * b.ux, y - b.y - along * b.uy);
}

/** Whether a beam, live or about to be, covers the point. */
export const inBeam = (beam: Beam, x: number, y: number, pad: number) =>
  (x - beam.x) * beam.dx + (y - beam.y) * beam.dy > 0 &&
  Math.abs((x - beam.x) * beam.dy - (y - beam.y) * beam.dx) < beam.half * 0.6 + pad;

function hurt(g: Game): void {
  const p = g.player;
  g.lives -= 1;
  g.clean = false;
  g.events.push("hit");
  p.safe = INVULNERABLE;
  clearBullets(g, p.x, p.y, 90);
  g.beams.length = 0;
  if (g.lives <= 0) {
    g.lives = 0;
    g.phase = "lost";
    g.events.push("end");
  } else g.bombs = 3;
}

function movePlayer(g: Game, input: Input): void {
  const p = g.player;
  const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  const step = (input.focus ? SLOW : SPEED) / 60 / (dx && dy ? Math.SQRT2 : 1);
  p.x = Math.min(W - 8, Math.max(8, p.x + dx * step));
  p.y = Math.min(H - 12, Math.max(16, p.y + dy * step));
  p.lean += (dx - p.lean) * 0.2;
  if (p.safe > 0) p.safe -= 1;
  if (p.bombing > 0) p.bombing -= 1;

  if (input.bomb && !g.bombHeld && g.bombs > 0 && p.bombing === 0) {
    g.bombs -= 1;
    g.clean = false;
    p.safe = Math.max(p.safe, BOMB_SAFE);
    p.bombing = BOMB;
    clearBullets(g);
    g.beams.length = 0;
    g.events.push("bomb");
  }
  g.bombHeld = input.bomb === true;

  if (p.cool > 0) p.cool -= 1;
  else if (input.fire) {
    p.cool = 5;
    const spread = input.focus ? 0 : 1.2;
    const side = input.focus ? 4 : 7;
    g.shots.push({ x: p.x - side, y: p.y - 10, vx: 0 }, { x: p.x + side, y: p.y - 10, vx: 0 });
    if (spread > 0) {
      g.shots.push({ x: p.x - 9, y: p.y - 4, vx: -spread }, { x: p.x + 9, y: p.y - 4, vx: spread });
    }
    g.events.push("shot");
  }
}

function moveShots(g: Game): void {
  const open = g.phase !== "card" || g.t > BANNER;
  for (let i = g.shots.length - 1; i >= 0; i -= 1) {
    const s = g.shots[i]!;
    s.y -= 11;
    s.x += s.vx;
    const foe = g.foes.find((f) => Math.hypot(f.x - s.x, f.y - s.y) < f.r);
    if (foe && open) {
      foe.hp -= 1;
      foe.hurt = 4;
      g.score += 10;
    }
    if (foe || s.y < -10) g.shots.splice(i, 1);
  }
  const p = g.player;
  for (let i = g.foes.length - 1; i >= 0; i -= 1) {
    const foe = g.foes[i]!;
    if (open && p.bombing > 0 && foe.y < p.y && Math.abs(foe.x - p.x) < LASER + foe.r) {
      foe.hp -= 0.4;
      foe.hurt = 4;
    }
    foe.age += 1;
    if (foe.hurt > 0) foe.hurt -= 1;
    if (foe.hp > 0) continue;
    g.foes.splice(i, 1);
    g.score += 500;
    g.events.push("break");
    const drops = foe.kind === "helper" ? 2 : 6;
    for (let n = 0; n < drops; n += 1) {
      g.items.push({ x: foe.x + (n - drops / 2) * 9, y: foe.y, vy: -2 - random(g) });
    }
  }
}

function touchFoes(g: Game): void {
  const p = g.player;
  if (p.safe > 0 || (g.phase === "card" && g.t <= BANNER)) return;
  if (g.foes.some((foe) => Math.hypot(foe.x - p.x, foe.y - p.y) < foe.r * BODY + HITBOX)) hurt(g);
}

function moveItems(g: Game): void {
  const p = g.player;
  for (let i = g.items.length - 1; i >= 0; i -= 1) {
    const item = g.items[i]!;
    const away = Math.hypot(p.x - item.x, p.y - item.y);
    if (away < 70 || p.y < 130) {
      item.x += ((p.x - item.x) / away) * 6 || 0;
      item.y += ((p.y - item.y) / away) * 6 || 0;
    } else {
      item.vy = Math.min(1.6, item.vy + 0.05);
      item.y += item.vy;
    }
    const taken = away < 14;
    if (taken) {
      g.score += 100;
      g.events.push("item");
    }
    if (taken || item.y > H + 10) g.items.splice(i, 1);
  }
}

function moveBullets(g: Game): void {
  const p = g.player;
  const moving = g.halt === 0;
  if (!moving) g.halt -= 1;
  for (let i = g.bullets.length - 1; i >= 0; i -= 1) {
    const b = g.bullets[i]!;
    if (moving) {
      b.x += b.vx;
      b.y += b.vy;
      if (b.bounce > 0 && (b.x < 4 || b.x > W - 4)) {
        b.bounce -= 1;
        b.vx = -b.vx;
        b.ux = -b.ux;
      }
    }
    if (b.shape === "rice") {
      // cards bend its way later on
      const fast = Math.hypot(b.vx, b.vy);
      if (fast > 0) {
        b.ux = b.vx / fast;
        b.uy = b.vy / fast;
      }
    }
    if (b.x < -60 || b.x > W + 60 || b.y < -40 || b.y > H + 40) {
      removeBullet(g, i);
      continue;
    }
    if (b.ghost || p.safe > 0 || Math.abs(b.y - p.y) > 24) continue;
    const gap = reach(b, p.x, p.y) - b.hy - HITBOX;
    if (gap < 0) {
      hurt(g);
      return;
    }
    if (gap < GRAZE_BAND && !b.grazed) {
      b.grazed = true;
      g.graze += 1;
      g.score += 50;
      g.events.push("graze");
    }
  }
}

function moveBeams(g: Game): void {
  const p = g.player;
  for (let i = g.beams.length - 1; i >= 0; i -= 1) {
    const beam = g.beams[i]!;
    if (beam.warn > 0) beam.warn -= 1;
    else {
      beam.live -= 1;
      if (beam.turn) {
        const cos = Math.cos(beam.turn);
        const sin = Math.sin(beam.turn);
        [beam.dx, beam.dy] = [beam.dx * cos - beam.dy * sin, beam.dx * sin + beam.dy * cos];
      }
      if (p.safe === 0 && inBeam(beam, p.x, p.y, HITBOX)) {
        hurt(g);
        return;
      }
      if (beam.live <= 0) g.beams.splice(i, 1);
    }
  }
}

export function step(g: Game, input: Input): void {
  g.events.length = 0;
  g.gone.length = 0;
  if (g.phase === "won" || g.phase === "lost") return;
  g.tick += 1;
  g.t += 1;
  movePlayer(g, input);
  moveShots(g);
  touchFoes(g);
  moveItems(g);
  moveBullets(g);
  moveBeams(g);
  // hurt() may have ended the run
  if ((g.phase as Game["phase"]) === "lost") return;
  if (g.phase === "wave") {
    if (runWave(g)) startCard(g, firstCard(g));
    return;
  }
  const card = CARDS[g.card]!;
  if (g.foes.length === 0) endCard(g, true);
  else if (g.t >= BANNER + card.limit * 60) endCard(g, false);
  else if (g.t > BANNER) card.run(g, g.t - BANNER);
}
