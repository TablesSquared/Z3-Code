/** Every sound is made here: a few oscillators, some noise and a looped tune. */
import type { GameEvent } from "./logic.ts";

const BEAT = 60 / 140 / 2;
const BASS = [45, 45, 57, 45, 41, 41, 53, 41, 48, 48, 60, 48, 43, 43, 55, 50];
// [cheesecake] 0 rests
const LEAD = [
  69, 0, 72, 76, 74, 0, 72, 0, 69, 72, 0, 77, 76, 0, 72, 0, 67, 0, 72, 76, 79, 0, 76, 72, 74, 0, 71,
  0, 67, 69, 71, 74,
];
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);
/** One take on the tune for each boss: key, voice and pace. */
const TAKES: readonly { shift: number; voice: OscillatorType; pace: number }[] = [
  { shift: 2, voice: "square", pace: 1 },
  { shift: 5, voice: "triangle", pace: 0.94 },
  { shift: -2, voice: "sawtooth", pace: 0.9 },
  { shift: 0, voice: "square", pace: 0.96 },
];

export function createSound() {
  const { context, out } = z3.sound();
  const noise = context.createBuffer(1, context.sampleRate / 2, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  let music: GainNode | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let next = 0;
  let beat = 0;
  let take = TAKES[0]!;
  const last: Partial<Record<GameEvent, number>> = {};

  function envelope(to: AudioNode, at: number, level: number, length: number): GainNode {
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    gain.connect(to);
    return gain;
  }
  function tone(
    type: OscillatorType,
    from: number,
    to: number,
    level: number,
    length: number,
    at = context.currentTime,
    target: AudioNode = out,
  ): void {
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    osc.connect(envelope(target, at, level, length));
    osc.start(at);
    osc.stop(at + length);
  }
  function burst(level: number, length: number): void {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.connect(envelope(out, context.currentTime, level, length));
    source.start();
    source.stop(context.currentTime + length);
  }

  const PLAY: Partial<Record<GameEvent, () => void>> = {
    shot: () => tone("square", 900, 500, 0.015, 0.03),
    graze: () => tone("triangle", 2400, 3000, 0.07, 0.04),
    item: () => tone("triangle", 900, 1500, 0.06, 0.06),
    hit: () => {
      burst(0.35, 0.35);
      tone("sawtooth", 300, 50, 0.25, 0.4);
    },
    bomb: () => {
      burst(0.2, 0.5);
      tone("sine", 100, 900, 0.3, 0.5);
    },
    card: () => {
      tone("square", 220, 880, 0.08, 0.35);
      tone("square", 330, 1320, 0.05, 0.35);
    },
    clear: () => {
      [72, 76, 79, 84].forEach((note, i) =>
        tone("triangle", hz(note), hz(note), 0.14, 0.2, context.currentTime + i * 0.08),
      );
    },
    break: () => burst(0.08, 0.12),
    tick: () => tone("square", 1800, 1700, 0.08, 0.025),
  };

  function schedule(): void {
    while (next < context.currentTime + 0.3) {
      const length = BEAT * take.pace;
      const bass = hz(BASS[Math.floor(beat / 2) % BASS.length]! + take.shift);
      const lead = LEAD[beat % LEAD.length]!;
      tone("triangle", bass, bass, 0.13, length * 0.9, next, music!);
      if (lead) {
        const note = hz(lead + take.shift);
        const level = take.voice === "triangle" ? 0.08 : 0.025;
        tone(take.voice, note, note, level, length * 1.4, next, music!);
      }
      next += length;
      beat += 1;
    }
  }

  return {
    boss(index: number): void {
      take = TAKES[index]!;
    },
    play(event: GameEvent): void {
      const now = context.currentTime;
      if (now - (last[event] ?? -1) < (event === "shot" ? 0.1 : 0.04)) return;
      last[event] = now;
      PLAY[event]?.();
    },
    start(): void {
      void context.resume();
      if (music) return;
      music = context.createGain();
      music.gain.value = 0.55;
      music.connect(out);
      next = context.currentTime + 0.05;
      schedule();
      timer = setInterval(schedule, 100);
    },
    stop(): void {
      clearInterval(timer);
      music?.disconnect();
      music = null;
    },
  };
}
