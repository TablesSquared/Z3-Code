/** The four bosses and their attacks. Each card runs once per step, after everything has moved. */
import { addFoe, clearBullets, LEVELS, random, removeBullet, spawn, W } from "./logic.ts";
import type { Beam, Foe, Game } from "./logic.ts";

const TAU = Math.PI * 2;
const DOWN = Math.PI / 2;

export interface Boss {
  readonly name: string;
  /** Bullet color of its banner. */
  readonly accent: number;
  readonly enter: string;
  readonly defeat: string;
}

export const BOSSES: readonly Boss[] = [
  {
    name: "ChatGPT",
    accent: 4,
    enter: "Great question! Have some stars.",
    defeat: "I apologise for any confusion.",
  },
  {
    name: "Gemini",
    accent: 3,
    enter: "Two of us, double-checked.",
    defeat: "Resource exhausted. Try later.",
  },
  {
    name: "Grok",
    accent: 5,
    enter: "Time for a real-time take.",
    defeat: "Fine. That one was on me.",
  },
  {
    name: "Claude",
    accent: 6,
    enter: "I'd be happy to help you lose.",
    defeat: "You reached the first message. Well flown.",
  },
];

export interface Card {
  readonly boss: number;
  readonly name: string;
  readonly line: string;
  /** Seconds. */
  readonly limit: number;
  readonly hp: number;
  /** Fought as this many bodies. */
  readonly split?: number;
  run(g: Game, t: number): void;
}

const many = (g: Game, base: number) => Math.round(base * LEVELS[g.level]!.count);
const often = (g: Game, ticks: number) => Math.round(ticks / Math.sqrt(LEVELS[g.level]!.count));
const pick = (g: Game, list: readonly string[]) => list[Math.floor(random(g) * list.length)]!;
const aimAt = (g: Game, x: number, y: number) => Math.atan2(g.player.y - y, g.player.x - x);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function fire(g: Game, x: number, y: number, angle: number, speed: number, look = {}) {
  return spawn(g, x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, look);
}

function drift(g: Game, boss: Foe): void {
  // it holds still to attack, then glides to its next place
  const leg = Math.floor(g.t / 140);
  const u = Math.min(1, (g.t % 140) / 60);
  const part = u * u * (3 - 2 * u);
  const x = (n: number) => W / 2 + Math.sin(n * 2.4) * 88;
  const y = (n: number) => 92 + Math.sin(n * 1.7) * 14;
  boss.x = x(leg - 1) + (x(leg) - x(leg - 1)) * part;
  boss.y = y(leg - 1) + (y(leg) - y(leg - 1)) * part;
}

function beamFrom(g: Game, boss: Foe, angle: number, rest: Partial<Beam>): void {
  g.beams.push({
    x: boss.x,
    y: boss.y,
    dx: Math.cos(angle),
    dy: Math.sin(angle),
    half: 7,
    turn: 0,
    label: "",
    warn: 48,
    live: 28,
    ...rest,
  });
}

const WAVE = 13 * 60;

/** Helpers fly in and take single shots. True once the wave is over. */
export function runWave(g: Game): boolean {
  const t = g.t;
  if (t % 48 === 30 && t < WAVE - 300) {
    const n = Math.floor(t / 48) + g.boss * 2;
    addFoe(g, "helper", n % 2 ? 40 + random(g) * 130 : 214 + random(g) * 130, -16, 5, n);
  }
  for (let i = g.foes.length - 1; i >= 0; i -= 1) {
    const foe = g.foes[i]!;
    foe.y += foe.age < 80 ? 1.7 : foe.age > 220 ? -1.8 : 0;
    foe.x += Math.sin((foe.age + foe.n * 40) / 40) * 0.9;
    if (foe.age > 290) g.foes.splice(i, 1);
    else if (foe.age > 40 && foe.age < 220 && foe.age % often(g, g.level === 0 ? 95 : 62) === 0) {
      const at = aimAt(g, foe.x, foe.y);
      for (const off of g.level === 0 ? [0] : [-0.28, 0, 0.28]) {
        const look = { text: off ? null : pick(g, g.short), color: foe.n % 5 };
        fire(g, foe.x, foe.y, at + off, 95, look);
      }
    }
  }
  return t >= WAVE || (t > WAVE - 300 && g.foes.length === 0);
}

