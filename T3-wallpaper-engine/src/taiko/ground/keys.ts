/**
 * The keys of the lane game. You say which rows of the keyboard you play on, and which keys lie
 * farthest left and right; each row is spread over the whole floor. By `KeyboardEvent.code`, so the places on the
 * keyboard count, not the letters on them.
 */
import { CELLS } from "./spread";

export const AIR_KEY = "Space";
const STORAGE_KEY = "t3code:surprise-me:keys";

const letters = (row: string) => [...row].map((letter) => `Key${letter}`);
/** Each row with how far it is shifted, in keys. */
const ROWS = [
  { shift: 0, codes: [..."1234567890"].map((digit) => `Digit${digit}`).concat("Minus", "Equal") },
  { shift: 0.5, codes: letters("QWERTYUIOP").concat("BracketLeft", "BracketRight", "Backslash") },
  { shift: 0.75, codes: letters("ASDFGHJKL").concat("Semicolon", "Quote") },
  { shift: 1.25, codes: letters("ZXCVBNM").concat("Comma", "Period", "Slash") },
] as const;
const SIGNS: Readonly<Record<string, string>> = {
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
};
export const nameOf = (code: string) => SIGNS[code] ?? code.replace(/^Key|^Digit/, "");

/** The rows by their first and last key. */
export const ROW_NAMES = ROWS.map(({ codes }) => `${nameOf(codes[0]!)} – ${nameOf(codes.at(-1)!)}`);

export interface KeyRange {
  readonly left: string;
  readonly right: string;
  /** Rows played on, 0 for the digits. */
  readonly rows: readonly number[];
}
export const USUAL_RANGE: KeyRange = { left: "KeyA", right: "Semicolon", rows: [2] };
const LEAST_APART = 2.5;

/** A key and the cells it covers. `row` counts the rows in use, from the top. */
export interface PlayKey {
  readonly code: string;
  readonly row: number;
  readonly left: number;
  readonly width: number;
}

function spotOf(code: string): { readonly row: number; readonly x: number } | null {
  for (const [row, { shift, codes }] of ROWS.entries()) {
    const at = (codes as readonly string[]).indexOf(code);
    if (at >= 0) return { row, x: at + shift };
  }
  return null;
}

export const rowOf = (code: string): number => spotOf(code)?.row ?? 0;
export const isPlayKey = (code: string): boolean => spotOf(code) !== null;

/** Whether there is room for a game between the two. */
export function isRange({ left, right }: Omit<KeyRange, "rows">): boolean {
  const from = spotOf(left);
  const to = spotOf(right);
  return from !== null && to !== null && to.x - from.x >= LEAST_APART;
}

export function layoutKeys(range: KeyRange): readonly PlayKey[] {
  const { left, right, rows } = isRange(range) ? range : USUAL_RANGE;
  const from = spotOf(left)!;
  const to = spotOf(right)!;
  return ROWS.filter((_, at) => rows.includes(at)).flatMap(({ shift, codes }, row) => {
    const inside = codes.filter((_, at) => at + shift > from.x - 0.6 && at + shift < to.x + 0.6);
    const width = CELLS / inside.length;
    return inside.map((code, at) => ({ code, row, left: at * width, width }));
  });
}

/** `null` until the keys were set up once. */
export function readRange(): KeyRange | null {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!Array.isArray(saved)) return null;
    const [left, right] = [String(saved[0]), String(saved[1])];
    const picked = saved.slice(2).filter((row) => ROWS[row as number] !== undefined) as number[];
    const range = { left, right, rows: picked.length > 0 ? picked : [rowOf(left), rowOf(right)] };
    return isRange(range) ? range : null;
  } catch {
    return null;
  }
}

export function saveRange({ left, right, rows }: KeyRange): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([left, right, ...rows]));
  } catch {
    // The choice still holds while the game is open.
  }
}
