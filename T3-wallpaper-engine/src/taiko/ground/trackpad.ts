/**
 * Playing the lane game with fingers on the touchpad. A page sees a touchpad as one mouse, so the
 * Rust desktop app tells the fingers apart, and elsewhere on Windows and Linux a small helper program does.
 */
import type { DesktopTrackpad, DesktopTrackpadTouch } from "@t3tools/contracts/ipc";

import { type FolderTarget, onWindows } from "../../wallpaper/folderWallpapers";
import { readDrumFit } from "../drum/calibrate";
import { type DrumFit, PHONE_DRUM, USUAL_DRUM } from "../drum/drum";
import type { SongGame } from "../store";
import { type Fit, readFit, USUAL_FIT } from "./calibrate";
import { CELLS } from "./spread";
import type { TrackpadHelper } from "./trackpadHelper";

const STORAGE_KEY = "t3code:surprise-me:trackpad";
const QUIET_KEY = "t3code:surprise-me:trackpad-quiet";
const DRUM_ON_KEY = "t3code:surprise-me:trackpad-drum-on";
const GESTURES_KEY = "t3code:surprise-me:trackpad-gestures-off";
const FIT_KEY = "t3code:surprise-me:trackpad-fit";
const PHONE_FIT_KEY = "t3code:surprise-me:phone-fit";
const DRUM_KEY = "t3code:surprise-me:trackpad-drum";
const PHONE_DRUM_KEY = "t3code:surprise-me:phone-drum";

/** Where a finger is on the floor, in cells. */
export const cellOf = (x: number, { left, right }: Fit): number =>
  Math.min(1, Math.max(0, (x - left) / (right - left))) * CELLS;

/** The lanes are drawn on the phone, so all of its width counts. */
export const PHONE_FIT: Fit = { ...USUAL_FIT, left: 0, right: 1 };

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const save = (key: string, value: string): void => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // It still holds while the game is open.
  }
};

export const readSavedFit = (phone = false): Fit => {
  if (!phone) return readFit(read(FIT_KEY));
  const saved = read(PHONE_FIT_KEY);
  return saved === null ? PHONE_FIT : { ...readFit(saved), left: 0, right: 1 };
};
export const saveFit = (fit: Fit, phone = false): void =>
  save(phone ? PHONE_FIT_KEY : FIT_KEY, JSON.stringify(fit));

export const readDrum = (phone: boolean): DrumFit =>
  readDrumFit(read(phone ? PHONE_DRUM_KEY : DRUM_KEY), phone ? PHONE_DRUM : USUAL_DRUM);
export const saveDrum = (fit: DrumFit, phone: boolean): void =>
  save(phone ? PHONE_DRUM_KEY : DRUM_KEY, JSON.stringify(fit));

/** Whether Windows' three and four finger gestures go off for a song. Off means a changed setting. */
export const readGesturesOff = (): boolean => read(GESTURES_KEY) === "on";
export const saveGesturesOff = (on: boolean): void => save(GESTURES_KEY, on ? "on" : "off");

const onKey = (game: SongGame) => (game === "taiko" ? DRUM_ON_KEY : STORAGE_KEY);
export const readTrackpadOn = (game: SongGame): boolean => read(onKey(game)) === "on";
export const saveTrackpadOn = (on: boolean, game: SongGame): void =>
  save(onKey(game), on ? "on" : "off");

/** Whether the touchpad only plays during a song: no system gestures, scrolling, zoom or clicks. */
export const readQuiet = (): boolean => read(QUIET_KEY) !== "off";
export const saveQuiet = (on: boolean): void => save(QUIET_KEY, on ? "on" : "off");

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

/** Whether it is the helper that reads the touchpad, instead of the desktop app itself. */
export const usesHelper = () => !hasBridge();
const hasBridge = () => window.desktopBridge?.getTrackpad !== undefined;

/** Whether the page is on Linux; Android says Linux too. */
export const onLinux = () =>
  navigator.userAgent.includes("Linux") && !navigator.userAgent.includes("Android");

/** Whether looking for a touchpad makes sense: the page and Scratch share one computer. */
export const mayHaveTrackpad = (target: FolderTarget | null): target is FolderTarget =>
  hasBridge() ||
  (target !== null &&
    (onWindows(target)
      ? navigator.userAgent.includes("Windows")
      : target.root.startsWith("/") && onLinux()) &&
    (window.desktopBridge !== undefined ||
      ["localhost", "127.0.0.1"].includes(window.location.hostname)));

/** One helper for all open games; the last one ends it. */
let starting: Promise<TrackpadHelper | "denied" | null> | null = null;
let helper: TrackpadHelper | null = null;
const users = new Set<(pad: DesktopTrackpad | null, denied?: boolean) => void>();

function startOnce(target: FolderTarget): void {
  if (starting !== null) return;
  const own = import("./trackpadHelper").then(({ startHelper }) =>
    startHelper(target, () => {
      if (starting !== own) return;
      starting = null;
      helper = null;
      for (const tell of users) tell(null);
    }),
  );
  starting = own;
  own.then(
    (made) => {
      if (starting !== own) {
        if (made !== "denied") made?.close();
        return undefined;
      }
      helper = made === "denied" ? null : made;
      for (const tell of users) tell(helper?.pad ?? null, made === "denied");
      return undefined;
    },
    () => {
      if (starting !== own) return;
      starting = null;
      for (const tell of users) tell(null);
    },
  );
}

/**
 * Looks for a touchpad and keeps it at hand until the returned function is called. `onPad` gets
 * `null` without a precision touchpad, and later when it is lost. `denied`: there is one, but the
 * account may not read it.
 */
export function openTrackpad(
  target: FolderTarget | null,
  onPad: (pad: DesktopTrackpad | null, denied?: boolean) => void,
): () => void {
  let live = true;
  const tell = (pad: DesktopTrackpad | null, denied?: boolean) => {
    if (live) onPad(pad, denied);
  };
  if (hasBridge()) {
    window.desktopBridge!.getTrackpad!().then(tell, () => tell(null));
    return () => {
      live = false;
    };
  }
  if (!mayHaveTrackpad(target)) {
    onPad(null);
    return () => {};
  }
  users.add(tell);
  if (helper !== null) tell(helper.pad);
  else startOnce(target);
  return () => {
    live = false;
    users.delete(tell);
    if (users.size > 0) return;
    helper?.close();
    helper = null;
    starting = null;
  };
}

/** Windows' page with the touchpad's gestures. */
export function openTrackpadSettings(): void {
  if (hasBridge()) void window.desktopBridge?.openTrackpadSettings?.();
  else helper?.openSettings();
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
  const release = quiet ? holdPage() : undefined;
  if (!hasBridge()) {
    const stopped = new AbortController();
    const reading = helper?.watch(
      onTouches,
      stopped.signal,
      pointer,
      quiet ? { gestures: readGesturesOff() } : null,
    );
    (reading ?? Promise.reject(new Error("No touchpad"))).catch(() => {
      if (!stopped.signal.aborted) onProblem();
    });
    return () => {
      stopped.abort();
      release?.();
    };
  }
  const bridge = window.desktopBridge;
  let live = true;
  const stop = bridge?.onTrackpadTouches?.(onTouches);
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