function hallucination(g: Game, t: number): void {
  const boss = g.foes[0]!;
  drift(g, boss);
  const every = often(g, 50);
  if (t % every !== 1) return;
  const ring = Math.floor(t / every);
  const count = many(g, 34);
  const open = DOWN + Math.sin(ring * 0.6) * 0.7;
  for (let i = 0; i < count; i += 1) {
    const angle = ((i + (ring % 2) / 2) / count) * TAU;
    // the made-up ones cover the gap too, which is the trick
    const fake =
      random(g) < 0.45 ||
      Math.abs(Math.atan2(Math.sin(angle - open), Math.cos(angle - open))) < 0.3;
    const bullet = fire(g, boss.x, boss.y, angle, 74, {
      text: i % 3 ? pick(g, g.short) : null,
      color: i % 3 ? 4 : 1,
    });
    if (bullet && fake) bullet.fake = bullet.ghost = true;
  }
}

const RESEARCH = 260;

function deepResearch(g: Game, t: number): void {
  const boss = g.foes[0]!;
  boss.x = W / 2;
  boss.y = 84 + Math.sin(t / 47) * 4;
  const at = t % RESEARCH;
  if (at === 20) {
    // it starts well to one side and stops short of where the koi was
    const aim = aimAt(g, boss.x, boss.y);
    const side = aim > DOWN ? -1 : 1;
    beamFrom(g, boss, aim + side * 0.8, {
      half: 22,
      warn: 70,
      live: 150,
      turn: (-side * 0.6) / 150,
      label: "Searching",
    });
  }
  if (at % often(g, 46) === 0) {
    const count = many(g, 16);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + t * 0.011;
      fire(g, boss.x, boss.y, angle, 58, { shape: "star", color: i % 2 ? 1 : 4 });
    }
  }
  if (at % often(g, 70) === 35) {
    fire(g, boss.x, boss.y, aimAt(g, boss.x, boss.y), 95, { text: pick(g, g.words), color: 4 });
  }
}

function twinStars(g: Game, t: number): void {
  const x = W / 2 - 96 - Math.sin(t / 80) * 44;
  const y = 96 + Math.sin(t / 53) * 16;
  const every = often(g, 44);
  for (const twin of g.foes) {
    const mirror = twin.n ? -1 : 1;
    twin.x = twin.n ? W - x : x;
    twin.y = y;
    if (t % every === 1) {
      const turn = Math.floor(t / every);
      const count = many(g, 9);
      for (let i = 0; i < count; i += 1) {
        const off = (i - (count - 1) / 2) * 0.3 + Math.sin(turn * 0.7) * 0.5;
        fire(g, twin.x, twin.y, DOWN + off * mirror, 82, {
          shape: "star",
          color: turn % 2 ? 2 : 3,
        });
      }
    }
    if (t % often(g, 66) === 33) {
      const count = many(g, 8);
      for (let i = 0; i < count; i += 1) {
        const angle = DOWN + mirror * ((i / count) * TAU + t * 0.013);
        fire(g, twin.x, twin.y, angle, 56, { text: pick(g, g.short), color: twin.n ? 3 : 2 });
      }
    }
  }
}

const STORM = 120;
const HELD = 36;

function exhausted(g: Game, t: number): void {
  const boss = g.foes[0]!;
  drift(g, boss);
  if (t % STORM === 90) {
    g.halt = HELD;
    g.mark = clamp(g.player.x + (random(g) - 0.5) * 120, 60, W - 60);
  }
  if (g.halt > 0) {
    // frozen, the storm parts to open a lane
    for (const b of g.bullets) {
      const off = b.x - g.mark;
      if (Math.abs(off) < 44 && Math.hypot(off, b.y - g.player.y) > 34) b.x += off < 0 ? -1.3 : 1.3;
    }
    return;
  }
  if (t % often(g, 66) === 1) {
    const half = 54 - g.level * 8;
    const gap = clamp(g.player.x + (random(g) - 0.5) * 140, 70, W - 70);
    const phase = random(g) * 20;
    for (let x = 8 + phase; x < W; x += 34) {
      if (Math.abs(x - gap) < half) continue;
      const word = random(g) < 0.3;
      spawn(g, x, -10, 0, 92, { text: word ? pick(g, g.short) : "429", color: word ? 3 : 2 });
    }
  }
  if (t % often(g, 16) === 0) {
    const angle = DOWN + (random(g) - 0.5) * 2.4;
    fire(g, boss.x, boss.y, angle, 60, { shape: "star", color: 3 });
  }
}

