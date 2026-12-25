/** What a popup mod gets. The guide is in README.md. */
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

declare const z3: {
  readonly root: HTMLElement;
  readonly look: Z3Look;
  readonly saved: unknown;
  readonly chat: readonly { readonly role: "user" | "assistant"; readonly text: string }[];
  readonly on: (type: "look" | "pause", listener: () => void) => void;
  readonly save: (value: unknown) => void;
  readonly playing: (on: boolean) => void;
  readonly earn: (points: number) => void;
  readonly close: () => void;
  readonly sound: () => Z3Sound;
};
