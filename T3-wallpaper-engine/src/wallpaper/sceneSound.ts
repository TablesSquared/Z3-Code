import type { SoundRequest } from "./engine/runtime";
import { readSceneSound } from "./folderWallpapers";
import { openMixer, type Mixer } from "../../../sound/mixer";

const REPORT_MS = 50;
const MOST_VOICES = 24;

interface Voice {
  readonly name: string;
  readonly source: AudioBufferSourceNode;
  readonly startedAt: number;
  readonly loop: boolean;
}

export interface SceneSound {
  readonly ask: (request: SoundRequest) => void;
  readonly pause: (paused: boolean) => void;
  readonly close: () => void;
}

/**
 * Plays the sound files beside a folder's `scene.js`. The scene runs closed off and only asks by
 * file name; loudness and positions go back to it, so it can move with the music.
 */
export function openSceneSound(
  sceneId: string,
  report: (level: number, positions: Readonly<Record<string, number>>) => void,
): SceneSound {
  const buffers = new Map<string, Promise<AudioBuffer | null>>();
  const voices = new Set<Voice>();
  const wanted = new Map<string, number>();
  let mixer: Mixer | null = null;
  let analyser: AnalyserNode | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  let paused = false;

  const open = (): Mixer => {
    if (mixer !== null) return mixer;
    mixer = openMixer();
    analyser = mixer.context.createAnalyser();
    analyser.fftSize = 512;
    mixer.music.connect(analyser);
    return mixer;
  };
  const tellScene = () => {
    if (mixer === null || analyser === null) return;
    if (voices.size === 0) {
      clearInterval(timer);
      timer = undefined;
      report(0, {});
      return;
    }
    const wave = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(wave);
    const loudness = Math.sqrt(wave.reduce((sum, each) => sum + each * each, 0) / wave.length);
    const now = mixer.context.currentTime - (mixer.context.outputLatency || 0);
    const positions = Object.fromEntries(
      [...voices].map(({ name, source, startedAt, loop }) => {
        const at = Math.max(0, now - startedAt);
        return [name, loop ? at % (source.buffer?.duration || 1) : at];
      }),
    );
    report(Math.min(1, loudness * 3), positions);
  };
  const stop = (name: string) => {
    wanted.set(name, (wanted.get(name) ?? 0) + 1);
    for (const voice of voices) if (voice.name === name) voice.source.stop();
  };
  const play = async (name: string, loop: boolean, volume: number) => {
    const { context, music } = open();
    void (paused ? context.suspend() : context.resume());
    const turn = wanted.get(name) ?? 0;
    const loading =
      buffers.get(name) ??
      readSceneSound(sceneId, name)
        .then((bytes) => (bytes === null ? null : context.decodeAudioData(bytes)))
        .catch(() => null);
    buffers.set(name, loading);
    const buffer = await loading;
    // Stopped, or the wallpaper changed, while the file was loading.
    if (closed || buffer === null || turn !== (wanted.get(name) ?? 0)) return;
    if (voices.size >= MOST_VOICES) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    gain.gain.value = volume;
    source.buffer = buffer;
    source.loop = loop;
    source.connect(gain).connect(music);
    const voice = { name, source, startedAt: context.currentTime, loop };
    voices.add(voice);
    source.addEventListener("ended", () => {
      voices.delete(voice);
      gain.disconnect();
    });
    source.start();
    timer ??= setInterval(tellScene, REPORT_MS);
  };
  return {
    ask: (request) => {
      if (closed || typeof request.name !== "string") return;
      if (request.stop) return stop(request.name);
      const { volume } = request;
      const level = typeof volume === "number" && volume >= 0 && volume <= 1 ? volume : 1;
      void play(request.name, request.loop === true, level);
    },
    pause: (rest) => {
      paused = rest;
      if (mixer === null || closed) return;
      void (paused ? mixer.context.suspend() : mixer.context.resume());
    },
    close: () => {
      closed = true;
      clearInterval(timer);
      mixer?.close();
      voices.clear();
      buffers.clear();
    },
  };
}