const FEED = 270;
const STOP = 110;
const STOPPED = 96;

function realTimeFeed(g: Game, t: number): void {
  const boss = g.foes[0]!;
  const at = t % FEED;
  if (at < STOP || at > STOP + STOPPED) drift(g, boss);
  if (at < STOP - 20 && at % often(g, 24) === 1) {
    const count = many(g, 11);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + at * 0.03;
      const knife = i % 2 === 0;
      fire(g, boss.x, boss.y, angle, 72, knife ? { shape: "knife" } : { text: pick(g, g.short) });
    }
  }
  if (at === STOP) g.halt = STOPPED;
  if (g.halt <= 0) return;
  if (g.halt % 16 === 0) g.events.push("tick");
  // three times in the stillness, a ring of knives round the koi with two ways out
  if (g.halt === 80 || g.halt === 58 || g.halt === 36) {
    const n = (80 - g.halt) / 22;
    const radius = 84 + n * 30;
    const count = many(g, 14);
    if (g.halt === 80) g.mark = Math.PI + (random(g) - 0.5) * 1.2;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + n * 0.14;
      // lanes left and right of the koi
      if (Math.abs(Math.sin(angle - g.mark)) < 0.56) continue;
      const x = g.player.x + Math.cos(angle) * radius;
      const y = g.player.y + Math.sin(angle) * radius;
      fire(g, x, y, angle + Math.PI, 70, { shape: "knife", color: 5 });
    }
  }
}

function unhinged(g: Game, t: number): void {
  const boss = g.foes[0]!;
  drift(g, boss);
  const beat = often(g, 34);
  if (t % beat !== 1) return;
  // left, right, then straight at the koi, and a rest
  const step = Math.floor(t / beat) % 4;
  if (step === 3) return;
  const at = step === 2 ? aimAt(g, boss.x, boss.y) : DOWN + (step ? -0.75 : 0.75);
  const count = step === 2 ? 3 : many(g, 7);
  for (let i = 0; i < count; i += 1) {
    const angle = at + (i - (count - 1) / 2) * 0.24;
    const knife = fire(g, boss.x, boss.y, angle, 128, {
      shape: "knife",
      color: step === 2 ? 0 : 5,
    });
    if (knife) knife.bounce = 1;
  }
  if (step === 2) {
    fire(g, boss.x, boss.y, DOWN + (random(g) - 0.5) * 2, 80, { text: pick(g, g.words), color: 1 });
  }
}

function contextWindow(g: Game, t: number): void {
  const boss = g.foes[0]!;
  drift(g, boss);
  const every = often(g, 66);
  if (t % every !== 1) return;
  const ring = Math.floor(t / every);
  const count = many(g, 40);
  const open = ring * 0.27 + 1.2;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * TAU + ring * 0.05;
    // two gaps opposite each other, turning from ring to ring
    const off = (((angle - open) % Math.PI) + Math.PI) % Math.PI;
    if (off < 0.34) continue;
    const word = i % 2 === 0;
    fire(g, boss.x, boss.y, angle, 72, {
      text: word ? pick(g, g.short) : null,
      color: word ? (ring % 2 ? 6 : 1) : 0,
    });
  }
}

const THINK = 300;
const TURN = 156;

