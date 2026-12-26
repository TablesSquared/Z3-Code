/**
 * Gives a line its voice: Kokoro on the user's own machine when it is downloaded, else a system
 * voice at the character's pitch. In Japanese it is VOICEVOX, when that is open. `onLevel` hears how far the mouth is open, 0 to 1.
 */
import { createEnvironmentReadAloud } from "@t3tools/client-runtime/read-aloud";
import {
  downloadSpeechSynthesisModel,
  getSpeechSynthesisModels,
} from "@t3tools/client-runtime/voice-input";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  DEFAULT_READ_ALOUD_SETTINGS,
  type SpeechSynthesisModelInstall,
} from "@t3tools/contracts/readAloud";

import { openMixer, useSound, type Mixer } from "../../../sound/mixer";
import { runEnvironmentSpeech } from "../../../speech/runEnvironmentSpeech";
import { readPreparedConnection } from "../../../state/session";
import { readBytes, writeText, type FolderTarget } from "../wallpaper/folderWallpapers";
import { CHARACTERS_FOLDER, type Character } from "./characters";
import { RvcWorker } from "./rvc";
import type { Line, Mood } from "./script";
import { curlOf, runUntil } from "./shell";

const MODEL = "kokoro-82m";
const LEVEL_MS = 60;
/** Speech is loud enough to open the mouth fully at this level. */
const FULL_LEVEL = 0.16;

/** How a mood changes the pace and the height of the voice. */
const DELIVERY: Record<Mood, { readonly pace: number; readonly height: number }> = {
  happy: { pace: 1.06, height: 1.06 },
  calm: { pace: 1, height: 1 },
  surprised: { pace: 1.1, height: 1.1 },
  worried: { pace: 0.93, height: 1.02 },
  angry: { pace: 1.14, height: 1.05 },
  smug: { pace: 0.94, height: 0.97 },
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const kokoro = createEnvironmentReadAloud({
  connection: readPreparedConnection,
  run: (effect, signal) => runEnvironmentSpeech(effect, signal && { signal }),
});

/** `null` when this machine cannot run the voices. */
export async function voiceInstall(
  environmentId: EnvironmentId,
): Promise<SpeechSynthesisModelInstall | null> {
  const prepared = readPreparedConnection(environmentId);
  if (!prepared) return null;
  const catalog = await runEnvironmentSpeech(getSpeechSynthesisModels(prepared, "local"));
  return catalog.models.find(({ id }) => id === MODEL)?.install ?? null;
}

export async function downloadVoices(environmentId: EnvironmentId): Promise<void> {
  const prepared = readPreparedConnection(environmentId);
  if (!prepared) throw new Error("T3 Code is not connected.");
  await runEnvironmentSpeech(downloadSpeechSynthesisModel(prepared, MODEL));
}

async function play(
  mixer: Mixer,
  url: string,
  { rate, preservesPitch }: { readonly rate: number; readonly preservesPitch: boolean },
  signal: AbortSignal,
  onLevel: (level: number) => void,
): Promise<void> {
  const audio = new Audio();
  audio.crossOrigin = "anonymous";
  audio.src = url;
  audio.preservesPitch = preservesPitch;
  audio.playbackRate = rate;
  const analyser = mixer.context.createAnalyser();
  analyser.fftSize = 512;
  const source = mixer.context.createMediaElementSource(audio);
  source.connect(analyser).connect(mixer.music);
  const samples = new Float32Array(analyser.fftSize);
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let energy = 0;
    for (const sample of samples) energy += sample * sample;
    onLevel(Math.min(1, Math.sqrt(energy / samples.length) / FULL_LEVEL));
  }, LEVEL_MS);
  try {
    await mixer.context.resume();
    await new Promise<void>((resolve, reject) => {
      signal.addEventListener("abort", () => resolve(), { once: true });
      audio.addEventListener("ended", () => resolve());
      audio.addEventListener("error", () => reject(new Error("The voice could not be played.")));
      if (signal.aborted) resolve();
      else audio.play().catch(reject);
    });
  } finally {
    clearInterval(timer);
    onLevel(0);
    audio.pause();
    audio.removeAttribute("src");
    source.disconnect();
    analyser.disconnect();
  }
}

async function speakKokoro(
  environmentId: EnvironmentId,
  { voice, speed, pitch }: Character,
  { text, mood }: Line,
  signal: AbortSignal,
): Promise<{ readonly url: string; readonly rate: number }> {
  const { pace, height } = DELIVERY[mood];
  // [cheesecake] played faster to sound higher, so it is spoken slower by as much
  const raise = (1 + (pitch - 1) * 0.25) * height;
  const tempo = clamp((speed * pace) / raise, 0.7, 1.5);
  const speech = await kokoro.start(
    text,
    {
      ...DEFAULT_READ_ALOUD_SETTINGS,
      provider: "local",
      environmentId,
      model: MODEL,
      voice,
      speed: tempo,
    },
    signal,
    undefined,
  );
  const rate = speech.rate(tempo) * raise;
  return { url: speech.url, rate };
}

