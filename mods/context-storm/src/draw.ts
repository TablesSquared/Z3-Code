/** Everything on the one canvas: the chat scrolling by, the play, and the numbers. */
import { BANNER, H, LEVELS, W } from "./logic.ts";
import type { Bullet, Foe, Game, Message } from "./logic.ts";
import { BOSS_ART, helperArt, PLAIN, squares } from "./art.ts";
import type { Costume, OwnBody, Pose } from "./art.ts";
import { BOSSES, CARDS, CENTRE_Y, compaction } from "./patterns.ts";

const MONO = 'Consolas, "Cascadia Mono", "DejaVu Sans Mono", ui-monospace, monospace';
const SIDE = 132;
const LINE = 15;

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

const KOI = [
  [
    "....w....",
    "...ooo...",
    "..kooow..",
    "..wwoow..",
    "f.wwwoo.f",
    "ffooowwff",
    "..oowww..",
    "..wwoo...",
    "...woo...",
    "....o....",
    "....o....",
    "...fff...",
    "..ff.ff..",
    "..f...f..",
  ],
  [
    "....w....",
    "...ooo...",
    "..kooow..",
    "..wwoow..",
    "f.wwwoo.f",
    "ffooowwff",
    "..oowww..",
    "...woo...",
    "....woo..",
    ".....o...",
    ".....o...",
    ".....ff..",
    "....ff.f.",
    "....f..f.",
  ],
  [
    "....w....",
    "...ooo...",
    "..kooow..",
    "..wwoow..",
    "f.wwwoo.f",
    "ffooowwff",
    "..oowww..",
    "..woo....",
    "..woo....",
    "...o.....",
    "...o.....",
    "..ff.....",
    ".f.ff....",
    ".f..f....",
  ],
];
const KOI_INK: Record<string, string> = { w: "#fffaf0", o: "#ff7a3d", k: "#14101c", f: "#ffc9a0" };

interface Line {
  text: string;
  mine: boolean;
}

function wrap(chat: readonly Message[], words: readonly string[]): Line[] {
  const lines: Line[] = [];
  // the newest is enough for a five minute swim
  for (const message of chat.slice(-200)) {
    const mine = message.role === "user";
    for (const part of String(message.text).slice(0, 3000).split("\n")) {
      for (let at = 0; at < part.length && lines.length < 2000; at += 58) {
        lines.push({ text: (mine ? "> " : "  ") + part.slice(at, at + 58), mine });
      }
    }
    lines.push({ text: "", mine });
  }
  if (lines.filter((line) => line.text).length < 12) {
    for (let i = 0; i < 80; i += 1) {
      const pick = (n: number) => words[(i * 7 + n * 13) % words.length]!;
      lines.push({ text: `  ${pick(1)} ${pick(2)} ${pick(3)} ${pick(4)}`, mine: i % 9 === 0 });
    }
  }
  return lines;
}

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