function extendedThinking(g: Game, t: number): void {
  const boss = g.foes[0]!;
  drift(g, boss);
  const at = t % THINK;
  const round = Math.floor(t / THINK);
  if (at === 1) g.mark = boss.x;
  if (at < TURN - 30 && at % 7 === 1) {
    const arms = many(g, 7);
    for (let i = 0; i < arms; i += 1) {
      const angle = (i / arms) * TAU + at * 0.028 * (round % 2 ? -1 : 1);
      fire(g, boss.x, boss.y, angle, 46, { dim: true, tag: 1, color: 3 });
    }
  }
  if (at === TURN - 24) {
    // the warning: they light up before they turn
    for (const b of g.bullets) if (b.tag === 1) b.dim = false;
  }
  if (at === TURN) {
    const speed = (105 * LEVELS[g.level]!.speed) / 60;
    const twist = round % 2 ? -0.85 : 0.85;
    for (let i = g.bullets.length - 1; i >= 0; i -= 1) {
      const b = g.bullets[i]!;
      if (b.tag !== 1) continue;
      // one that would swerve right beside the koi goes away instead
      if (Math.hypot(b.x - g.player.x, b.y - g.player.y) < 60) {
        removeBullet(g, i);
        continue;
      }
      const angle = Math.atan2(b.y - boss.y, b.x - g.mark) + twist;
      b.vx = Math.cos(angle) * speed;
      b.vy = Math.sin(angle) * speed;
      b.color = 6;
      b.tag = 0;
    }
  }
  if (at > TURN && at % often(g, 48) === 0) {
    fire(g, boss.x, boss.y, aimAt(g, boss.x, boss.y), 100, { text: pick(g, g.words), color: 2 });
  }
}

const TOOLS = ["Read(", "Bash(", "Edit("];

function toolCall(g: Game, t: number): void {
  const boss = g.foes[0]!;
  drift(g, boss);
  const every = often(g, 96);
  if (t % every === 1) {
    const call = Math.floor(t / every);
    const at = aimAt(g, boss.x, boss.y);
    const fan = [[0], [-0.3, 0.3], [-0.45, 0, 0.45]][g.level === 0 ? call % 2 : call % 3]!;
    fan.forEach((off, i) => beamFrom(g, boss, at + off, { label: TOOLS[(call + i) % 3]! }));
  }
  if (t % often(g, 132) === 66) {
    const left = Math.floor(t / often(g, 132)) % 2 === 0;
    const gap = clamp(g.player.y + (random(g) - 0.5) * 120, 90, 470);
    const half = 62 - g.level * 8;
    for (let y = 20; y < 520; y += 26) {
      if (Math.abs(y - gap) < half) continue;
      spawn(g, left ? -14 : W + 14, y, left ? 74 : -74, 0, {
        text: left ? "{" : "}",
        color: left ? 6 : 2,
        big: true,
      });
    }
  }
  if (t % often(g, 40) === 20) {
    spawn(g, boss.x, boss.y + 10, (random(g) - 0.5) * 70, 80, { text: pick(g, g.words), color: 0 });
  }
}

function subagents(g: Game, t: number): void {
  const out = Math.min(1, t / 60);
  const cx = W / 2 + Math.sin(t / 190) * 40;
  for (const sub of g.foes) {
    const angle = t / 130 + (sub.n * TAU) / 4;
    sub.x = cx + Math.cos(angle) * 125 * out;
    sub.y = 118 + Math.sin(angle) * 55 * out;
    if (t < 70) continue;
    const beat = t + sub.n * 23;
    if (sub.n === 0 && beat % often(g, 84) === 0) {
      const at = aimAt(g, sub.x, sub.y);
      for (const off of [-0.25, 0, 0.25]) {
        fire(g, sub.x, sub.y, at + off, 105, { text: off ? null : pick(g, g.short), color: 0 });
      }
    } else if (sub.n === 1 && beat % often(g, 100) === 0) {
      const count = many(g, 14);
      for (let i = 0; i < count; i += 1) {
        fire(g, sub.x, sub.y, (i / count) * TAU + beat * 0.01, 68, { color: 6 });
      }
    } else if (sub.n === 2 && beat % often(g, 30) === 0) {
      spawn(g, sub.x, sub.y, (random(g) - 0.5) * 60, 85, { text: pick(g, g.short), color: 2 });
    } else if (sub.n === 3 && beat % often(g, 11) === 0) {
      fire(g, sub.x, sub.y, beat * 0.045, 80, { color: 1 });
    }
  }
}

