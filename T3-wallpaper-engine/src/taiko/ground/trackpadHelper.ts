/**
 * The touchpad outside the Rust app: a small program next to T3 Code (Windows or Linux) reads the
 * fingers and sends them to this page. It ends by itself once the page lets go of it.
 */
import type { DesktopTrackpad, DesktopTrackpadTouch } from "@t3tools/contracts/ipc";

import { runHidden } from "../../../hiddenTerminal";
import {
  onWindows,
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
  "trackpad-linux.py": () => import("./files/trackpad-linux.py?raw"),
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

/** `null` without a precision touchpad, `"denied"` where Linux does not let it be read. */
export async function startHelper(
  target: FolderTarget,
  onLost: () => void,
): Promise<TrackpadHelper | "denied" | null> {
  await openScratch(target);
  const other = onWindows(target) ? "trackpad-linux.py" : "trackpad.cs";
  for (const [name, load] of Object.entries(FILES)) {
    if (name === other) continue;
    const text = (await load()).default;
    const path = `trackpad/${name}`;
    if ((await readText(target, path)) !== text) await writeText(target, path, text);
  }
  const script = onWindows(target) ? "trackpad\\trackpad.mjs" : "trackpad/trackpad.mjs";
  const { trackpad } = (await runHidden(target, script)) as {
    readonly trackpad?:
      | (DesktopTrackpad & { port: number; token: string; denied?: undefined })
      | { readonly denied: true }
      | null;
  };
  if (!trackpad) return null;
  if (trackpad.denied) return "denied";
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
