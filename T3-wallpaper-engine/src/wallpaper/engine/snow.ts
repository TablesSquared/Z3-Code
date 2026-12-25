import type { Scene } from "./runtime";

/** Distance between two dots of the grid that flakes and snowdrifts are drawn on. */
const CELL = 12;
const REACH = 70;
const MAX_DRIFT = 0.4;
/** Calm flakes change their dot at most three times a second; blown ones need more frames. */
const CALM_RATE = 12;
const BUSY_RATE = 30;
const BUSY_SECONDS = 2;
/** Two neighbouring columns may differ by this many dots before snow slides. */
const SLOPE = 1;

interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  readonly fall: number;
  readonly sway: number;
  readonly bright: number;
}

/** Lets snow slide to a lower neighbour, one dot per column. */
export function slide(drift: number[]): void {
  for (let i = 0; i < drift.length; i += 1) {
    const left = i > 0 ? drift[i - 1]! : Infinity;
    const right = i < drift.length - 1 ? drift[i + 1]! : Infinity;
    const low = left < right ? i - 1 : i + 1;
    const lowest = Math.min(left, right);
    if (drift[i]! - lowest > SLOPE) {
      drift[i]! -= 1;
      drift[low]! += 1;
    }
  }
}

/** Snow that settles in drifts. The pointer blows flakes away and digs through the drifts. */
export const snow: Scene = (stage) => {
  let flakes: Flake[] = [];
  let drift: number[] = [];
  let now = 0;
  let busyUntil = 0;

  const flake = (x: number, y: number, vx = 0, vy = 0): Flake => ({
    x,
    y,
    vx,
    vy,
    fall: 14 + Math.random() * 26,
    sway: Math.random() * 6.28,
    bright: 0.25 + Math.random() * 0.4,
  });
  const top = (column: number) => stage.height - (drift[column] ?? 0) * CELL;

  const resize = () => {
    const columns = Math.ceil(stage.width / CELL);
    // [cheesecake] start with a few hills so the floor is not bare
    drift = Array.from({ length: columns }, (_, i) =>
      Math.max(
        0,
        Math.round(Math.sin(i / 9) * 3 + Math.sin(i / 23 + 1) * 4 + (i / columns) ** 6 * 14),
      ),
    );
    const wanted = Math.round((stage.width * stage.height) / 7000);
    flakes = Array.from({ length: wanted }, () =>
      flake(Math.random() * stage.width, Math.random() * stage.height),
    );
  };
  resize();

  /** Digs one dot out of each column near the pointer and throws it. */
  const dig = (x: number, y: number, vx: number, vy: number) => {
    const first = Math.max(0, Math.floor((x - REACH / 2) / CELL));
    const last = Math.min(drift.length - 1, Math.floor((x + REACH / 2) / CELL));
    for (let column = first; column <= last; column += 1) {
      if (drift[column]! <= 0 || y < top(column) - CELL) continue;
      drift[column]! -= 1;
      flakes.push(flake(column * CELL, top(column) - CELL, vx + (Math.random() - 0.5) * 80, vy));
    }
  };

  return {
    resize,
    rate: () => (now < busyUntil ? BUSY_RATE : CALM_RATE),
    move(x, y, dx, dy) {
      const speed = Math.hypot(dx, dy);
      if (speed === 0) return;
      busyUntil = now + BUSY_SECONDS;
      for (const each of flakes) {
        const away = Math.hypot(each.x - x, each.y - y);
        if (away > REACH) continue;
        const push = (1 - away / REACH) * 9;
        each.vx += dx * push;
        each.vy += dy * push;
      }
      if (speed > 2) dig(x, y, dx * 8, -60 - Math.random() * 60);
    },
    press(x, y) {
      busyUntil = now + BUSY_SECONDS;
      for (let i = 0; i < 24; i += 1) {
        const angle = (i / 24) * 6.28;
        flakes.push(flake(x, y, Math.cos(angle) * 160, Math.sin(angle) * 160));
      }
      dig(x, y, 0, -160);
    },
    frame(dt, time) {
      now = time;
      const { ctx, width, height } = stage;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = stage.dark ? "#fff" : "#1f2933";
      const wanted = Math.round((width * height) / 7000);
      const calm = Math.exp(-1.6 * dt);
      const highest = Math.floor((height * MAX_DRIFT) / CELL);

      flakes = flakes.filter((each) => {
        each.vx *= calm;
        each.vy *= calm;
        each.x += (each.vx + Math.sin(time * 0.7 + each.sway) * 8) * dt;
        each.y += (each.vy + each.fall) * dt;
        if (each.x < 0) each.x += width;
        if (each.x >= width) each.x -= width;
        const column = Math.floor(each.x / CELL);
        if (each.y >= top(column)) {
          if (drift[column] !== undefined && drift[column] < highest) drift[column] += 1;
          return false;
        }
        return true;
      });
      while (flakes.length < wanted) flakes.push(flake(Math.random() * width, -CELL));
      slide(drift);
      // [cheesecake] slow melt keeps the drifts from filling the screen
      if (Math.random() < dt * drift.length * 0.02) {
        const column = Math.floor(Math.random() * drift.length);
        if (drift[column]! > 0) drift[column]! -= 1;
      }

      for (const each of flakes) {
        ctx.globalAlpha = each.bright;
        ctx.fillRect(Math.round(each.x / CELL) * CELL, Math.round(each.y / CELL) * CELL, 2, 2);
      }
      // [cheesecake] one path for the whole drift instead of thousands of draws
      ctx.beginPath();
      for (let column = 0; column < drift.length; column += 1) {
        for (let row = 1; row <= drift[column]!; row += 1) {
          ctx.rect(column * CELL, height - row * CELL + CELL / 2, 2, 2);
        }
      }
      ctx.globalAlpha = 0.35;
      ctx.fill();
      ctx.globalAlpha = 1;
    },
  };
};
