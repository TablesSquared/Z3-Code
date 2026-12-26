/** How a spell card looks: its background, circles, cut-in, name, and the player's own laser. */
import { BANNER, BOMB, H, LASER, W } from "./logic.ts";
import type { Game } from "./logic.ts";
import { ease, sweep } from "./effects.ts";
import type { Effects } from "./effects.ts";
import { BOSSES, CARDS } from "./patterns.ts";

type Paint = CanvasRenderingContext2D;

/** What the screen lends: the canvas of the moment, its scale, and cached sprites. */
export interface Pen {
  readonly context: Paint;
  readonly k: number;
  readonly blocks: boolean;
  readonly calm: boolean;
  readonly light: boolean;
  readonly colors: readonly string[];
  readonly text: string;
  cached(key: string, make: () => HTMLCanvasElement): HTMLCanvasElement;
  made(w: number, h: number, paint: (c: Paint) => void): HTMLCanvasElement;
  put(sprite: HTMLCanvasElement, x: number, y: number): void;
  lettering(text: string, size: number, color: string): HTMLCanvasElement;
  portrait(who: number | "pilot"): HTMLCanvasElement;
}

const NIGHT = ["#062019", "#0a1238", "#1c0a18", "#2a0f10"];
const DAY = ["#d9f3e6", "#dfe6ff", "#f3e2ec", "#ffe6d8"];
const MONO = 'Consolas, "Cascadia Mono", "DejaVu Sans Mono", ui-monospace, monospace';
const TAU = Math.PI * 2;