export function createScreen(
  root: HTMLElement,
  chat: readonly Message[],
  words: readonly string[],
) {
  const canvas = blank(1, 1);
  canvas.style.cssText = "display:block;width:100%;height:100%";
  root.append(canvas);
  const screen = canvas.getContext("2d")!;
  const buffer = blank(W, H);
  const lines = wrap(chat, words);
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

  function mascot(key: string, costume: Costume | OwnBody, pose: Pose, unit: number) {
    return cached(`m${key}${pose}${unit}`, () =>
      made(27 * unit, 25 * unit, (c) => {
        const cells = squares(costume, pose);
        const at = (x: number, y: number, grow: number, color: string) => {
          c.fillStyle = color;
          c.fillRect(
            (x - 12) * unit - grow,
            (y - 11) * unit - grow,
            unit + grow * 2,
            unit + grow * 2,
          );
        };
        for (const [x, y] of cells) at(x, y, 1.3, theme.rim);
        for (const [x, y, color] of cells) {
          if (blocks) at(x, y, 0, color);
          else {
            // a dim square under each dot keeps what is behind from showing through
            at(x, y, 0, color);
            c.fillStyle = "rgb(0 0 0 / 0.45)";
            c.fillRect((x - 12) * unit, (y - 11) * unit, unit, unit);
            disc(c, (x - 11.5) * unit, (y - 10.5) * unit, unit * 0.54, color);
          }
        }
      }),
    );
  }

  function koiSprite(frame: number): HTMLCanvasElement {
    return cached(`k${frame}`, () =>
      made(24, 36, (c) => {
        const unit = 2.2;
        const cells = (grow: number, rim: boolean) =>
          KOI[frame]!.forEach((row, y) => {
            for (let x = 0; x < row.length; x += 1) {
              const ink = KOI_INK[row[x]!];
              if (!ink) continue;
              const px = (x - 4.5) * unit;
              const py = (y - 7) * unit;
              if (blocks || rim) {
                c.fillStyle = rim ? theme.rim : ink;
                c.fillRect(px - grow, py - grow, unit + grow * 2, unit + grow * 2);
              } else disc(c, px + unit / 2, py + unit / 2, unit * 0.66, ink);
            }
          });
        cells(1.1, true);
        cells(0, false);
      }),
    );
  }

  function backdrop(seconds: number): void {
    const calm = z3.look.reducedMotion;
    context.fillStyle = theme.field;
    context.fillRect(0, 0, W * k, H * k);
    context.save();
    context.scale(k, k);
    if (!calm) {
      context.fillStyle = theme.shot;
      context.globalAlpha = 0.18;
      for (let i = 0; i < 26; i += 1) {
        const y = (i * 97 + seconds * (30 + (i % 4) * 14)) % H;
        context.fillRect((i * 151) % W, y, 2, 2 + (i % 3) * 3);
      }
    }
    context.globalAlpha = z3.look.light ? 0.26 : 0.16;
    context.font = `11px ${MONO}`;
    context.textBaseline = "top";
    context.textAlign = "left";
    // the newest line starts at the bottom and older ones come down from above
    const speed = calm ? 8 : Math.min(45, Math.max(16, (lines.length * LINE) / 280));
    const scroll = seconds * speed;
    const first = Math.floor(scroll / LINE);
    for (let row = -1; row * LINE < H; row += 1) {
      const back = first + Math.floor(H / LINE) - 1 - row;
      const line =
        lines[lines.length - 1 - (((back % lines.length) + lines.length) % lines.length)]!;
      context.fillStyle = line.mine ? (z3.look.light ? theme.shot : theme.bullets[2]!) : theme.text;
      context.fillText(line.text, 10, row * LINE + (scroll % LINE));
    }
    context.restore();
  }

  function foe(g: Game, f: Foe): void {
    // a hit shakes it, since a white flash would strobe under steady fire
    const shake = f.hurt > 0 && !z3.look.reducedMotion ? (g.tick % 6 < 3 ? 0.8 : -0.8) : 0;
    const casting =
      f.kind !== "helper" && g.phase === "card" && (g.t % 90 < 30 || g.beams.length > 0);
    const pose: Pose = casting ? "cast" : Math.floor(f.age / 20) % 2 ? "step" : "stand";
    const hat = f.n % 5;
    const sprite =
      f.kind === "helper"
        ? mascot(`h${hat}`, helperArt(hat), pose, 1.4)
        : f.kind === "sub"
          ? mascot("sub", PLAIN, pose, 2.2)
          : mascot(`b${g.boss}`, BOSS_ART[g.boss]!, pose, 3.2);
    const bob = z3.look.reducedMotion ? 0 : Math.sin(f.age / 18) * 2;
    put(sprite, f.x + shake, f.y + bob);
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
        context.fillRect(20, -half, 640, half * 2);
        context.fillStyle = "#ffffff";
        context.fillRect(20, -half * 0.4, 640, half * 0.8);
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
    context.fillStyle = "rgb(120 130 180 / 0.2)";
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
      put(lettering(`${glyph} thinking`, 12, theme.bullets[3]!), boss.x, boss.y - 42);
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

  function koi(g: Game, focus: boolean): void {
    const p = g.player;
    const blink = p.safe > 0 && Math.floor(g.tick / 6) % 2 === 0;
    const frame = [0, 1, 0, 2][Math.floor(g.tick / 9) % 4]!;
    context.save();
    context.translate(Math.round(p.x * k), Math.round(p.y * k));
    context.rotate(p.lean * 0.28);
    context.globalAlpha = blink ? 0.3 : 1;
    const sprite = koiSprite(frame);
    context.drawImage(sprite, -sprite.width / 2, -sprite.height * 0.4);
    context.restore();
    if (focus) {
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
  }

  function bullets(g: Game, young: boolean): void {
    for (const b of g.bullets) {
      if (g.tick - b.born < 14 !== young) continue;
      if (b.fake) {
        context.globalAlpha = !z3.look.reducedMotion && (g.tick + b.born) % 16 < 8 ? 0.18 : 0.38;
      } else if (b.dim) context.globalAlpha = b.ghost ? 0.35 : 0.65;
      put(bulletSprite(b), b.x, b.y);
      context.globalAlpha = 1;
    }
  }

  function play(g: Game, focus: boolean): void {
    context.fillStyle = theme.shot;
    for (const s of g.shots) {
      context.globalAlpha = 0.75;
      context.fillRect(Math.round((s.x - 1) * k), Math.round((s.y - 5) * k), 2 * k, 9 * k);
    }
    context.globalAlpha = 1;
    if (g.phase === "card" && g.halt > 0 && CARDS[g.card]!.name === "Real-Time Feed") clock(g);
    // new bullets come out from behind whoever fired them
    bullets(g, true);
    for (const f of g.foes) foe(g, f);
    for (const item of g.items) put(lettering("+", 12, theme.bullets[4]!), item.x, item.y);
    koi(g, false);
    beams(g);
    bullets(g, false);
    extras(g);
    // the dot goes over the bullets, so it is never lost
    if (focus) koi(g, true);
    if (g.player.bombing > 0) {
      const share = 1 - g.player.bombing / 45;
      context.strokeStyle = theme.shot;
      context.globalAlpha = 1 - share;
      context.lineWidth = 4 * k;
      context.beginPath();
      context.arc(g.player.x * k, g.player.y * k, share * 600 * k, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
      put(lettering("/clear", 22, theme.bullets[2]!), W / 2, H / 2);
    }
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
        caption("Swim up the context", 16, 2, 170);
        caption("toward the first message", 11, 3, 192);
      } else {
        const beaten = BOSSES[g.boss - 1]!;
        caption(`${beaten.name}: ${beaten.defeat}`, 13, beaten.accent, 170);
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
    if (g.t < 150) {
      if (CARDS[g.card - 1]?.boss !== card.boss) {
        caption(`${boss.name}: ${boss.enter}`, 13, boss.accent, 170);
      }
      caption(card.name, 24, boss.accent, 198);
      caption(card.line, 11, 2, 221);
      if (g.bonus > 0) caption(`Clean clear +${g.bonus}`, 13, 4, 250);
    }
  }

  function numbers(g: Game, best: number): void {
    const lives = "><> ".repeat(g.lives).trim() || "-";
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
    context.save();
    const x = Math.round(field.x * ratio);
    const y = Math.round(field.y * ratio);
    if (!blocks) {
      context.translate(x, y);
      context.beginPath();
      context.rect(0, 0, W * k, H * k);
      context.clip();
    }
    const hit = g.player.safe - 105;
    if (hit > 0 && g.bombs === 3 && !z3.look.reducedMotion) {
      context.translate((g.tick % 2 ? hit : -hit) * 0.3 * k, 0);
    }
    backdrop(g.tick / 60);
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
  return { draw, layout };
}