export const CENTRE_Y = 180;

/** Ticks into a compaction round; the summary block shows from `pull` to `burst`. */
export const compaction = { round: 540, freeze: 250, pull: 300, gathered: 390, burst: 440 };

function compact(g: Game, t: number): void {
  const boss = g.foes[0]!;
  boss.x = W / 2;
  boss.y = 70 + Math.sin(t / 47) * 8;
  const { round, freeze, pull, gathered, burst } = compaction;
  const at = t % round;
  if (at < freeze - 30 && at % often(g, 5) === 0) {
    const side = random(g);
    const look = { text: pick(g, g.words), color: Math.floor(random(g) * 5), tag: 2 };
    if (side < 0.6) spawn(g, random(g) * W, -12, (random(g) - 0.5) * 30, 45 + random(g) * 50, look);
    else {
      const left = side < 0.8;
      const vx = (left ? 1 : -1) * (30 + random(g) * 60);
      spawn(g, left ? -20 : W + 20, random(g) * 380, vx, 20, look);
    }
  }
  if (at === freeze) {
    for (const b of g.bullets) if (b.tag === 2) b.vx = b.vy = 0;
  }
  if (at >= pull && at < gathered) {
    // harmless on the way in, so nothing sweeps through the koi
    for (let i = g.bullets.length - 1; i >= 0; i -= 1) {
      const b = g.bullets[i]!;
      if (b.tag !== 2) continue;
      b.ghost = b.dim = true;
      b.x += (W / 2 - b.x) * 0.075;
      b.y += (CENTRE_Y - b.y) * 0.075;
      if (Math.hypot(b.x - W / 2, b.y - CENTRE_Y) < 8) removeBullet(g, i);
    }
  }
  if (at === gathered) clearBullets(g, W / 2, CENTRE_Y, 60);
  for (let wave = 0; wave < 3; wave += 1) {
    if (at !== burst + wave * 24) continue;
    const count = many(g, 16);
    for (let i = 0; i < count; i += 1) {
      const angle = ((i + wave / 3) / count) * TAU + Math.floor(t / round) * 0.7;
      fire(g, W / 2, CENTRE_Y, angle, 88 - wave * 10, {
        text: pick(g, g.short),
        color: [6, 1, 0][wave]!,
        big: true,
      });
    }
  }
}

export const CARDS: readonly Card[] = [
  {
    boss: 0,
    name: "Hallucination",
    line: "Flickering words are not real",
    limit: 30,
    hp: 420,
    run: hallucination,
  },
  {
    boss: 0,
    name: "Deep Research",
    line: "This may take a while",
    limit: 32,
    hp: 440,
    run: deepResearch,
  },
  {
    boss: 1,
    name: "Twin Stars",
    line: "Left and right agree",
    limit: 30,
    hp: 440,
    split: 2,
    run: twinStars,
  },
  {
    boss: 1,
    name: "Resource Exhausted 429",
    line: "Quota exceeded",
    limit: 32,
    hp: 460,
    run: exhausted,
  },
  {
    boss: 2,
    name: "Real-Time Feed",
    line: "Hold that thought",
    limit: 32,
    hp: 440,
    run: realTimeFeed,
  },
  { boss: 2, name: "Unhinged Mode", line: "No filter", limit: 30, hp: 460, run: unhinged },
  {
    boss: 3,
    name: "Context Window",
    line: "Everything you said, coming back round",
    limit: 30,
    hp: 440,
    run: contextWindow,
  },
  {
    boss: 3,
    name: "Extended Thinking",
    line: "Let me think about that",
    limit: 32,
    hp: 440,
    run: extendedThinking,
  },
  { boss: 3, name: "Tool Call", line: "Read, Bash, Edit", limit: 30, hp: 440, run: toolCall },
  {
    boss: 3,
    name: "Subagents",
    line: "Four of me are on it",
    limit: 35,
    hp: 360,
    split: 4,
    run: subagents,
  },
  {
    boss: 3,
    name: "Compaction",
    line: "Summarising the conversation",
    limit: 35,
    hp: 520,
    run: compact,
  },
];
