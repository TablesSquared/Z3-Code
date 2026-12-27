import type { DesktopTrackpad, DesktopTrackpadTouch } from "@t3tools/contracts/ipc";

import { runHidden } from "../../../hiddenTerminal";
import {
  openScratch,
  readText,
  writeText,
  type FolderTarget,
} from "../../wallpaper/folderWallpapers";
import type { FromPhone, FromServer, PhoneServer, ToPhone } from "./protocol";

export class Clock {
  #offset = Number.POSITIVE_INFINITY;
  #samples: { readonly at: number; readonly offset: number }[] = [];
  #last = Number.NEGATIVE_INFINITY;

  at(sent: number, arrived: number): number {
    this.#samples = this.#samples.filter((sample) => arrived - sample.at <= 10_000);
    const offset = arrived - sent;
    this.#samples.push({ at: arrived, offset });
    this.#offset = Math.min(...this.#samples.map((sample) => sample.offset));
    this.#last = Math.max(this.#last, Math.min(arrived, sent + this.#offset));
    return this.#last;
  }
}

const FILES = {
  "phone.mjs": () => import("./files/phone.mjs?raw"),
  "phone.html": () => import("./files/phone.html?raw"),
};

export interface PhoneCallbacks {
  readonly touches: (touches: readonly DesktopTrackpadTouch[], at: number) => void;
  readonly size: (pad: DesktopTrackpad | null) => void;
  readonly pause: () => void;
  readonly lost: () => void;
}

export async function startPhone(
  target: FolderTarget,
  on: PhoneCallbacks,
): Promise<{
  readonly url: string;
  readonly send: (message: ToPhone) => void;
  readonly close: () => void;
}> {
  let closed = false;
  let socket: WebSocket | null = null;
  await openScratch(target);
  for (const [name, load] of Object.entries(FILES)) {
    const text = (await load()).default;
    const destination = `phone/${name}`;
    if ((await readText(target, destination)) !== text) await writeText(target, destination, text);
  }
  if (closed) throw new Error("Phone controller was closed while starting.");
  const result = (await runHidden(
    target,
    target.root.includes("\\") ? "phone\\phone.mjs" : "phone/phone.mjs",
  )) as {
    readonly phone?: PhoneServer;
  };
  if (closed) throw new Error("Phone controller was closed while starting.");
  if (!result.phone) throw new Error("Phone server did not start.");
  const { port, token, url } = result.phone;
  const lostOnce = () => {
    if (closed) return;
    closed = true;
    on.size(null);
    on.lost();
  };
  const connecting = { socket: null as WebSocket | null };
  try {
    await new Promise<void>((resolve, reject) => {
      const current = new WebSocket(
        `ws://127.0.0.1:${port}/desk?token=${encodeURIComponent(token)}`,
      );
      socket = current;
      connecting.socket = current;
      let established = false;
      current.addEventListener(
        "open",
        () => {
          established = true;
          resolve();
        },
        { once: true },
      );
      current.addEventListener(
        "error",
        () => {
          if (!established) reject(new Error("Could not connect to phone server."));
        },
        { once: true },
      );
      current.addEventListener(
        "close",
        () => {
          if (established && !closed) lostOnce();
        },
        { once: true },
      );
      let clocks = new Clock();
      let wasPhone = false;
      current.addEventListener("message", (event) => {
        if (typeof event.data !== "string") return;
        let message: FromPhone | FromServer;
        try {
          message = JSON.parse(event.data) as FromPhone | FromServer;
        } catch {
          return;
        }
        if (message.t === "phone") {
          if (message.on && !wasPhone) {
            clocks = new Clock();
            on.size(null);
          }
          if (!message.on && wasPhone) on.size(null);
          wasPhone = message.on;
        } else if (
          message.t === "hello" &&
          Number.isFinite(message.w) &&
          Number.isFinite(message.h)
        ) {
          on.size({ contacts: 10, width: message.w, height: message.h, quiet: false });
        } else if (message.t === "pad" && Number.isFinite(message.at) && Array.isArray(message.f)) {
          on.touches(message.f, clocks.at(message.at, performance.now()));
        } else if (message.t === "button" && message.name === "pause") on.pause();
      });
    });
  } catch (error) {
    closed = true;
    connecting.socket?.close(1000);
    await new Promise<void>((resolve) => {
      const cleanup = new WebSocket(
        `ws://127.0.0.1:${port}/desk?token=${encodeURIComponent(token)}`,
      );
      cleanup.addEventListener("open", () => cleanup.close(1000), { once: true });
      cleanup.addEventListener("close", () => resolve(), { once: true });
      cleanup.addEventListener("error", () => resolve(), { once: true });
    });
    throw error;
  }
  return {
    url,
    send: (message) => {
      if (!closed && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    },
    close: () => {
      closed = true;
      on.size(null);
      socket?.close();
    },
  };
}
