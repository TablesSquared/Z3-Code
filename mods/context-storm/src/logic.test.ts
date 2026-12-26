import assert from "node:assert/strict";
import { test } from "node:test";

import { BOSS_ART, squares } from "./art.ts";
import {
  BANNER,
  H,
  HITBOX,
  inBeam,
  LEVELS,
  MAX_BULLETS,
  newGame,
  spawn,
  startCard,
  step,
  W,
} from "./logic.ts";
import type { Game, Input } from "./logic.ts";
import { arrange, THEMES } from "./music.ts";
import { BOSSES, CARDS } from "./patterns.ts";

const CHAT = [
  { role: "user", text: "please fix the flaky login test in auth.spec.ts" },
  { role: "assistant", text: "I will read the file, run the suite and patch the race condition." },
];
const game = (level = 1, seed = 7, plain = false) => newGame(seed, level, CHAT, undefined, plain);
const run = (g: Game, ticks: number, input: Input = {}) => {
  for (let i = 0; i < ticks; i += 1) step(g, input);
};

test("movement stays in the field and diagonals are not faster", () => {
  const g = game();
  run(g, 1, { left: true, up: true });
  assert.ok(Math.abs(Math.hypot(g.player.x - W / 2, g.player.y - (H - 60)) - 200 / 60) < 1e-9);
  run(g, 600, { left: true, down: true });
  assert.equal(g.player.x, 8);
  assert.equal(g.player.y, H - 12);
});

test("a hit takes a life and gives invulnerability", () => {
  const g = game();
  const b = spawn(g, 0, 0, 0, 0)!;
  b.x = g.player.x;
  b.y = g.player.y;
  step(g, {});
  assert.equal(g.lives, 2);
  assert.ok(g.player.safe > 100);
  assert.equal(g.bullets.length, 0);
});

test("touching an enemy hurts, but not while its card is announced", () => {
  const g = game();
  startCard(g, 0);
  const stay = () => Object.assign(g.player, { x: g.foes[0]!.x, y: g.foes[0]!.y });
  for (let i = 0; i < BANNER; i += 1) {
    stay();
    step(g, {});
  }
  assert.equal(g.lives, 3);
  for (let i = 0; i < 3; i += 1) {
    stay();
    step(g, {});
  }
  assert.equal(g.lives, 2);
});

test("no card falls silent when the player stays close to the enemy", () => {
  const fired = (card: number, close: boolean) => {
    const g = game();
    startCard(g, card);
    let count = 0;
    for (let i = 0; i < BANNER + 600; i += 1) {
      const foe = g.foes[0]!;
      Object.assign(g.player, close ? { x: foe.x, y: foe.y + 30 } : { x: W / 2, y: H - 60 });
      g.player.safe = 2;
      step(g, {});
      count += g.bullets.filter((b) => b.born === g.tick).length;
    }
    return count;
  };
  for (let card = 0; card < CARDS.length; card += 1) {
    const [near, far] = [fired(card, true), fired(card, false)];
    assert.ok(near > far * 0.75, `${CARDS[card]!.name}: ${near} of ${far}`);
  }
});

test("the last life ends the run", () => {
  const g = game();
  g.lives = 1;
  const b = spawn(g, 0, 0, 0, 0)!;
  b.x = g.player.x;
  b.y = g.player.y;
  step(g, {});
  assert.equal(g.phase, "lost");
});

test("a bomb clears every bullet once per press", () => {
  const g = game();
  for (let i = 0; i < 50; i += 1) spawn(g, i * 7, 100, 0, 0);
  run(g, 3, { bomb: true });
  assert.equal(g.bullets.length, 0);
  assert.equal(g.bombs, 2);
  assert.ok(g.player.safe > 0);
});

test("graze counts once per bullet", () => {
  const g = game();
  const b = spawn(g, 0, 0, 0, 0)!;
  b.x = g.player.x + 10;
  b.y = g.player.y;
  run(g, 20);
  assert.equal(g.graze, 1);
  assert.equal(g.lives, 3);
});

/** Card `i` is over: the next one, the next boss's helpers, or the end. */
const after = (g: Game, i: number) => {
  const next = CARDS[i + 1];
  if (!next) return g.phase === "won";
  if (next.boss === CARDS[i]!.boss) return g.card === i + 1;
  return g.phase === "wave" && g.boss === next.boss;
};

test("there are eleven cards under four bosses, each 25 to 35 seconds", () => {
  assert.equal(CARDS.length, 11);
  assert.deepEqual(
    BOSSES.map((boss) => boss.name),
    ["ChatGPT", "Gemini", "Grok", "Claude"],
  );
  assert.deepEqual(
    CARDS.map((card) => card.boss),
    [0, 0, 1, 1, 2, 2, 3, 3, 3, 3, 3],
  );
  assert.ok(CARDS.every((card) => card.limit >= 25 && card.limit <= 35));
});

