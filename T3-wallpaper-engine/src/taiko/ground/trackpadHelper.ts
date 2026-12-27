/**
 * The touchpad outside the Rust app: a small Windows program next to T3 Code reads the fingers and
 * sends them to this page. It ends by itself once the page lets go of it.
 */
import type { DesktopTrackpad, DesktopTrackpadTouch } from "@t3tools/contracts/ipc";

import { runHidden } from "../../../hiddenTerminal";
import {
  openScratch,
  readText,
  writeText,
  type FolderTarget,
} from "../../wallpaper/folderWallpapers";

export interface TrackpadHelper {
  readonly pad: DesktopTrackpad;
  /** Sends the fingers until `signal` aborts; throws when the program is gone. */
  readonly watch: (
    onTouches: (touches: readonly DesktopTrackpadTouch[]) => void,
    signal: AbortSignal,
    pointer?: { readonly x: number; readonly y: number },
    /** Holds back the pointer, clicks and wheel, and with `gestures` Windows' own as well. */
    hold?: { readonly gestures: boolean } | null,
  ) => Promise<void>;
  readonly openSettings: () => void;
  readonly close: () => void;
}

const FILES = {
  "trackpad.mjs": () => import("./files/trackpad.mjs?raw"),
  "trackpad.cs": () => import("./files/trackpad.cs?raw"),
};

async function readLines(response: Response, onLine: (line: string) => void): Promise<void> {
  if (!response.ok || response.body === null) throw new Error(`Error ${response.status}`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error("The touchpad reader stopped.");
    const lines = (rest + value).split("\n");
    rest = lines.pop()!;
    // the empty lines only show that it is still there
    for (const line of lines) if (line !== "") onLine(line);
  }
}

/** `null` without a precision touchpad. */
export async function startHelper(
  target: FolderTarget,
  onLost: () => void,
): Promise<TrackpadHelper | null> {
  await openScratch(target);
  for (const [name, load] of Object.entries(FILES)) {
    const text = (await load()).default;
    const path = `trackpad/${name}`;
    if ((await readText(target, path)) !== text) await writeText(target, path, text);
  }
  const { trackpad } = (await runHidden(target, "trackpad\\trackpad.mjs")) as {
    readonly trackpad?: (DesktopTrackpad & { port: number; token: string }) | null;
  };
  if (!trackpad) return null;
  const { port, token, contacts, width, height } = trackpad;
  const ask = (route: string, signal: AbortSignal, more: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${port}/${route}?${new URLSearchParams({ token, ...more })}`, {
      signal,
    });
  // it stays only as long as this answer is open
  const stay = new AbortController();
  const open = await ask("stay", stay.signal);
  void readLines(open, () => {}).catch(() => {
    if (!stay.signal.aborted) onLost();
  });
  return {
    pad: { contacts, width, height, quiet: false },
    watch: async (onTouches, signal, pointer, hold) => {
      const dpr = window.devicePixelRatio;
      const more = {
        ...(pointer && {
          x: String(Math.round(pointer.x * dpr)),
          y: String(Math.round(pointer.y * dpr)),
        }),
        ...(hold && { quiet: "1", gestures: hold.gestures ? "off" : "on" }),
      };
      await readLines(await ask("touches", signal, more), (line) => {
        if (!signal.aborted) onTouches(JSON.parse(line) as DesktopTrackpadTouch[]);
      });
    },
    openSettings: () => void ask("settings", stay.signal).catch(() => {}),
    close: () => stay.abort(),
  };
}
