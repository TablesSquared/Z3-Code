/**
 * Playing the lane game with fingers on the touchpad. Only the Rust desktop app tells them apart;
 * everywhere else a page sees a touchpad as one mouse.
 */
import type { DesktopTrackpad, DesktopTrackpadTouch } from "@t3tools/contracts/ipc";

import { type Fit, readFit } from "./calibrate";
import { CELLS } from "./spread";

const STORAGE_KEY = "t3code:surprise-me:trackpad";
const QUIET_KEY = "t3code:surprise-me:trackpad-quiet";
const FIT_KEY = "t3code:surprise-me:trackpad-fit";

/** Where a finger is on the floor, in cells. */
export const cellOf = (x: number, { left, right }: Fit): number =>
  Math.min(1, Math.max(0, (x - left) / (right - left))) * CELLS;

export function readSavedFit(): Fit {
  try {
    return readFit(window.localStorage.getItem(FIT_KEY));
  } catch {
    return readFit(null);
  }
}

export function saveFit(fit: Fit): void {
  try {
    window.localStorage.setItem(FIT_KEY, JSON.stringify(fit));
  } catch {
    // The fit still holds while the game is open.
  }
}

export function readTrackpadOn(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

export function saveTrackpadOn(on: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // The choice still holds while the game is open.
  }
}

/** Whether the touchpad only plays during a song: no system gestures, scrolling, zoom or clicks. */
export function readQuiet(): boolean {
  try {
    return window.localStorage.getItem(QUIET_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveQuiet(on: boolean): void {
  try {
    window.localStorage.setItem(QUIET_KEY, on ? "on" : "off");
  } catch {
    // The choice still holds while the game is open.
  }
}

const TOUCHPAD_EVENTS = [
  "wheel",
  "pointerdown",
  "mousedown",
  "mouseup",
  "click",
  "auxclick",
  "dblclick",
  "contextmenu",
] as const;

/** Keeps the page from taking the fingers for scrolling, zooming and clicking until called. */
function holdPage(): () => void {
  const swallow = (event: Event) => {
    // Enter on a button is a click too, with no press behind it.
    if (event.type === "click" && (event as MouseEvent).detail === 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const options = { capture: true, passive: false };
  for (const name of TOUCHPAD_EVENTS) window.addEventListener(name, swallow, options);
  return () => {
    for (const name of TOUCHPAD_EVENTS) window.removeEventListener(name, swallow, options);
  };
}

/** `null` in a browser, in the Electron app and without a precision touchpad. */
export async function findTrackpad(): Promise<DesktopTrackpad | null> {
  try {
    return (await window.desktopBridge?.getTrackpad?.()) ?? null;
  } catch {
    return null;
  }
}

/**
 * Reports the fingers until the returned function is called. With `pointer`, the mouse pointer is
 * kept on that spot, so taps do not click anywhere else. With `quiet`, the touchpad does nothing but
 * play meanwhile.
 */
export function watchTrackpad(
  onTouches: (touches: readonly DesktopTrackpadTouch[]) => void,
  onProblem: () => void,
  pointer?: { readonly x: number; readonly y: number },
  quiet = false,
): () => void {
  const bridge = window.desktopBridge;
  let live = true;
  const stop = bridge?.onTrackpadTouches?.(onTouches);
  const release = quiet ? holdPage() : undefined;
  bridge?.readTrackpad?.(true, pointer, quiet).catch(() => {
    if (live) onProblem();
  });
  return () => {
    live = false;
    stop?.();
    release?.();
    void bridge?.readTrackpad?.(false).catch(() => {});
  };
}
