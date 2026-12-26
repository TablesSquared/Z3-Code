/// <reference path="../../z3.d.ts" />
/** Cards, keys and the frame loop. */
import { createScreen } from "./draw.ts";
import { H, LEVELS, newGame, step } from "./logic.ts";
import type { Game, Input } from "./logic.ts";
import { BOSSES } from "./patterns.ts";
import { createSound } from "./sound.ts";

interface Save {
  level: number;
  auto: boolean;
  /** Classic bullets instead of the words of the chat. */
  plain: boolean;
  best: number[];
}

const saved = (z3.saved ?? {}) as Partial<Save>;
const save: Save = {
  level: LEVELS[saved.level ?? 1] ? (saved.level ?? 1) : 1,
  auto: saved.auto ?? true,
  plain: saved.plain ?? false,
  best: LEVELS.map((_, i) => saved.best?.[i] ?? 0),
};

const root = z3.root;
const style = document.createElement("style");
// [cheesecake] the start card has to fit a 300 pixel high frame
style.textContent =
  "@media (max-height:420px){.z3-card>div{gap:4px;padding:8px;max-width:21rem}.z3-card .z3-button{min-height:22px}.z3-card .help{display:none}}";
document.head.append(style);
const chat = z3.chat ?? [];
const screen = createScreen(root);
let game: Game = newGame(1, save.level, chat);
let mode: "arrive" | "start" | "play" | "pause" | "end" = "arrive";
let card: HTMLElement | null = null;
let sound: ReturnType<typeof createSound> | null = null;
let frame = 0;
let before = 0;
let owed = 0;
let record = false;
let after = 0;
let practise: number | undefined;
/** Ticks of the way up from the message box, and of the rush through the chat after a boss. */
let climb = 0;
let hurry = 0;

const held = new Set<string>();
const KEYS: Record<string, keyof Input> = {
  arrowleft: "left",
  a: "left",
  arrowright: "right",
  d: "right",
  arrowup: "up",
  w: "up",
  arrowdown: "down",
  s: "down",
  shift: "focus",
  z: "fire",
  " ": "fire",
  x: "bomb",
};
/** A tap shorter than a frame must still count. */
let bombTapped = false;

function input(): Input {
  const now: Input = { fire: save.auto, bomb: bombTapped };
  for (const key of held) now[KEYS[key]!] = true;
  return now;
}

const draw = () => screen.draw(game, held.has("shift"), save.best[game.level]!);

function element(tag: string, text: string, parent: Element): HTMLElement {
  const made = document.createElement(tag);
  made.textContent = text;
  parent.append(made);
  return made;
}

function button(text: string, parent: Element, run: () => void, kind?: string): HTMLElement {
  const made = element("button", text, parent);
  made.className = "z3-button";
  if (kind) made.dataset.kind = kind;
  made.onclick = run;
  return made;
}

function show(title: string, lines: string[]): HTMLElement {
  card?.remove();
  card = element("div", "", root);
  card.className = "z3-card";
  const inner = element("div", "", card);
  element("h2", title, inner);
  for (const line of lines) element("p", line, inner);
  return inner;
}

function showStart(focus = save.level): void {
  mode = "start";
  const inner = show("Context Storm", [
    "Fly up this chat. Four assistants are in the way.",
    "Arrows or WASD move, Shift slows, X is /clear.",
    save.auto ? "Esc or P pauses." : "Hold Z or Space to fire. Esc or P pauses.",
  ]);
  for (const line of [...inner.querySelectorAll("p")].slice(1)) line.className = "help";
  const row = element("div", "", inner);
  row.style.cssText = "display:flex;gap:4px";
  const levels = LEVELS.map((level, i) =>
    button(
      level.name,
      row,
      () => {
        save.level = i;
        z3.save(save);
        showStart(i);
      },
      i === save.level ? undefined : "outline",
    ),
  );
  levels.forEach((made, i) => made.setAttribute("aria-pressed", String(i === save.level)));
  element("p", `Best on ${LEVELS[save.level]!.name}: ${save.best[save.level]}`, inner);
  const go = button("Start (Enter)", inner, () => {
    practise = undefined;
    start();
  });
  element("p", "Practise one boss", inner);
  const bosses = element("div", "", inner);
  bosses.style.cssText = "display:flex;flex-wrap:wrap;justify-content:center;gap:4px";
  BOSSES.forEach((boss, i) =>
    button(
      boss.name,
      bosses,
      () => {
        practise = i;
        start();
      },
      "outline",
    ),
  );
  button(
    `Bullets: ${save.plain ? "classic" : "this chat's words"}`,
    inner,
    () => {
      save.plain = !save.plain;
      z3.save(save);
      showStart();
    },
    "ghost",
  );
  button(
    `Auto fire: ${save.auto ? "on" : "off"}`,
    inner,
    () => {
      save.auto = !save.auto;
      z3.save(save);
      showStart();
    },
    "ghost",
  );
  (focus === save.level ? go : levels[focus]!).focus({ preventScroll: true });
}

const CLIMB = 80;
const FLIGHT = 300;

/** The chat goes by at the pace that ends at its first message, and rushes between two bosses. */
function fly(): void {
  if (climb > 0) climb -= 1;
  if (hurry > 0) hurry -= 1;
  const calm = z3.look.reducedMotion;
  const hard = calm ? 0 : Math.max(climb > 0 ? climb / CLIMB : 0, hurry > 0 ? 0.8 : 0);
  const left = Math.max(20, FLIGHT - game.tick / 60);
  const pace = Math.min(calm ? 12 : 70, z3.above / left);
  // a short chat keeps some of itself for later
  const most = Math.min(1500, z3.above * 0.5);
  z3.scroll(Math.round(pace + hard * most));
  screen.fly(hard, calm ? 0 : (climb / CLIMB) ** 3 * (H * 0.3));
}

