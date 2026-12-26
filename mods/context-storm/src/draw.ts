/** Everything on the one canvas, which lies on the chat: the play and the numbers. */
import { BANNER, H, LEVELS, W } from "./logic.ts";
import type { Bullet, Foe, Game } from "./logic.ts";
import { BOSS_ART, helperArt, PILOT, PILOT_FACE, PILOT_INK, PLAIN, squares } from "./art.ts";
import type { Costume, OwnBody, Pose } from "./art.ts";
import { createEffects } from "./effects.ts";
import { BOSSES, CARDS, CENTRE_Y, compaction } from "./patterns.ts";
import { createSpell } from "./spell.ts";
import type { Pen } from "./spell.ts";

const MONO = 'Consolas, "Cascadia Mono", "DejaVu Sans Mono", ui-monospace, monospace';
const SIDE = 132;

const THEMES = {
  dark: {
    field: "#11101c",
    text: "#e8e6f5",
    rim: "#05040a",
    bullets: ["#ff6b8a", "#ffd24a", "#5ee6ff", "#b69cff", "#7dff9b", "#e3e8f5", "#ff9a62"],
    shot: "#9fe8ff",
  },
  light: {
    field: "#f7f3ea",
    text: "#2a2433",
    rim: "#1b1524",
    bullets: ["#ff5c7c", "#ffc21f", "#2fcdf5", "#a988ff", "#3fd96b", "#c3cbe0", "#ff8a4c"],
    shot: "#1f7fb8",
  },
};

type Cell = [x: number, y: number, color: string];

const blank = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
};

/** Cuts soft edges off, for the blocks style. */
function harden(canvas: HTMLCanvasElement): void {
  const context = canvas.getContext("2d")!;
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let at = 3; at < image.data.length; at += 4)
    image.data[at] = image.data[at]! > 100 ? 255 : 0;
  context.putImageData(image, 0, 0);
}