/** Each boss has a sign: star, snowflake, clockwork, sunburst. */
function sign(c: Paint, boss: number, r: number): void {
  c.beginPath();
  if (boss === 0) {
    for (let i = 0; i <= 5; i += 1) {
      const a = ((i * 2) / 5) * TAU - TAU / 4;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  } else if (boss === 2) {
    c.arc(0, 0, r * 0.62, 0, TAU);
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * TAU;
      c.moveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.moveTo(0, -r * 0.46);
    c.lineTo(0, 0);
    c.lineTo(r * 0.3, r * 0.12);
  } else {
    const arms = boss === 1 ? 6 : 10;
    for (let i = 0; i < arms; i += 1) {
      const a = (i / arms) * TAU - TAU / 4;
      const at = (d: number, off: number): [number, number] => [
        Math.cos(a + off) * r * d,
        Math.sin(a + off) * r * d,
      ];
      c.moveTo(...at(boss === 1 ? 0 : 0.16, 0));
      c.lineTo(...at(i % 2 && boss === 3 ? 0.8 : 1, 0));
      if (boss === 1) {
        c.moveTo(...at(0.92, -0.24));
        c.lineTo(...at(0.62, 0));
        c.lineTo(...at(0.92, 0.24));
      }
    }
  }
  c.stroke();
}

export function createSpell(pen: Pen, fx: Effects) {
  /** Draws a sprite turned and stretched around a point. */
  function turned(sprite: HTMLCanvasElement, x: number, y: number, angle: number, sx = 1, sy = sx) {
    const { context: c, k } = pen;
    c.save();
    c.translate(x * k, y * k);
    c.scale(sx, sy);
    c.rotate(angle);
    c.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
    c.restore();
  }
  const accent = (g: Game) => pen.colors[BOSSES[g.boss]!.accent]!;

  /** Slides over the chat while a card runs: one big sign turning, small ones falling. */
  function background(g: Game): void {
    if (fx.spell === 0) return;
    const { context: c, k } = pen;
    const boss = g.phase === "wave" && g.boss > 0 ? g.boss - 1 : g.boss;
    const color = pen.colors[BOSSES[boss]!.accent]!;
    const t = pen.calm ? 0 : g.tick;
    c.globalAlpha = fx.spell * 0.5;
    c.fillStyle = (pen.light ? DAY : NIGHT)[boss]!;
    c.fillRect(0, 0, W * k, H * k);
    const small = pen.cached(`tile${boss}`, () =>
      pen.made(W, H, (p) => {
        p.strokeStyle = color;
        p.lineWidth = 2;
        p.lineJoin = "round";
        for (let i = 0; i < 12; i += 1) {
          p.save();
          p.translate((i % 3) * 128 - 128 + (i % 2 ? 34 : -20), Math.floor(i / 3) * 128 - 192);
          p.rotate(i);
          sign(p, boss, 20 + (i % 4) * 7);
          p.restore();
        }
      }),
    );
    const down = (t * 0.7) % H;
    c.globalAlpha = fx.spell * (pen.light ? 0.3 : 0.2);
    pen.put(small, W / 2, H / 2 + down);
    pen.put(small, W / 2, H / 2 + down - H);
    const large = pen.cached(`sign${boss}`, () =>
      pen.made(480, 480, (p) => {
        p.strokeStyle = color;
        p.lineJoin = "round";
        p.lineWidth = 5;
        sign(p, boss, 190);
        p.lineWidth = 2.5;
        for (const r of [204, 212, 234]) {
          p.beginPath();
          p.arc(0, 0, r, 0, TAU);
          p.stroke();
        }
      }),
    );
    c.globalAlpha = fx.spell * (pen.light ? 0.34 : 0.24);
    turned(large, W / 2, H * 0.42, -t * 0.0045, 0.8 + fx.spell * 0.2);
    c.globalAlpha = 1;
  }

  /** The turning circle a boss stands on, written with words of the chat. */
  function circles(g: Game): void {
    if (g.phase !== "card") return;
    const { context: c } = pen;
    const color = accent(g);
    const t = pen.calm ? 0 : g.tick;
    const size = g.foes[0]?.kind === "sub" ? 0.62 : 1;
    const grown = ease((g.t - 14) / 34);
    if (grown === 0) return;
    const circle = pen.cached(`ring${g.boss}${g.words[0]}`, () =>
      pen.made(164, 164, (p) => {
        p.strokeStyle = color;
        p.fillStyle = color;
        p.lineJoin = "round";
        for (const [r, w] of [
          [78, 2.4],
          [62, 1.4],
          [40, 1.4],
        ] as const) {
          p.lineWidth = w;
          p.beginPath();
          p.arc(0, 0, r, 0, TAU);
          p.stroke();
        }
        // two triangles, as on any proper magic circle
        for (const from of [0, Math.PI]) {
          p.beginPath();
          for (let i = 0; i <= 3; i += 1) {
            const a = from + (i / 3) * TAU - TAU / 4;
            p.lineTo(Math.cos(a) * 62, Math.sin(a) * 62);
          }
          p.stroke();
        }
        p.font = `bold 11px ${MONO}`;
        p.textAlign = "center";
        p.textBaseline = "middle";
        const runes = `${g.short.slice(0, 24).join("*")}*`.slice(0, 58);
        [...runes].forEach((letter, i) => {
          p.save();
          p.rotate((i / runes.length) * TAU);
          p.fillText(letter, 0, -70);
          p.restore();
        });
      }),
    );
    for (const foe of g.foes) {
      const at = fx.seen[foe.n];
      if (!at) continue;
      const beat = (1 + (fx.cast / 30) * 0.14 + Math.sin(t / 22) * 0.03) * size * grown;
      c.globalAlpha = 0.62 + (fx.cast / 30) * 0.3;
      // it tips back and forth like a coin
      turned(circle, at.x, at.y, t * 0.022, beat, beat * (0.86 + Math.sin(t / 37) * 0.12));
      c.globalAlpha = 1;
    }
    if (g.t > BANNER) time(g, color);
  }

  /** A ring closes on the boss as the time of the card runs out. */
  function time(g: Game, color: string): void {
    const at = g.foes[0] && fx.seen[g.foes[0].n];
    if (!at || g.foes.length > 1) return;
    const { context: c, k } = pen;
    const left = 1 - (g.t - BANNER) / (CARDS[g.card]!.limit * 60);
    const open = ease((g.t - BANNER) / 30);
    c.strokeStyle = color;
    for (const [off, width, alpha] of [
      [0, 3, 0.4],
      [7, 1, 0.6],
    ] as const) {
      c.globalAlpha = alpha * open;
      c.lineWidth = width * k;
      c.beginPath();
      c.arc(at.x * k, at.y * k, (52 + 110 * left * open + off) * k, 0, TAU);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  function petals(): void {
    const { context: c } = pen;
    for (const p of fx.petals) {
      const color = pen.colors[p.color]!;
      const u = p.age / p.life;
      const sprite = pen.cached(`petal${color}`, () =>
        pen.made(14, 14, (q) => {
          q.fillStyle = color;
          q.beginPath();
          q.moveTo(-6, 0);
          q.quadraticCurveTo(0, -5, 6, 0);
          q.quadraticCurveTo(0, 5, -6, 0);
          q.fill();
          q.fillStyle = "#ffffff";
          q.fillRect(-2, -0.8, 4, 1.6);
        }),
      );
      c.globalAlpha = p.kind === "in" ? Math.min(1, u * 2.5) : Math.min(1, (1 - u) * 2.2);
      turned(
        sprite,
        p.x,
        p.y,
        p.age * 0.16 + p.life,
        p.size * (p.kind === "in" ? 1.4 - u * 0.6 : 1),
      );
    }
    c.globalAlpha = 1;
  }

  function rings(): void {
    const { context: c, k } = pen;
    for (const r of fx.rings) {
      const u = r.age / r.life;
      c.globalAlpha = (1 - u) * 0.9;
      c.strokeStyle = pen.colors[r.color]!;
      c.lineWidth = (1 + (1 - u) * 7) * k;
      c.beginPath();
      c.arc(r.x * k, r.y * k, ease(u) * r.size * k, 0, TAU);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  /** The big portrait, crossing the field with two bands of writing. */
  function cutIn(g: Game): void {
    if (g.phase !== "card" || g.t > 84 || pen.calm) return;
    const { context: c } = pen;
    const u = g.t / 84;
    const color = accent(g);
    const show = Math.min(1, u * 6, (1 - u) * 5);
    const words = "SPELL CARD ATTACK!! ";
    const band = pen.cached(`band${color}`, () =>
      pen.made(760, 22, (p) => {
        p.fillStyle = color;
        p.fillRect(-380, -10, 760, 1.5);
        p.fillRect(-380, 8.5, 760, 1.5);
        p.font = `bold 15px ${MONO}`;
        p.textAlign = "center";
        p.textBaseline = "middle";
        p.fillText(words.repeat(5), 0, 0.5);
      }),
    );
    c.globalAlpha = show * 0.55;
    for (const [y, way] of [
      [150, 1],
      [196, -1],
      [372, 1],
      [418, -1],
    ] as const) {
      turned(band, W / 2 + way * (u * 150 - 75), y, -0.3);
    }
    const s = sweep(u);
    c.globalAlpha = show * 0.92;
    turned(pen.portrait(g.boss), W * 0.56 - s * 250, H * 0.54 + s * 190, 0);
    c.globalAlpha = 1;
  }

  /** The name lands large, then lives in the top corner for as long as the card runs. */
  function title(g: Game): void {
    if (g.phase !== "card" || g.t < 18) return;
    const { context: c, k } = pen;
    const name = CARDS[g.card]!.name;
    const sprite = pen.lettering(name, name.length > 18 ? 13 : 15, accent(g));
    const land = pen.calm ? 1 : ease((g.t - 18) / 12);
    const up = pen.calm ? 1 : ease((g.t - 48) / 34);
    const half = sprite.width / k / 2;
    const y = H * 0.72 + (32 - H * 0.72) * up;
    const x = W - 10 - half;
    c.globalAlpha = land;
    turned(sprite, x, y, 0, 1 + (1 - land) * 1.6);
    c.fillStyle = accent(g);
    c.fillRect((x - half - 24) * k, (y + 11) * k, (half * 2 + 34) * land * k, 1.5 * k);
    c.globalAlpha = 1;
  }

  /** The bomb: a laser as wide as the broom can carry. */
  function laser(g: Game): void {
    const left = g.player.bombing;
    if (left <= 0) return;
    const { context: c, k } = pen;
    const gone = BOMB - left;
    const open = Math.min(1, gone / 9, left / 16);
    const x = g.player.x;
    const y = g.player.y - 26;
    const t = pen.calm ? 0 : g.tick;
    const layers = 5;
    c.globalAlpha = 0.8;
    for (let i = 0; i <= layers; i += 1) {
      const wave = pen.calm ? 0 : Math.sin(t / 3 + i) * 2;
      const half = (LASER * (1 - i / (layers + 1.6)) + wave) * open;
      c.fillStyle = i === layers ? "#ffffff" : pen.colors[[0, 1, 4, 2, 3][i]!]!;
      if (half <= 0) continue;
      c.fillRect((x - half) * k, 0, half * 2 * k, y * k);
      c.beginPath();
      c.arc(x * k, y * k, half * k, 0, Math.PI);
      c.fill();
    }
    // light running up its middle
    c.fillStyle = pen.colors[2]!;
    c.globalAlpha = 0.5 * open;
    for (let i = 0; i < 7; i += 1) {
      const at = y - ((t * 13 + i * 83) % Math.max(60, y));
      c.fillRect((x - 24 + ((i * 17) % 44)) * k, at * k, 3 * k, 26 * k);
    }
    c.globalAlpha = 1;
    const u = gone / BOMB;
    const show = Math.min(1, u * 7, (1 - u) * 5);
    if (!pen.calm) {
      c.globalAlpha = show * 0.85;
      turned(pen.portrait("pilot"), 92 + sweep(u) * 34, H * 0.6 - sweep(u) * 90, 0);
    }
    c.globalAlpha = show;
    const name = pen.lettering("/clear", 24, pen.colors[2]!);
    pen.put(name, 16 + name.width / k / 2, H - 58);
    c.fillStyle = pen.colors[2]!;
    c.fillRect(0, (H - 42) * k, 150 * show * k, 1.5 * k);
    c.globalAlpha = 1;
  }

  return { background, circles, petals, rings, cutIn, title, laser, turned };
}
