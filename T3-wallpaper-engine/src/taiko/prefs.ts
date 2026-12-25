/** The two keys, kept in this browser. */
const STORAGE_KEY = "t3code:surprise-me:play:v1";

export interface Prefs {
  /** `KeyboardEvent.code` of the red and the blue key. */
  readonly don: string;
  readonly ka: string;
}

const DEFAULTS: Prefs = { don: "KeyF", ka: "KeyJ" };
/** Keys the game already uses for itself. */
export const RESERVED_KEYS: ReadonlySet<string> = new Set([
  "Escape",
  "Tab",
  "Enter",
  "NumpadEnter",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

export function readPrefs(): Prefs {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Prefs>;
    const code = (value: unknown, fallback: string) =>
      typeof value === "string" && value !== "" && !RESERVED_KEYS.has(value) ? value : fallback;
    const don = code(saved.don, DEFAULTS.don);
    const ka = code(saved.ka, DEFAULTS.ka);
    return don === ka ? DEFAULTS : { don, ka };
  } catch {
    return DEFAULTS;
  }
}

export function savePrefs(prefs: Prefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // The choice still holds while the game is open.
  }
}

export const keyName = (code: string) =>
  code.replace(/^Key|^Digit/, "").replace(/^Numpad/, "Num ") || code;