test("practice plays one boss and then ends", () => {
  const g = newGame(1, 0, CHAT, 2);
  for (let t = 0; t < 10000 && (g.phase as Game["phase"]) !== "won"; t += 1) {
    g.player.safe = 2;
    step(g, {});
    assert.equal(g.boss, 2);
  }
  assert.equal(g.phase, "won");
});

test("a knife only hits along its blade", () => {
  const near = (dx: number, dy: number) => {
    const g = game();
    const knife = spawn(g, 0, 0, 0, 1, { shape: "knife" })!;
    knife.vy = 0;
    knife.x = g.player.x + dx;
    knife.y = g.player.y + dy;
    step(g, {});
    return g.lives < 3;
  };
  assert.ok(near(0, 8));
  assert.ok(!near(8, 0));
});

test("made-up words are harmless and there are real ones beside them", () => {
  const g = game();
  startCard(g, 0);
  run(g, BANNER + 2);
  const fakes = g.bullets.filter((b) => b.fake);
  assert.ok(fakes.length > 0 && fakes.length < g.bullets.length);
  assert.ok(fakes.every((b) => b.ghost));
});

for (const [i, card] of CARDS.entries()) {
  test(`${card.name} starts, attacks, and ends by time-out and by damage`, () => {
    const g = game();
    startCard(g, i);
    assert.equal(g.card, i);
    assert.ok(g.foes.length >= 1);
    let most = 0;
    for (let t = 0; t < BANNER + card.limit * 60 - 1; t += 1) {
      g.player.safe = 2;
      step(g, {});
      most = Math.max(most, g.bullets.length + g.beams.length);
    }
    assert.ok(most > 20, `only ${most}`);
    assert.equal(g.card, i);
    g.player.safe = 2;
    step(g, {});
    assert.ok(after(g, i));

    const h = game();
    startCard(h, i);
    run(h, BANNER + 1);
    for (const foe of h.foes) foe.hp = 0;
    step(h, {});
    assert.ok(h.events.includes("clear"));
    assert.ok(h.bonus > 0);
    assert.ok(after(h, i));
  });
}

test("the bullet cap holds", () => {
  const g = game();
  for (let i = 0; i < 900; i += 1) spawn(g, (i * 37) % W, 20, 0, 0);
  assert.equal(g.bullets.length, MAX_BULLETS);
});

test("the same seed gives the same run", () => {
  const play = () => {
    const g = game(2, 42);
    startCard(g, 10);
    for (let i = 0; i < 1500; i += 1)
      step(g, { fire: true, left: i % 90 < 45, right: i % 90 >= 45 });
    return JSON.stringify({ ...g, spare: [] });
  };
  assert.equal(play(), play());
});

test("an empty chat works", () => {
  const g = newGame(3, 1, []);
  assert.ok(g.words.length >= 40);
  run(g, 2000, { fire: true });
  assert.ok(g.words.every((word) => word.length <= 10));
});

test("a bullet appears 60 units from the player, or 18 if an enemy fires it", () => {
  for (let i = -1; i < CARDS.length; i += 1) {
    const g = game(2, 11 + i);
    if (i >= 0) startCard(g, i);
    for (let t = 0; t < 2400; t += 1) {
      g.player.safe = 2;
      // a wandering player, high up as often as low
      step(g, {
        left: t % 260 < 130,
        right: t % 260 >= 130,
        up: t % 700 < 150,
        down: t % 700 >= 350 && t % 700 < 500,
      });
      for (const b of g.bullets) {
        if (b.born !== g.tick) continue;
        const dx = Math.max(Math.abs(b.x - g.player.x) - b.hx, 0);
        // bullets have moved one step since
        const fired = g.foes.some((f) => Math.hypot(f.x - b.x, f.y - b.y) < f.r + 16);
        assert.ok(Math.hypot(dx, b.y - g.player.y) >= (fired ? 14 : 56), `card ${i} tick ${t}`);
      }
    }
  }
});