/** Opening it takes off at once, before the card asks anything. */
function takeOff(): void {
  climb = CLIMB;
  if (z3.look.reducedMotion) return arrive();
  before = performance.now();
  owed = 0;
  const lift = (now: number) => {
    if (mode !== "arrive") return;
    owed += Math.min(100, now - before);
    before = now;
    for (; owed >= 1000 / 60; owed -= 1000 / 60) {
      game.tick += 1;
      fly();
    }
    draw();
    if (climb === 0) arrive();
    else frame = requestAnimationFrame(lift);
  };
  frame = requestAnimationFrame(lift);
}

function arrive(): void {
  cancelAnimationFrame(frame);
  climb = 0;
  screen.fly(0, 0);
  z3.scroll(0);
  title();
}

/** Each boss brings its own tune; it plays on while the last explosion fades. */
const theme = () => (game.phase === "wave" ? 0 : game.boss + 1);

function run(fresh = false): void {
  mode = "play";
  card?.remove();
  card = null;
  root.focus({ preventScroll: true });
  sound ??= createSound();
  sound.theme(theme());
  sound.start(fresh);
  z3.playing(true);
  before = performance.now();
  owed = 0;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
}

function start(): void {
  record = false;
  after = 75;
  game = newGame(Math.floor(Math.random() * 2 ** 31), save.level, chat, practise, save.plain);
  run(true);
  if (game.practice) sound?.play("card");
}

function halt(): void {
  cancelAnimationFrame(frame);
  held.clear();
  bombTapped = false;
  z3.scroll(0);
  sound?.stop();
  z3.playing(false);
}

function keep(): void {
  if (game.practice || game.score <= save.best[game.level]!) return;
  save.best[game.level] = game.score;
  record = true;
  z3.save(save);
}

function pause(): void {
  held.clear();
  if (mode === "arrive") return arrive();
  if (mode !== "play") return;
  mode = "pause";
  halt();
  keep();
  draw();
  const inner = show("Paused", []);
  button("Resume (Enter)", inner, () => run()).focus({ preventScroll: true });
  button("Restart (R)", inner, start, "outline");
  button("Title", inner, title, "ghost");
}

function title(): void {
  game = newGame(1, save.level, chat);
  draw();
  showStart();
}

function end(): void {
  mode = "end";
  halt();
  keep();
  draw();
  const won = game.phase === "won";
  const boss = BOSSES[game.boss]!;
  const inner = show(
    won ? (game.practice ? "Practice done" : "Context cleared") : "Out of context",
    [
      won ? `${boss.name}: "${boss.defeat}"` : `${boss.name} kept the last word.`,
      `Score ${game.score}, graze ${game.graze}`,
      game.practice
        ? "Practice keeps no score."
        : record
          ? "New best!"
          : `Best ${save.best[game.level]}`,
    ],
  );
  button("Again (Enter)", inner, start);
  button("Title", inner, title, "outline");
  root.focus({ preventScroll: true });
}

function tick(now: number): void {
  owed += Math.min(250, now - before);
  before = now;
  // a slow frame runs at most four steps and drops the rest
  for (let n = 0; owed >= 1000 / 60 && n < 4; n += 1) {
    step(game, input());
    fly();
    if (game.phase === "wave" && game.t === 1) hurry = game.boss > 0 ? 100 : 60;
    if (screen.follow(game)) sound?.play("volley");
    bombTapped = false;
    owed -= 1000 / 60;
    sound?.theme(theme());
    for (const event of game.events) sound?.play(event);
    if (game.phase === "won" || game.phase === "lost") {
      // time to see the last explosion
      if (after > 0) after -= 1;
      else return end();
    }
  }
  if (owed >= 1000 / 60) owed = 0;
  draw();
  frame = requestAnimationFrame(tick);
}

addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (mode === "arrive") {
    if (key === "enter" || key === "escape") arrive();
    event.preventDefault();
    return;
  }
  if (mode === "play") {
    if (key === "escape" || key === "p") pause();
    else if (KEYS[key]) {
      held.add(key);
      if (key === "x") bombTapped = true;
    } else if (key !== "enter") return;
    event.preventDefault();
    return;
  }
  const onButton = event.target instanceof HTMLButtonElement;
  if (key === "enter") {
    // a focused button takes Enter itself, but never from a key still held down
    if (event.repeat) event.preventDefault();
    if (onButton || event.repeat) return;
    if (mode === "pause") run();
    else start();
  } else if (key === "escape") {
    if (mode === "pause") run();
    else z3.close();
  } else if (key === "p" && mode === "pause") run();
  else if (key === "r" && mode === "pause") start();
  else if (key !== " " || onButton) return;
  event.preventDefault();
});
addEventListener("keyup", (event) => {
  const key = event.key.toLowerCase();
  held.delete(key);
  if (mode === "play" && KEYS[key]) event.preventDefault();
});
addEventListener("blur", pause);
z3.on("pause", pause);
z3.on("look", () => {
  screen.layout();
  draw();
});
new ResizeObserver(() => {
  screen.layout();
  draw();
}).observe(root);

takeOff();
