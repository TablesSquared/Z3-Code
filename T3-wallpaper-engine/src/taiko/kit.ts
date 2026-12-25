/** The game's hit sounds: drums made here once, or the user's own files in their place. */
import { listFiles, openFolder, readBytes, type FolderTarget } from "../wallpaper/folderWallpapers";

export const SOUNDS_FOLDER = "drum-game/sounds";
const MAX_BYTES = 5_000_000;

export const SOUND_NAMES = [
  "don",
  "ka",
  "big-don",
  "big-ka",
  "pop",
  "combo",
  "clear",
  "full",
  "win",
  "fail",
  "move",
  "choose",
  "back",
] as const;
export type SoundName = (typeof SOUND_NAMES)[number];
export type DrumName = "don" | "ka" | "big-don" | "big-ka";

const GUIDE = `# Drum game sounds

Put a sound file here to replace the game's own, named after the moment it plays:
\`don.wav\`, \`ka.wav\` and so on. WAV, OGG and MP3 work, up to 5 MB each. WAV is best for
the drums, as MP3 adds a short silence at the start. The game reads this folder when it
opens and again when you come back to T3 Code.

| File | Played |
|---|---|
| \`don\`, \`ka\` | the red and the blue key |
| \`big-don\`, \`big-ka\` | the same on a big note |
| \`pop\` | a balloon bursts |
| \`combo\` | 10, 50, 100 hits in a row and every 100 after |
| \`clear\` | the gauge reaches the clear mark |
| \`full\` | the gauge is full |
| \`win\`, \`fail\` | the result |
| \`move\`, \`choose\`, \`back\` | the menus |
`;

export const openSounds = (target: FolderTarget): Promise<void> =>
  openFolder(target, SOUNDS_FOLDER, { "README.md": GUIDE });

/** The file for each sound, the first of its name winning. */
export function soundFiles(files: readonly string[]): ReadonlyMap<SoundName, string> {
  const found = new Map<SoundName, string>();
  for (const file of files) {
    const stem = /^(.+)\.(?:wav|ogg|mp3)$/i.exec(file)?.[1]?.toLowerCase();
    const name = SOUND_NAMES.find((each) => each === stem);
    if (name !== undefined && !found.has(name)) found.set(name, file);
  }
  return found;
}

export async function readSounds(target: FolderTarget): Promise<ReadonlyMap<SoundName, Blob>> {
  const files = soundFiles((await listFiles(target, SOUNDS_FOLDER)) ?? []);
  const read = await Promise.all(
    Array.from(files, async ([name, file]) => {
      const blob = await readBytes(target, `${SOUNDS_FOLDER}/${file}`);
      return blob !== null && blob.size <= MAX_BYTES ? ([[name, blob]] as const) : [];
    }),
  );
  return new Map(read.flat());
}

/** One ringing part of a struck body: pitch in Hz, loudness, seconds to fall to a third. */
type Mode = readonly [pitch: number, level: number, decay: number];
interface Strike {
  readonly length: number;
  readonly modes: readonly Mode[];
  /** How much higher the pitch starts, as a tight skin does when hit hard. */
  readonly bend: number;
  /** The stick itself: loudness, decay, and how dull it is from 0 to 1. */
  readonly stick: readonly [level: number, decay: number, dull: number];
}

// [cheesecake] skin modes follow a round membrane's ratios (1, 1.59, 2.14, 2.65), rim modes a wooden bar's
const STRIKES: Record<DrumName, Strike> = {
  don: {
    length: 0.42,
    modes: [
      [98, 1, 0.095],
      [156, 0.55, 0.06],
      [210, 0.34, 0.042],
      [260, 0.2, 0.03],
      [420, 0.12, 0.016],
    ],
    bend: 0.45,
    stick: [0.55, 0.006, 0.72],
  },
  ka: {
    length: 0.16,
    modes: [
      [905, 0.8, 0.017],
      [1480, 1, 0.014],
      [2350, 0.6, 0.009],
      [3720, 0.35, 0.006],
    ],
    bend: 0,
    stick: [0.7, 0.003, 0.15],
  },
  "big-don": {
    length: 0.7,
    modes: [
      [82, 1, 0.17],
      [130, 0.6, 0.1],
      [176, 0.4, 0.07],
      [217, 0.25, 0.05],
      [352, 0.16, 0.024],
    ],
    bend: 0.55,
    stick: [0.75, 0.009, 0.66],
  },
  "big-ka": {
    length: 0.24,
    modes: [
      [720, 0.85, 0.028],
      [1180, 1, 0.022],
      [1890, 0.7, 0.014],
      [2960, 0.4, 0.009],
    ],
    bend: 0,
    stick: [0.9, 0.005, 0.1],
  },
};

/** The samples of one strike, loudest at 1. */
export function strike(name: DrumName, rate: number): Float32Array<ArrayBuffer> {
  const { length, modes, bend, stick } = STRIKES[name];
  const samples = new Float32Array(Math.ceil(length * rate));
  const phases = modes.map(() => 0);
  let dulled = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const t = i / rate;
    const pitch = 1 + bend * Math.exp(-t / 0.018);
    let value = 0;
    for (const [m, [hz, level, decay]] of modes.entries()) {
      phases[m]! += (2 * Math.PI * hz * pitch) / rate;
      value += Math.sin(phases[m]!) * level * Math.exp(-t / decay);
    }
    dulled += (Math.random() * 2 - 1 - dulled) * (1 - stick[2]);
    value += dulled * stick[0] * 2 * Math.exp(-t / stick[1]);
    // no click at either end
    value *= Math.min(1, t / 0.0006, (length - t) / 0.02);
    samples[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  for (let i = 0; i < samples.length; i += 1) samples[i]! /= peak;
  return samples;
}
