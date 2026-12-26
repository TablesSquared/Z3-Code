/** What a mod gets. The guide is in README.md. */
interface Z3Look {
  readonly light: boolean;
  readonly reducedMotion: boolean;
  readonly style: "ascii" | "blocks";
  /** New replies are held back until `z3.earn` shows them. */
  readonly holding: boolean;
}

interface Z3Sound {
  readonly context: AudioContext;
  readonly out: GainNode;
}

/** Something an agent in any chat did. Never which chat or what was said. */
interface Z3Event {
  readonly type: "started" | "finished" | "failed" | "waiting";
}

/** Chats where an agent works now, and chats that wait for the user. */
interface Z3Agents {
  readonly working: number;
  readonly waiting: number;
}

interface Z3On {
  (type: "look" | "pause" | "settings" | "agents" | "tap", listener: () => void): void;
  (type: "event", listener: (event: Z3Event) => void): void;
}

declare const z3: {
  readonly root: HTMLElement;
  readonly look: Z3Look;
  readonly saved: unknown;
  readonly chat: readonly { readonly role: "user" | "assistant"; readonly text: string }[];
  /** The choices of `settings` in plugin.json, by key. */
  readonly settings: Readonly<Record<string, string | number | boolean>>;
  /** Needs the permission `events`; both 0 without it. */
  readonly agents: Z3Agents;
  readonly on: Z3On;
  readonly save: (value: unknown) => void;
  readonly playing: (on: boolean) => void;
  readonly earn: (points: number) => void;
  /** Pixels a second towards the first message; for a mod with `over`. */
  readonly scroll: (speed: number) => void;
  /** Pixels of the chat still above. */
  readonly above: number;
  readonly close: () => void;
  readonly sound: () => Z3Sound;
};
