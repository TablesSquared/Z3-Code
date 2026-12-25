import { create } from "zustand";

// [cheesecake] the only part of /sidekick in the main bundle, with hideHelper.ts
const STORAGE_KEY = "t3code:surprise-me3:v1";

interface Saved {
  readonly characterId: string;
  readonly voice: boolean;
  /** Spoken in Japanese by VOICEVOX, with the text in the user's language. */
  readonly japanese: boolean;
  readonly rvc: boolean;
}

const DEFAULTS: Saved = {
  characterId: "asuka",
  voice: true,
  japanese: false,
  rvc: false,
};

function readSaved(): Saved {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Saved>;
    const { characterId, voice, japanese, rvc } = saved;
    return {
      characterId: typeof characterId === "string" ? characterId : DEFAULTS.characterId,
      voice: voice !== false,
      japanese: japanese === true,
      rvc: rvc === true,
    };
  } catch {
    return DEFAULTS;
  }
}

export const useSidekickStore = create<Saved & { readonly open: boolean }>(() => ({
  ...readSaved(),
  open: false,
}));

export function saveSidekick(change: Partial<Saved>): void {
  useSidekickStore.setState(change);
  const { characterId, voice, japanese, rvc } = useSidekickStore.getState();
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ characterId, voice, japanese, rvc } satisfies Saved),
    );
  } catch {
    // The choice still holds until the window closes.
  }
}

export const toggleSidekick = (): void =>
  useSidekickStore.setState(({ open }) => ({ open: !open }));
export const closeSidekick = (): void => useSidekickStore.setState({ open: false });