const WORDS = `${CHARACTERS_FOLDER}/say.txt`;
const QUERY = `${CHARACTERS_FOLDER}/say.json`;
const SOUND = `${CHARACTERS_FOLDER}/say.wav`;
const VOICEVOX = "http://127.0.0.1:50021";
const VOICEVOX_S = 45;

/** `null` until the whole sound is there: a WAV file says at its start how long it is. */
async function wholeWav(target: FolderTarget): Promise<Blob | null> {
  const file = await readBytes(target, SOUND);
  if (file === null || file.size < 44) return null;
  const size = new DataView(await file.slice(4, 8).arrayBuffer()).getUint32(0, true);
  return file.size >= size + 8 ? file : null;
}

async function speakJapanese(
  mixer: Mixer,
  target: FolderTarget,
  { voicevox, speed }: Character,
  words: string,
  mood: Mood,
  signal: AbortSignal,
  onLevel: (level: number) => void,
): Promise<void> {
  await writeText(target, WORDS, words);
  await writeText(target, SOUND, "");
  const curl = `${curlOf(target)} -s -f --max-time ${VOICEVOX_S} -X POST`;
  const sound = await runUntil(
    target,
    [
      `${curl} -G --data-urlencode "text@${WORDS}" -o ${QUERY} "${VOICEVOX}/audio_query?speaker=${voicevox.style}"`,
      `${curl} -H "Content-Type: application/json" --data-binary "@${QUERY}" -o ${SOUND} "${VOICEVOX}/synthesis?speaker=${voicevox.style}"`,
    ],
    () => wholeWav(target),
    VOICEVOX_S,
    signal,
  );
  if (sound === null) throw new Error("VOICEVOX did not answer. Open VOICEVOX and try again.");
  const url = URL.createObjectURL(sound);
  try {
    const rate = clamp(speed * DELIVERY[mood].pace, 0.7, 1.5);
    await play(mixer, url, { rate, preservesPitch: true }, signal, onLevel);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const FEMALE = /zira|aria|jenny|hazel|susan|sonia|libby|michelle|samantha|female/i;

async function speakSystem(
  { pitch, speed }: Character,
  { text, mood }: Line,
  signal: AbortSignal,
  onLevel: (level: number) => void,
): Promise<void> {
  if (!("speechSynthesis" in window)) return;
  const { volume, muted } = useSound.getState();
  const line = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  line.voice = voices.find(({ name }) => FEMALE.test(name)) ?? null;
  const { pace, height } = DELIVERY[mood];
  line.pitch = clamp(pitch * height, 0, 2);
  line.rate = speed * pace;
  line.volume = muted ? 0 : volume;
  // [cheesecake] system voices do not say how loud they are, so the mouth just moves
  const timer = setInterval(() => {
    if (speechSynthesis.speaking) onLevel(Math.random());
  }, LEVEL_MS * 2);
  try {
    await new Promise<void>((resolve) => {
      signal.addEventListener("abort", () => resolve(), { once: true });
      line.addEventListener("end", () => resolve());
      line.addEventListener("error", () => resolve());
      if (signal.aborted) resolve();
      else speechSynthesis.speak(line);
    });
  } finally {
    clearInterval(timer);
    onLevel(0);
    if (signal.aborted) speechSynthesis.cancel();
  }
}

export class Voice {
  private readonly mixer = openMixer();

  private readonly rvc = new RvcWorker();

  async speak(
    environmentId: EnvironmentId,
    character: Character,
    line: Line,
    target: FolderTarget | null,
    japanese: boolean,
    ai: boolean,
    rvc: boolean,
    signal: AbortSignal,
    onLevel: (level: number) => void,
  ): Promise<void> {
    if (japanese && target !== null && line.japanese !== null) {
      await this.rvc.close();
      const { mood } = line;
      await speakJapanese(this.mixer, target, character, line.japanese, mood, signal, onLevel);
      return;
    }
    if (!ai) {
      if (rvc) throw new Error("Get AI voices first to use RVC with the local Kokoro voice.");
      await this.rvc.close();
      await speakSystem(character, line, signal, onLevel);
      return;
    }
    if (!rvc) await this.rvc.close();
    const speech = await speakKokoro(environmentId, character, line, signal);
    if (!rvc) {
      await play(
        this.mixer,
        speech.url,
        { rate: speech.rate, preservesPitch: false },
        signal,
        onLevel,
      );
      return;
    }
    if (target === null) throw new Error("T3 Code is not connected.");
    const converted = await this.rvc.convert(target, speech.url, signal);
    const url = URL.createObjectURL(converted);
    try {
      await play(this.mixer, url, { rate: speech.rate, preservesPitch: false }, signal, onLevel);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  close(): void {
    this.mixer.close();
    void this.rvc.close();
  }
}
