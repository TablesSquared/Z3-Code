/** The song list rolling to a random song. Only a show: the song is picked before it starts. */
import { useLayoutEffect, useRef, type ReactNode } from "react";

/** One row of the list, in CSS pixels. */
const ROW = 22;
const ROLL_MS = 2_000;
const TICK_GAP = 45;

/** The songs that roll by before the list stands still. */
export interface Roll<Song> {
  readonly passing: readonly Song[];
}

/** When each row passes the mark, on the same curve as the roll. */
export function tickTimes(rows: number): number[] {
  const times: number[] = [];
  for (let row = 1; row <= rows; row += 1) {
    const at = ROLL_MS * (1 - (1 - row / rows) ** (1 / 3));
    if (at - (times.at(-1) ?? -TICK_GAP) >= TICK_GAP) times.push(at);
  }
  return times;
}

export function Reel({
  rows,
  mark,
  onTick,
  onLanded,
  children,
}: {
  /** How many rows roll by. */
  rows: number;
  /** The row the song lands on. */
  mark: number;
  onTick: () => void;
  onLanded: () => void;
  children: ReactNode;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- runs the roll on the element, with its clicks, once
  useLayoutEffect(() => {
    const roll = strip.current!.animate(
      [{ transform: `translateY(${rows * ROW}px)` }, { transform: "translateY(0)" }],
      { duration: ROLL_MS, easing: "cubic-bezier(0.33, 1, 0.68, 1)", fill: "both" },
    );
    roll.addEventListener("finish", onLanded);
    const ticks = tickTimes(rows).map((at) => window.setTimeout(onTick, at));
    return () => {
      roll.removeEventListener("finish", onLanded);
      roll.cancel();
      for (const tick of ticks) window.clearTimeout(tick);
    };
  }, [rows, onTick, onLanded]);
  return (
    <div data-taiko-reel aria-hidden>
      <div ref={strip}>{children}</div>
      <span data-taiko-mark style={{ top: mark * ROW }}>
        {"=>"}
      </span>
    </div>
  );
}
