import { create } from "zustand";

const STORAGE_KEY = "t3code:sound:v1";
const SAVE_REST_MS = 300;
/** Long enough to hide a click, short enough to feel direct. */
const GLIDE_S = 0.03;

interface SoundState {
  /** 0 to 1, as the slider shows it. */
  readonly volume: number;
  readonly muted: boolean;
  /** How many features have sound open now. */
  readonly open: number;
}

function readSaved(): Pick<SoundState, "volume" | "muted"> {
  try {
    const saved = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "{}",
    ) as Partial<SoundState>;
    const volume = typeof saved.volume === "number" ? saved.volume : 0.5;
    return { volume: Math.min(1, Math.max(0, volume)), muted: saved.muted === true };
  } catch {
    return { volume: 0.5, muted: false };
  }
}

export const useSound = create<SoundState>(() => ({ ...readSaved(), open: 0 }));

let saving: ReturnType<typeof setTimeout> | undefined;

function save(next: Partial<SoundState>): void {
  useSound.setState(next);
  clearTimeout(saving);
  saving = setTimeout(() => {
    const { volume, muted } = useSound.getState();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ volume, muted }));
    } catch {
      // The volume still holds until the window closes.
    }
  }, SAVE_REST_MS);
}

export const setVolume = (volume: number): void =>
  save({ volume: Math.min(1, Math.max(0, volume)), muted: false });
export const toggleMuted = (): void => save({ muted: !useSound.getState().muted });

export interface Mixer {
  readonly context: AudioContext;
  readonly music: GainNode;
  readonly effects: GainNode;
  /** For what the user plays by hand: past the limiter, which would hold it back 6 ms. */
  readonly instant: GainNode;
  readonly close: () => void;
}

/** Loudness is heard roughly as a square, so half the slider sounds half as loud. */
export const gainOf = ({ volume, muted }: SoundState): number => (muted ? 0 : volume * volume);

/** Rounds off what gets too loud instead of cutting it, without any delay. Covers twice full level. */
function softEdge(): Float32Array<ArrayBuffer> {
  const KNEE = 0.8;
  return Float32Array.from({ length: 2001 }, (_, i) => {
    const x = (i - 1000) / 500;
    const over = Math.abs(x) - KNEE;
    if (over <= 0) return x;
    return Math.sign(x) * (KNEE + (1 - KNEE) * Math.tanh(over / (1 - KNEE)));
  });
}

/** Opens the sound output. Every feature that plays sound shares the user's volume through this. */
export function openMixer(): Mixer {
  const context = new AudioContext({ latencyHint: "interactive" });
  const master = context.createGain();
  // Many sounds at once must not crackle.
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  master.gain.value = gainOf(useSound.getState());
  const half = context.createGain();
  half.gain.value = 0.5;
  const edge = context.createWaveShaper();
  edge.curve = softEdge();
  half.connect(edge).connect(context.destination);
  master.connect(limiter).connect(half);
  const instant = context.createGain();
  const instantMaster = context.createGain();
  instantMaster.gain.value = master.gain.value;
  instant.connect(instantMaster).connect(half);
  const music = context.createGain();
  const effects = context.createGain();
  music.connect(master);
  effects.connect(master);
  const stopListening = useSound.subscribe((state) => {
    for (const { gain } of [master, instantMaster]) {
      gain.setTargetAtTime(gainOf(state), context.currentTime, GLIDE_S);
    }
  });
  useSound.setState(({ open }) => ({ open: open + 1 }));
  let closed = false;
  return {
    context,
    music,
    effects,
    instant,
    close: () => {
      if (closed) return;
      closed = true;
      stopListening();
      useSound.setState(({ open }) => ({ open: open - 1 }));
      void context.close().catch(() => {});
    },
  };
}
