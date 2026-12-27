/**
 * What the phone, the small server and the game say to each other: JSON text over two WebSockets.
 * The server only passes it on, so the phone's page (`files/phone.html`) and this page must agree.
 */
import type { DesktopTrackpadTouch } from "@t3tools/contracts/ipc";

import type { DrumFit } from "../drum/drum";
import type { SongGame } from "../store";

export type FromPhone =
  /** The size of the touch area in millimetres; again whenever it changes, such as on turning. */
  | { readonly t: "hello"; readonly w: number; readonly h: number }
  /** Every finger that is down, each time that changes; `at` is the phone's `performance.now()`. */
  | { readonly t: "pad"; readonly at: number; readonly f: readonly DesktopTrackpadTouch[] }
  | { readonly t: "button"; readonly name: "pause" };

/** From the server to the game. */
export type FromServer = { readonly t: "phone"; readonly on: boolean };

/** From the game. The server keeps the newest `state` for a phone that joins later. */
export type ToPhone =
  | {
      readonly t: "state";
      readonly game: SongGame;
      /** Fingers count now; otherwise the phone shows that a song has to be picked. */
      readonly playing: boolean;
      readonly paused: boolean;
      readonly title: string;
      readonly light: boolean;
      /** Where to draw the drum. */
      readonly drum: DrumFit;
    }
  | { readonly t: "hit"; readonly result: "good" | "ok" | "bad" };

/** What `files/phone.mjs` answers with once the server runs. */
export interface PhoneServer {
  readonly port: number;
  /** For the game's own socket: `ws://127.0.0.1:<port>/desk?token=<token>`. */
  readonly token: string;
  /** What the QR code opens: `http://<address on the Wi-Fi>:<port>/#<key>`. */
  readonly url: string;
}
