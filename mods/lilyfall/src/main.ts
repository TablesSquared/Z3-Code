/// <reference path="../../z3.d.ts" />
/** The game's page: the pond, the cards over it and the keys. */
import { Engine, type Labels, type Look } from "./engine.ts";
import { LilySound } from "./sound.ts";

const LABELS: Labels = {
  score: "Score",
  best: "Best",
  level: "Level",
  next: "Next",
  hold: "Hold",
  freed: "Freed",
  rate: "1 point = 1 character",
};

type Screen = "start" | "play" | "paused" | "over";
type Choice = readonly [label: string, act: () => void, kind?: "outline" | "ghost"];

let screen: Screen = "start";
let best = Number((z3.saved as { best?: number } | null)?.best) || 0;
let card: HTMLElement | null = null;

const canvas = document.createElement("canvas");
canvas.ariaHidden = "true";
canvas.style.cssText = "position:absolute;top:0;left:0;pointer-events:none";
z3.root.append(canvas);

const look = (): Look => ({ ...z3.look, color: getComputedStyle(document.body).color });
const engine = new Engine(
  canvas,
  new LilySound(),
  {
    scored: (gained) => z3.earn(gained),
    over: (score, before) => {
      best = Math.max(before, score);
      z3.save({ best });
      go("over");
      const lines = [`Best: ${best}`];
      if (z3.look.holding) lines.push(`Characters freed: ${engine.earned}`);
      show("The pond is full", lines, [["Play again", start]], String(score));
    },
  },
  LABELS,
  look(),
);
engine.setBest(best);
engine.setEvil(z3.look.holding);

function go(next: Screen): void {
  screen = next;
  z3.playing(next === "play");
  card?.remove();
  card = null;
}

function show(
  title: string,
  lines: readonly string[],
  choices: readonly Choice[],
  score?: string,
): void {
  const box = document.createElement("div");
  box.role = "group";
  box.ariaLabel = title;
  const add = (tag: string, text: string) => {
    const element = document.createElement(tag);
    element.textContent = text;
    box.append(element);
    return element;
  };
  add("h2", title);
  if (score !== undefined) {
    const shown = add("p", score);
    shown.role = "status";
    shown.style.cssText = "font-size:24px;font-weight:600;line-height:1.3";
  }
  if (lines.length > 0) add("p", lines.join("\n")).style.whiteSpace = "pre-line";
  for (const [label, act, kind] of choices) {
    const button = add("button", label);
    button.className = "z3-button";
    if (kind !== undefined) button.dataset.kind = kind;
    if (choices.length > 1) button.style.width = "100%";
    button.onclick = act;
  }
  card = document.createElement("div");
  card.className = "z3-card";
  card.append(box);
  z3.root.append(card);
}

function start(): void {
  z3.root.focus();
  engine.setBest(best);
  engine.start();
  go("play");
}

function pause(): void {
  if (screen !== "play") return;
  engine.pause();
  go("paused");
  show(
    "Paused",
    [],
    [
      ["Resume (Esc)", resume],
      ["Restart (R)", start, "outline"],
      ["Leave", z3.close, "ghost"],
    ],
  );
}

function resume(): void {
  z3.root.focus();
  engine.run();
  go("play");
}

const PLAY_KEYS: Readonly<Record<string, () => void>> = {
  Escape: pause,
  KeyP: pause,
  ArrowLeft: () => engine.press(-1),
  ArrowRight: () => engine.press(1),
  ArrowDown: () => engine.setSoft(true),
  ArrowUp: () => engine.turn(1),
  KeyX: () => engine.turn(1),
  KeyZ: () => engine.turn(-1),
  Space: () => engine.drop(),
  KeyC: () => engine.hold(),
  ShiftLeft: () => engine.hold(),
  ShiftRight: () => engine.hold(),
};
const PAUSE_KEYS: Readonly<Record<string, () => void>> = {
  Escape: resume,
  KeyP: resume,
  KeyR: start,
  Enter: resume,
  NumpadEnter: resume,
};
// a hard drop still being pressed must not scroll or start anything
const CARD_KEYS: Readonly<Record<string, () => void>> = {
  Escape: z3.close,
  Enter: start,
  NumpadEnter: start,
  Space: () => {},
};

addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const { code, repeat } = event;
  const presses = code === "Enter" || code === "NumpadEnter" || code === "Space";
  if (screen !== "play" && presses && document.activeElement instanceof HTMLButtonElement) return;
  const keys = screen === "play" ? PLAY_KEYS : screen === "paused" ? PAUSE_KEYS : CARD_KEYS;
  const act = keys[code];
  if (act === undefined) return;
  event.preventDefault();
  if (!repeat) act();
});
addEventListener("keyup", ({ code }) => {
  if (code === "ArrowLeft") engine.release(-1);
  else if (code === "ArrowRight") engine.release(1);
  else if (code === "ArrowDown") engine.setSoft(false);
});

z3.on("pause", pause);
z3.on("look", () => {
  engine.setLook(look());
  engine.setEvil(z3.look.holding);
});
new ResizeObserver(() =>
  engine.resize(z3.root.clientWidth, z3.root.clientHeight, devicePixelRatio || 1),
).observe(z3.root);

show(
  "Tetris",
  [
    "Fill rows to wash them away.",
    "← / → move · ↑ / X rotate · Z reverse",
    "↓ soft drop · Space hard drop · C hold",
  ],
  [["Start (Enter)", start]],
);