/** Tries every move a few steps ahead, taking bullets as going straight on. */
function dodge(g: Game): Input {
  const boss = g.foes[0];
  const home = { x: boss?.x ?? W / 2, y: H - 70 };
  let best: Input = {};
  let top = -Infinity;
  for (const focus of [false, true]) {
    for (const dx of [-1, 0, 1]) {
      for (const dy of [-1, 0, 1]) {
        const step = (focus ? 90 : 200) / 60 / (dx && dy ? Math.SQRT2 : 1);
        let value = 0;
        let x = g.player.x;
        let y = g.player.y;
        for (let t = 1; t <= 30; t += 1) {
          if (t <= 12) {
            x = Math.min(W - 8, Math.max(8, x + dx * step));
            y = Math.min(H - 12, Math.max(16, y + dy * step));
          }
          const moved = Math.max(0, t - g.halt);
          for (const b of g.bullets) {
            if (b.ghost) continue;
            const by = b.y + b.vy * moved;
            if (Math.abs(by - y) > 24) continue;
            let bx = b.x + b.vx * moved;
            if (b.bounce && bx < 4) bx = 8 - bx;
            if (b.bounce && bx > W - 4) bx = 2 * W - 8 - bx;
            const along = Math.min(b.hx, Math.max(-b.hx, (x - bx) * b.ux + (y - by) * b.uy));
            const gap = Math.hypot(x - bx - along * b.ux, y - by - along * b.uy) - b.hy - HITBOX;
            if (gap < 5) value -= (gap < 1 ? 1000 : 20) / t;
          }
          for (const beam of g.beams) {
            if (t > beam.warn - 20 && inBeam(beam, x, y, HITBOX + 6)) value -= 200 / t;
          }
        }
        value -= Math.hypot(x - home.x, (y - home.y) * 1.5) * 0.02;
        if (value > top) {
          top = value;
          best = { left: dx < 0, right: dx > 0, up: dy < 0, down: dy > 0, focus, fire: true };
        }
      }
    }
  }
  return best;
}

test("classic bullets carry no words", () => {
  const seen = new Set<string>();
  for (const i of CARDS.keys()) {
    const g = game(1, 7, true);
    startCard(g, i);
    for (let t = 0; t < 900; t += 1) {
      g.player.safe = 2;
      step(g, {});
      for (const b of g.bullets) seen.add(b.shape);
    }
  }
  assert.ok(!seen.has("word"));
  for (const shape of ["ball", "orb", "rice"]) assert.ok(seen.has(shape), shape);
});

for (const plain of [false, true])
  test(`a simple dodging bot gets through each card on Easy, ${plain ? "classic" : "words"}`, () => {
    const report: string[] = [];
    for (const [i, card] of CARDS.entries()) {
      const g = game(0, 5, plain);
      startCard(g, i);
      let hits = 0;
      let ticks = 0;
      while (g.card === i && g.phase === "card") {
        step(g, dodge(g));
        ticks += 1;
        if (g.events.includes("hit")) hits += 1;
        g.lives = 3;
      }
      const how = ticks < BANNER + card.limit * 60 ? "beaten" : "timed out";
      report.push(`${card.name}: ${hits} hits, ${how} at ${(ticks / 60).toFixed(0)} s`);
      assert.ok(hits <= 3, report.join("; "));
    }
    console.log(report.join("\n"));
  });

test("every difficulty can be played through", () => {
  for (const level of LEVELS.keys()) {
    const g = game(level, 9);
    let ticks = 0;
    let hits = 0;
    while (g.phase !== "won" && ticks < 30000) {
      step(g, dodge(g));
      ticks += 1;
      if (g.events.includes("hit")) hits += 1;
      g.lives = 3;
    }
    assert.equal(g.phase, "won");
    console.log(
      `${LEVELS[level]!.name}: ${(ticks / 60).toFixed(0)} s, ${hits} hits, score ${g.score}`,
    );
  }
});

test("each boss has its own outline and moves between poses", () => {
  const poses = ["stand", "step", "cast"] as const;
  const outlines = BOSS_ART.map((art) =>
    poses.map((pose) => {
      if ("poses" in art) {
        assert.equal(art.poses[pose].length, 22);
        for (const row of art.poses[pose]) assert.equal(row.length, 24);
      }
      return squares(art, pose)
        .map(([x, y]) => `${x},${y}`)
        .join(" ");
    }),
  );
  assert.equal(new Set(outlines.flat()).size, BOSS_ART.length * poses.length);
});

test("every tune fills its bars and rests on its chords", () => {
  assert.equal(THEMES.length, BOSSES.length + 1);
  for (const theme of THEMES) {
    const bars = arrange(theme);
    assert.equal(bars.length, 32);
    for (const [i, bar] of bars.entries()) {
      const where = `${theme.name}, bar ${i + 1}`;
      const end = bar.notes.at(-1)!;
      assert.ok(end.at + end.length === 16 || end.at + end.length === 12, where);
      // long notes belong to the chord, or are its seventh, ninth or a passing fourth
      for (const { note, length } of bar.notes) {
        assert.ok(note >= 64 && note <= 96, where);
        const above = (note - bar.chord[0]!) % 12;
        if (length >= 6) assert.ok([0, 2, 3, 4, 7, 10, 11].includes(above), `${where}: ${above}`);
      }
    }
  }
});