export function createScreen(root: HTMLElement) {
  const canvas = blank(1, 1);
  canvas.style.cssText = "display:block;width:100%;height:100%";
  root.append(canvas);
  const screen = canvas.getContext("2d")!;
  const buffer = blank(W, H);
  const sprites = new Map<string, HTMLCanvasElement>();

  let width = 0;
  let height = 0;
  let ratio = 1;
  /** The playfield in CSS pixels, and device pixels per unit on it. */
  let field = { x: 0, y: 0, w: W, h: H };
  let side = false;
  let k = 1;
  let blocks = false;
  /** Letters grow when the field is small, so they stay readable. */
  let grow = 1;
  let theme = THEMES.dark;
  let ui = { text: "#eee", dim: "#999", panel: "#1b1b1b", border: "#444", primary: "#d97757" };
  let context = screen;
  /** How hard the chat rushes by, 0 to 1, and how far that has carried the streaks. */
  let rush = 0;
  let hurried = 0;
  /** How far below its place the player still is, coming up from the message box. */
  let below = 0;

  function layout(): void {
    width = root.clientWidth || W;
    height = root.clientHeight || H;
    ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    blocks = z3.look.style === "blocks";
    theme = THEMES[z3.look.light ? "light" : "dark"];
    const css = getComputedStyle(document.documentElement);
    const read = (name: string, or: string) => css.getPropertyValue(name).trim() || or;
    ui = {
      text: read("--popover-foreground", ui.text),
      dim: read("--muted-foreground", ui.dim),
      panel: read("--popover", ui.panel),
      border: read("--border", ui.border),
      primary: read("--primary", ui.primary),
    };
    const scale = Math.min(width / W, height / H);
    side = width - W * scale >= SIDE;
    const w = Math.floor(W * scale);
    const h = Math.floor(H * scale);
    const x = Math.floor((width - w - (side ? SIDE : 0)) / 2);
    field = { x, y: Math.floor((height - h) / 2), w, h };
    // blocks are one pixel to a unit, but never shrunk, which would tear the letters
    k = blocks ? Math.min(1, (w * ratio) / W) : (w * ratio) / W;
    buffer.width = Math.ceil(W * k);
    buffer.height = Math.ceil(H * k);
    grow = Math.min(1.35, Math.max(1, 0.85 / scale));
    sprites.clear();
  }

  function cached(key: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
    let sprite = sprites.get(key);
    if (!sprite) {
      if (sprites.size >= 900) sprites.clear();
      sprite = make();
      if (blocks) harden(sprite);
      sprites.set(key, sprite);
    }
    return sprite;
  }

  /** A sprite of `w` by `h` units, painted in units around its middle. */
  function made(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
    const sprite = blank(w * k, h * k);
    const c = sprite.getContext("2d", { willReadFrequently: blocks })!;
    c.translate(sprite.width / 2, sprite.height / 2);
    c.scale(k, k);
    paint(c);
    return sprite;
  }

  /** Puts a sprite with its middle at a point given in units. */
  function put(sprite: HTMLCanvasElement, x: number, y: number): void {
    context.drawImage(
      sprite,
      Math.round(x * k - sprite.width / 2),
      Math.round(y * k - sprite.height / 2),
    );
  }

  const disc = (c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };

  function lettering(text: string, base: number, color: string): HTMLCanvasElement {
    const size = Math.round(base * grow);
    return cached(`w${size}${color}${text}`, () =>
      made(text.length * size * 0.6 + 6, size + 7, (c) => {
        c.font = `bold ${size}px ${MONO}`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineJoin = "round";
        c.strokeStyle = theme.rim;
        c.lineWidth = blocks ? 3 : 3.4;
        c.strokeText(text, 0, 0.5);
        c.fillStyle = color;
        c.fillText(text, 0, 0.5);
      }),
    );
  }

  function bulletSprite(b: Bullet): HTMLCanvasElement {
    const color = theme.bullets[b.color]!;
    if (b.text !== null) return lettering(b.text, b.big ? 15 : 11, color);
    const r = b.dim ? 2.6 : 3.8;
    if (b.shape === "star") {
      return cached(`s${color}`, () =>
        made(16, 16, (c) => {
          c.beginPath();
          for (let i = 0; i < 10; i += 1) {
            const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
            const far = i % 2 ? 2.8 : 6;
            c.lineTo(Math.cos(a) * far, Math.sin(a) * far);
          }
          c.closePath();
          c.strokeStyle = theme.rim;
          c.lineWidth = 2.6;
          c.stroke();
          c.fillStyle = color;
          c.fill();
          disc(c, 0, 0, 1.4, "#ffffff");
        }),
      );
    }
    if (b.shape === "ball" || b.shape === "orb") {
      const size = b.shape === "orb" ? 12 : 5.4;
      return cached(`o${size}${color}`, () =>
        made(size * 2 + 6, size * 2 + 6, (c) => {
          disc(c, 0, 0, size + 1.2, theme.rim);
          disc(c, 0, 0, size, color);
          disc(c, 0, 0, size * 0.68, "#ffffff");
          c.globalAlpha = 0.35;
          disc(c, 0, 0, size * 0.68, color);
          c.globalAlpha = 1;
          disc(c, 0, 0, size * 0.48, "#ffffff");
        }),
      );
    }
    if (b.shape === "rice") {
      const way = (Math.round((Math.atan2(b.uy, b.ux) / Math.PI) * 16) + 32) % 32;
      return cached(`r${way}${color}`, () =>
        made(22, 22, (c) => {
          c.rotate((way / 16) * Math.PI);
          for (const [w, h, ink] of [
            [8.6, 5, theme.rim],
            [7.4, 3.8, color],
            [4.6, 1.9, "#ffffff"],
          ] as const) {
            c.fillStyle = ink;
            c.beginPath();
            c.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
            c.fill();
          }
        }),
      );
    }
    if (b.shape === "knife") {
      // sixteen ways it can point is enough to read
      const way = (Math.round((Math.atan2(b.uy, b.ux) / Math.PI) * 16) + 32) % 32;
      return cached(`n${way}${color}`, () =>
        made(24, 24, (c) => {
          c.rotate((way / 16) * Math.PI);
          const shape = () => {
            c.beginPath();
            c.moveTo(10, 0);
            c.lineTo(4, -2.4);
            c.lineTo(-3, -2.4);
            c.lineTo(-3, 2.4);
            c.lineTo(4, 2);
            c.closePath();
          };
          c.strokeStyle = theme.rim;
          c.lineWidth = 2.4;
          shape();
          c.stroke();
          c.fillStyle = color;
          c.fill();
          c.fillStyle = theme.rim;
          c.fillRect(-10, -2.4, 7, 4.8);
          c.fillStyle = theme.bullets[2]!;
          c.fillRect(-9, -1.2, 5, 2.4);
        }),
      );
    }
    return cached(`d${r}${color}`, () =>
      made(12, 12, (c) => {
        disc(c, 0, 0, r + 1.4, theme.rim);
        disc(c, 0, 0, r, color);
        disc(c, 0, 0, r * 0.4, "#ffffff");
      }),
    );
  }

  /** Painted squares as a sprite of `w` by `h` of them, with `cx`, `cy` in its middle. */
  function figure(cells: Cell[], unit: number, w: number, h: number, cx: number, cy: number) {
    return made((w + 3) * unit, (h + 3) * unit, (c) => {
      const at = (x: number, y: number, rim: number, color: string) => {
        c.fillStyle = color;
        c.fillRect((x - cx) * unit - rim, (y - cy) * unit - rim, unit + rim * 2, unit + rim * 2);
      };
      for (const [x, y] of cells) at(x, y, 1.3, theme.rim);
      for (const [x, y, color] of cells) {
        at(x, y, 0, color);
        if (blocks) continue;
        // a dim square under each dot keeps what is behind from showing through
        at(x, y, 0, "rgb(0 0 0 / 0.45)");
        disc(c, (x - cx + 0.5) * unit, (y - cy + 0.5) * unit, unit * 0.54, color);
      }
    });
  }
  const mascot = (key: string, costume: Costume | OwnBody, pose: Pose, unit: number) =>
    cached(`m${key}${pose}${unit}`, () => figure(squares(costume, pose), unit, 24, 22, 12, 11));

  const pilot = (frame: number) =>
    cached(`p${frame}`, () => {
      const cells = PILOT[frame]!.flatMap((row, y) =>
        [...row].flatMap((ink, x): Cell[] => (PILOT_INK[ink] ? [[x, y, PILOT_INK[ink]]] : [])),
      );
      return figure(cells, 1.9, 23, 25, 11.5, 12);
    });

  const fx = createEffects();
  const pen: Pen = {
    get context() {
      return context;
    },
    get k() {
      return k;
    },
    get blocks() {
      return blocks;
    },
    get calm() {
      return z3.look.reducedMotion;
    },
    get light() {
      return z3.look.light;
    },
    get colors() {
      return theme.bullets;
    },
    get text() {
      return theme.text;
    },
    cached,
    made,
    put,
    lettering,
    portrait: (who) =>
      who === "pilot"
        ? mascot("pilot", PILOT_FACE, "cast", 7)
        : mascot(`b${who}`, BOSS_ART[who]!, "cast", 10),
  };
  const spell = createSpell(pen, fx);

  /** Only a tint: what scrolls behind the play is the chat itself. */
  function backdrop(seconds: number): void {
    context.fillStyle = theme.field;
    context.globalAlpha = z3.look.light ? 0.6 : 0.62;
    context.fillRect(0, 0, W * k, H * k);
    context.save();
    context.scale(k, k);
    if (!z3.look.reducedMotion) {
      // the faster the chat goes by, the longer the streaks
      context.fillStyle = theme.shot;
      context.globalAlpha = 0.18 + rush * 0.3;
      for (let i = 0; i < 26; i += 1) {
        const tall = 2 + (i % 3) * 3 + rush * 70;
        const y =
          ((i * 97 + seconds * (30 + (i % 4) * 14) + hurried * (1 + (i % 3) / 2)) % (H + 90)) - 90;
        context.fillRect((i * 151) % W, y, 2, tall);
      }
    }
    context.globalAlpha = 0.5;
    context.fillStyle = theme.shot;
    context.fillRect(0, 0, 1, H);
    context.fillRect(W - 1, 0, 1, H);
    context.restore();
  }

  function foe(g: Game, f: Foe): void {
    // a hit shakes it, since a white flash would strobe under steady fire
    const shake = f.hurt > 0 && !z3.look.reducedMotion ? (g.tick % 6 < 3 ? 0.8 : -0.8) : 0;
    const casting = f.kind !== "helper" && (fx.cast > 0 || g.t < BANNER || g.beams.length > 0);
    const pose: Pose = casting ? "cast" : Math.floor(f.age / 20) % 2 ? "step" : "stand";
    const hat = f.n % 5;
    const sprite =
      f.kind === "helper"
        ? mascot(`h${hat}`, helperArt(hat), pose, 1.4)
        : f.kind === "sub"
          ? mascot("sub", PLAIN, pose, 2.2)
          : mascot(`b${g.boss}`, BOSS_ART[g.boss]!, pose, 3.2);
    const bob = z3.look.reducedMotion ? 0 : Math.sin(f.age / 18) * 2;
    const at = f.kind === "helper" ? undefined : fx.seen[f.n];
    if (at) spell.turned(sprite, at.x + shake, at.y + bob, at.lean * 0.16);
    else put(sprite, f.x + shake, f.y + bob);
  }

  function beams(g: Game): void {
    for (const beam of g.beams) {
      const color = theme.bullets[beam.turn ? 4 : 0]!;
      const half = beam.half;
      context.save();
      context.scale(k, k);
      context.translate(beam.x, beam.y);
      context.rotate(Math.atan2(beam.dy, beam.dx));
      context.fillStyle = color;
      if (beam.warn > 0) {
        // a wide one shows both of its edges and which way it will swing
        context.globalAlpha = 0.8;
        for (let x = 30; x < 640; x += 14) {
          if (half > 10) {
            context.fillRect(x, -half * 0.6, 8, 1.5);
            context.fillRect(x, half * 0.6, 8, 1.5);
          } else context.fillRect(x, -0.75, 8, 1.5);
        }
        if (beam.turn) {
          context.font = `bold 16px ${MONO}`;
          for (let x = 90; x < 400; x += 70)
            context.fillText(beam.turn > 0 ? "v" : "^", x, beam.turn > 0 ? half + 6 : -half + 2);
        }
      } else {
        // it snaps open and thins out at the end
        const wide = half * Math.min(1, 0.4 + fx.opened(beam) / 5, (beam.live + 1) / 6);
        context.globalAlpha = 0.45;
        context.fillRect(12, -wide * 1.25, 648, wide * 2.5);
        context.globalAlpha = 1;
        context.fillRect(16, -wide * 0.9, 644, wide * 1.8);
        context.fillStyle = "#ffffff";
        context.fillRect(20, -wide * 0.5, 640, wide);
        context.beginPath();
        context.arc(16, 0, wide * 0.9, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
      if (beam.label) {
        put(
          lettering(beam.label, 13, theme.bullets[1]!),
          beam.x + beam.dx * 70,
          beam.y + beam.dy * 70,
        );
      }
    }
  }

  function clock(g: Game): void {
    // the world goes grey while time stands still
    context.fillStyle = z3.look.light ? "rgb(150 152 170 / 0.55)" : "rgb(96 100 124 / 0.5)";
    context.fillRect(0, 0, W * k, H * k);
    context.save();
    context.translate((W / 2) * k, 240 * k);
    context.scale(k, k);
    context.strokeStyle = theme.text;
    context.globalAlpha = 0.45;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, 44, 0, Math.PI * 2);
    const hand = (Math.floor(g.halt / 16) / 6) * Math.PI * 2;
    context.moveTo(0, 0);
    context.lineTo(Math.sin(hand) * 34, -Math.cos(hand) * 34);
    context.moveTo(0, 0);
    context.lineTo(22, 0);
    context.stroke();
    context.restore();
  }

  /** The thinking spinner and the summary block, above Claude and in the middle. */
  function extras(g: Game): void {
    if (g.phase !== "card" || g.t <= BANNER) return;
    const t = g.t - BANNER;
    const boss = g.foes[0];
    if (CARDS[g.card]!.name === "Extended Thinking" && boss && t % 300 < 156) {
      const glyph = "·✢✳✶✻✽"[Math.floor(g.tick / 7) % 6]!;
      put(lettering(`${glyph} thinking`, 12, theme.bullets[3]!), boss.x, boss.y - 48);
    }
    const at = t % compaction.round;
    if (CARDS[g.card]!.name === "Compaction" && at >= compaction.pull && at < compaction.burst) {
      const size = Math.min(1, (at - compaction.pull) / 90);
      context.fillStyle = theme.rim;
      context.fillRect(
        (W / 2 - 46 * size) * k,
        (CENTRE_Y - 24 * size) * k,
        92 * size * k,
        48 * size * k,
      );
      context.fillStyle = theme.bullets[1]!;
      context.fillRect((W / 2 - 43 * size) * k, (CENTRE_Y - 21 * size) * k, 86 * size * k, 3 * k);
      if (size > 0.6) put(lettering("summary", 15, theme.bullets[1]!), W / 2, CENTRE_Y + 2);
    }
  }

  function player(g: Game, focus: boolean): void {
    const p = g.player;
    if (!focus) {
      const way = p.lean < -0.4 ? 1 : p.lean > 0.4 ? 2 : 0;
      const frame = way * 2 + (Math.floor(g.tick / 7) % 2);
      context.globalAlpha = p.safe > 0 && Math.floor(g.tick / 6) % 2 === 0 ? 0.35 : 1;
      spell.turned(pilot(frame), p.x, p.y + below, p.lean * 0.14);
      // two little stars fly along and do half of the shooting
      const star = cached("option", () =>
        made(12, 12, (c) => {
          disc(c, 0, 0, 5, theme.rim);
          disc(c, 0, 0, 4, theme.bullets[1]!);
          disc(c, 0, 0, 1.8, "#ffffff");
        }),
      );
      const bob = z3.look.reducedMotion ? 0 : Math.sin(g.tick / 9) * 2;
      put(star, p.x - 23, p.y + below + 3 + bob);
      put(star, p.x + 23, p.y + below + 3 - bob);
      context.globalAlpha = 1;
      return;
    }
    const sigil = cached("focus", () =>
      made(52, 52, (c) => {
        c.strokeStyle = theme.shot;
        c.lineWidth = 1.5;
        c.beginPath();
        c.arc(0, 0, 23, 0, Math.PI * 2);
        c.stroke();
        for (let i = 0; i < 2; i += 1) {
          c.rotate(Math.PI / 4);
          c.strokeRect(-16, -16, 32, 32);
        }
      }),
    );
    context.globalAlpha = 0.7;
    spell.turned(sigil, p.x, p.y, z3.look.reducedMotion ? 0 : g.tick * 0.05);
    context.globalAlpha = 1;
    put(
      cached("hit", () =>
        made(14, 14, (c) => {
          disc(c, 0, 0, 4.6, theme.rim);
          disc(c, 0, 0, 3.6, "#ff2d55");
          disc(c, 0, 0, 2, "#ffffff");
        }),
      ),
      p.x,
      p.y,
    );
  }

  /** A bullet appears as a flash of light that shrinks into it. */
  const BIRTH = 9;
  function bullets(g: Game): void {
    for (const b of g.bullets) {
      const age = g.tick - b.born;
      if (age < BIRTH && !z3.look.reducedMotion) {
        const color = theme.bullets[b.color]!;
        const flash = cached(`f${color}`, () =>
          made(30, 30, (c) => {
            disc(c, 0, 0, 14, color);
            disc(c, 0, 0, 8, "#ffffff");
          }),
        );
        context.globalAlpha = 0.25 + (age / BIRTH) * 0.45;
        spell.turned(flash, b.x, b.y, 0, 1.15 - (age / BIRTH) * 0.7);
        context.globalAlpha = 1;
        if (age < 4) continue;
      }
      if (b.fake) {
        context.globalAlpha = !z3.look.reducedMotion && (g.tick + b.born) % 16 < 8 ? 0.18 : 0.38;
      } else if (b.dim) context.globalAlpha = b.ghost ? 0.35 : 0.65;
      put(bulletSprite(b), b.x, b.y);
      context.globalAlpha = 1;
    }
  }

  function play(g: Game, focus: boolean): void {
    if (g.phase === "card" && g.halt > 0 && CARDS[g.card]!.name === "Real-Time Feed") clock(g);
    spell.circles(g);
    spell.cutIn(g);
    context.fillStyle = theme.shot;
    for (const s of g.shots) {
      context.globalAlpha = 0.35;
      context.fillRect(Math.round((s.x - 2) * k), Math.round((s.y - 7) * k), 4 * k, 15 * k);
      context.globalAlpha = 0.8;
      context.fillRect(Math.round((s.x - 1) * k), Math.round((s.y - 7) * k), 2 * k, 13 * k);
    }
    context.globalAlpha = 1;
    spell.rings();
    for (const f of g.foes) foe(g, f);
    for (const item of g.items) put(lettering("+", 12, theme.bullets[4]!), item.x, item.y);
    spell.laser(g);
    if (g.phase !== "lost") player(g, false);
    spell.petals();
    beams(g);
    bullets(g);
    extras(g);
    // the dot goes over the bullets, so it is never lost
    if (focus && g.phase !== "lost") player(g, true);
  }

  /** Words across the field, smaller if they would not fit. */
  function caption(text: string, size: number, color: number, y: number): void {
    const fit = Math.min(size, Math.floor((W - 16) / (text.length * 0.6 * grow)));
    put(lettering(text, fit, theme.bullets[color]!), W / 2, y);
  }

  function top(g: Game): void {
    if (g.phase === "wave") {
      if (g.t >= 180) return;
      if (g.boss === 0) {
        caption("Fly up the context", 16, 2, 170);
        caption("toward the first message", 11, 3, 192);
      } else {
        const beaten = BOSSES[g.boss - 1]!;
        caption(`${beaten.name}: ${beaten.defeat}`, 13, beaten.accent, 170);
        verdict(g, 200);
      }
      return;
    }
    if (g.phase !== "card") return;
    const card = CARDS[g.card]!;
    const boss = BOSSES[g.boss]!;
    const hp = g.foes.reduce((sum, f) => sum + Math.max(0, f.hp), 0) / card.hp;
    const left = Math.max(0, card.limit - Math.max(0, g.t - BANNER) / 60);
    context.fillStyle = theme.rim;
    context.fillRect(8 * k, 6 * k, (W - 50) * k, 7 * k);
    context.fillStyle = theme.bullets[boss.accent]!;
    context.fillRect(9 * k, 7 * k, (W - 52) * hp * k, 5 * k);
    put(lettering(String(Math.ceil(left)), 13, theme.bullets[left < 10 ? 0 : 1]!), W - 22, 10);
    spell.title(g);
    const first = CARDS[g.card - 1]?.boss !== card.boss;
    if (g.t < 150) {
      if (first) caption(`${boss.name}: ${boss.enter}`, 13, boss.accent, 196);
      else verdict(g, 196);
      if (g.t > 24) caption(card.line, 11, 2, 221);
    }
    // where the boss is, for eyes that stay low
    const at = g.foes[0] && fx.seen[g.foes[0].n];
    if (at) put(lettering("Enemy", 9, theme.bullets[boss.accent]!), at.x, H - (side ? 7 : 32));
  }

  /** What the card before was worth. */
  function verdict(g: Game, y: number): void {
    if (g.bonus > 0) {
      caption("Get Spell Card Bonus!!", 17, 1, y - 34);
      caption(`+${g.bonus}`, 15, 5, y - 14);
    } else caption("Bonus failed...", 13, 5, y - 20);
  }

  function numbers(g: Game, best: number): void {
    const lives = "\u2605".repeat(g.lives) || "-";
    const bombs = "/".repeat(g.bombs) || "-";
    const name = g.phase === "card" ? BOSSES[g.boss]!.name : "Helpers";
    screen.setTransform(ratio, 0, 0, ratio, 0, 0);
    screen.textBaseline = "top";
    screen.textAlign = "left";
    if (side) {
      const x = field.x + field.w + 8;
      const tall = Math.min(field.h, 250);
      screen.fillStyle = ui.panel;
      screen.fillRect(x, field.y, SIDE - 12, tall);
      screen.strokeStyle = ui.border;
      screen.strokeRect(x + 0.5, field.y + 0.5, SIDE - 13, tall - 1);
      const rows: [string, string][] = [
        ["Score", String(g.score)],
        ["Best", String(Math.max(best, g.score))],
        ["Lives", lives],
        ["/clear", bombs],
        ["Graze", String(g.graze)],
        [LEVELS[g.level]!.name, name],
      ];
      rows.forEach(([label, value], i) => {
        const y = field.y + 8 + i * Math.floor((tall - 10) / 6);
        screen.font = `11px ${MONO}`;
        screen.fillStyle = ui.dim;
        screen.fillText(label, x + 8, y);
        screen.font = `bold 13px ${MONO}`;
        screen.fillStyle = i === 2 ? ui.primary : ui.text;
        screen.fillText(value, x + 8, y + 14, SIDE - 26);
      });
      return;
    }
    // no room beside the field, so one strip over its bottom edge
    const size = Math.max(9, Math.min(12, field.w / 30));
    const y = field.y + field.h - size - 6;
    screen.fillStyle = theme.field;
    screen.globalAlpha = 0.82;
    screen.fillRect(field.x, y - 3, field.w, size + 9);
    screen.globalAlpha = 1;
    screen.fillStyle = theme.text;
    screen.font = `bold ${size}px ${MONO}`;
    screen.fillText(`${g.score}  gz ${g.graze}`, field.x + 6, y);
    screen.textAlign = "right";
    screen.fillText(`${lives}  /clear ${g.bombs}`, field.x + field.w - 6, y);
  }

  function draw(g: Game, focus: boolean, best: number): void {
    screen.setTransform(1, 0, 0, 1, 0, 0);
    screen.clearRect(0, 0, canvas.width, canvas.height);
    context = blocks ? buffer.getContext("2d")! : screen;
    if (blocks) context.clearRect(0, 0, buffer.width, buffer.height);
    context.save();
    const x = Math.round(field.x * ratio);
    const y = Math.round(field.y * ratio);
    if (!blocks) {
      context.translate(x, y);
      context.beginPath();
      context.rect(0, 0, W * k, H * k);
      context.clip();
    }
    const quake = g.player.bombing > 0 ? 6 : fx.quake;
    if (quake > 0 && !z3.look.reducedMotion) {
      const by = Math.min(4, quake * 0.25) * k;
      context.translate(Math.sin(g.tick * 1.9) * by, Math.cos(g.tick * 2.3) * by);
    }
    backdrop(g.tick / 60);
    spell.background(g);
    play(g, focus);
    top(g);
    context.restore();
    if (blocks) {
      screen.imageSmoothingEnabled = false;
      screen.drawImage(buffer, x, y, Math.round(field.w * ratio), Math.round(field.h * ratio));
    }
    numbers(g, best);
  }

  layout();
  return {
    draw,
    layout,
    follow: fx.follow,
    /** Once per step: the rush of the chat, and the way still to go for the player. */
    fly(hard: number, down: number): void {
      rush += (hard - rush) * 0.12;
      hurried += rush * 16;
      below = down;
    },
  };
}
