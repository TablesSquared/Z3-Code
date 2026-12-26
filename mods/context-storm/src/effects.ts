/** What moves around the play without touching it: petals, rings, the charge before a spell card. */
import { BANNER, H, W } from "./logic.ts";
import type { Beam, Game } from "./logic.ts";
import { BOSSES } from "./patterns.ts";

const MOST = 420;

export interface Petal {
  /** `in` spirals onto a boss, `out` flies apart, `home` goes to the player. */
  kind: "in" | "out" | "home";
  x: number;
  y: number;
  /** Speed, or for `in` the angle and distance it starts from. */
  a: number;
  b: number;
  age: number;
  life: number;
  size: number;
  color: number;
}

export interface Ring {
  x: number;
  y: number;
  age: number;
  life: number;
  size: number;
  color: number;
}

export interface Seen {
  x: number;
  y: number;
  lean: number;
}

const ease = (u: number) => 1 - (1 - Math.min(1, Math.max(0, u))) ** 3;

export function createEffects() {
  let game: Game | null = null;
  let card = -1;
  let boss = -1;
  const last = { x: W / 2, y: -70 };
  let helpers: { x: number; y: number; color: number }[] = [];
  const opened = new WeakMap<Beam, number>();
  const fx = {
    petals: [] as Petal[],
    rings: [] as Ring[],
    /** Where each boss body is drawn; it glides after its true place. */
    seen: [] as Seen[],
    /** Ticks a boss keeps its arms up. */
    cast: 0,
    /** How far the spell background has come in, 0 to 1. */
    spell: 0,
    quake: 0,
    /** Ticks since a beam went live. */
    opened: (beam: Beam) => opened.get(beam) ?? 0,
    follow,
  };

  function petal(p: Omit<Petal, "age">): void {
    if (fx.petals.length < MOST) fx.petals.push({ ...p, age: 0 });
  }
  function ring(x: number, y: number, size: number, life: number, color: number): void {
    fx.rings.push({ x, y, size, life, color, age: 0 });
  }
  function burst(x: number, y: number, count: number, speed: number, color: number): void {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const fast = speed * (0.35 + Math.random() * 0.65);
      petal({
        kind: "out",
        x,
        y,
        a: Math.cos(angle) * fast,
        b: Math.sin(angle) * fast,
        life: 34 + Math.random() * 26,
        size: 0.6 + Math.random() * 0.8,
        color: i % 3 ? color : 5,
      });
    }
  }
  function charge(color: number): void {
    for (let i = 0; i < 64; i += 1) {
      petal({
        kind: "in",
        x: 0,
        y: 0,
        a: Math.random() * Math.PI * 2,
        b: 120 + Math.random() * 130,
        life: 26 + Math.random() * 38,
        size: 0.7 + Math.random() * 0.8,
        color: i % 3 ? color : 5,
      });
    }
  }

  function reset(g: Game): void {
    game = g;
    card = boss = -1;
    fx.petals.length = fx.rings.length = fx.seen.length = 0;
    fx.cast = fx.spell = fx.quake = 0;
    helpers = [];
  }

  /** Once per step of the game. True when a boss has just let go a volley. */
  function follow(g: Game): boolean {
    if (g !== game) reset(g);
    const accent = BOSSES[g.boss]!.accent;

    if (g.events.includes("clear")) {
      const over = g.phase !== "card";
      const color = CARD_COLOR(boss);
      burst(last.x, last.y, over ? 110 : 46, over ? 7 : 4.6, color);
      ring(last.x, last.y, over ? 420 : 230, over ? 52 : 34, color);
      if (over) ring(last.x, last.y, 260, 70, 5);
      fx.quake = over ? 34 : 12;
    }
    if (g.events.includes("hit")) {
      burst(g.player.x, g.player.y, 34, 5, 0);
      ring(g.player.x, g.player.y, 130, 28, 0);
      ring(g.player.x, g.player.y, 70, 38, 5);
      fx.quake = 14;
    }

    if (g.phase === "card" && card !== g.card) {
      if (boss !== g.boss) {
        // a new one flies in from above
        last.x = W / 2 + 70;
        last.y = -70;
      }
      card = g.card;
      boss = g.boss;
      fx.seen = g.foes.map(() => ({ x: last.x, y: last.y, lean: 0 }));
      charge(accent);
    } else if (g.phase !== "card") card = -1;

    // wiped bullets turn into points that fly to the player
    const every = Math.ceil(g.gone.length / 160);
    g.gone.forEach((b, i) => {
      if (i % every) return;
      petal({ kind: "home", x: b.x, y: b.y, a: 0, b: 0, life: 70, size: 0.7, color: b.color });
    });

    if (g.phase === "card") {
      fx.spell = Math.min(1, fx.spell + 1 / 45);
      const rate = g.t < BANNER ? 0.09 : Math.min(0.6, 0.09 + (g.t - BANNER) / 80);
      g.foes.forEach((foe) => {
        const at = (fx.seen[foe.n] ??= { x: foe.x, y: foe.y, lean: 0 });
        const dx = (foe.x - at.x) * rate;
        at.x += dx;
        at.y += (foe.y - at.y) * rate;
        at.lean += (Math.max(-1, Math.min(1, dx / 2.4)) - at.lean) * 0.15;
      });
      const first = g.foes[0] && fx.seen[g.foes[0].n];
      if (first) {
        last.x = first.x;
        last.y = first.y;
      }
    } else fx.spell = Math.max(0, fx.spell - 1 / 30);

    const now = g.phase === "wave" ? g.foes : [];
    for (const old of helpers) {
      const alive = now.some((f) => Math.hypot(f.x - old.x, f.y - old.y) < 8);
      if (!alive && old.y > 0 && g.events.includes("break")) {
        burst(old.x, old.y, 14, 3.4, old.color);
        ring(old.x, old.y, 44, 18, old.color);
      }
    }
    helpers = now.map((f) => ({ x: f.x, y: f.y, color: f.n % 5 }));

    let born = 0;
    for (let i = g.bullets.length - 1; i >= 0 && g.bullets[i]!.born === g.tick; i -= 1) born += 1;
    const volley = g.phase === "card" && born >= 6;
    if (volley) {
      if (fx.cast < 10) ring(last.x, last.y, 74, 20, accent);
      fx.cast = 30;
    } else if (fx.cast > 0) fx.cast -= 1;

    for (const beam of g.beams) if (beam.warn <= 0) opened.set(beam, fx.opened(beam) + 1);
    if (fx.quake > 0) fx.quake -= 1;

    fx.rings = fx.rings.filter((r) => (r.age += 1) < r.life);
    fx.petals = fx.petals.filter((p) => {
      p.age += 1;
      if (p.kind === "in") {
        const u = p.age / p.life;
        const angle = p.a + u * 1.6;
        p.x = last.x + Math.cos(angle) * p.b * (1 - u * u);
        p.y = last.y + Math.sin(angle) * p.b * (1 - u * u);
      } else if (p.kind === "out") {
        p.x += p.a;
        p.y += p.b;
        p.a *= 0.955;
        p.b = p.b * 0.955 + 0.02;
      } else {
        const dx = g.player.x - p.x;
        const dy = g.player.y - p.y;
        const away = Math.hypot(dx, dy) || 1;
        const fast = p.age < 14 ? 0 : (p.age - 14) * 0.5;
        if (away < fast + 6) return false;
        p.x += (dx / away) * fast;
        p.y += (dy / away) * fast + (p.age < 14 ? -0.6 : 0);
      }
      return p.age < p.life && p.y < H + 20;
    });
    return volley || (g.phase === "wave" && born >= 3);
  }

  return fx;
}

const CARD_COLOR = (boss: number) => BOSSES[boss]?.accent ?? 5;

/** The cut-in crosses fast, lingers in the middle and leaves fast: -1 to 1. */
export const sweep = (u: number) => {
  const v = u * 2 - 1;
  return v ** 3 * 0.86 + v * 0.14;
};
export { ease };
export type Effects = ReturnType<typeof createEffects>;
