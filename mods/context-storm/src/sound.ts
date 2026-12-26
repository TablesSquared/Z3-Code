/** Every sound is made here, from a few oscillators and some noise. The tunes are in `music.ts`. */
import type { GameEvent } from "./logic.ts";
import { createMusic } from "./music.ts";

/** A volley leaving a boss is only seen and heard, the rules do not know it. */
type Noise = GameEvent | "volley";

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);
export function createSound() {
  const { context, out } = z3.sound();
  const noise = context.createBuffer(1, context.sampleRate / 2, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const music = createMusic(context, out, noise);
  let timer: ReturnType<typeof setInterval> | undefined;
  const last: Partial<Record<Noise, number>> = {};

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

  const PLAY: Partial<Record<Noise, () => void>> = {
    shot: () => tone("square", 900, 500, 0.015, 0.03),
    graze: () => tone("triangle", 2400, 3000, 0.07, 0.04),
    item: () => tone("triangle", 900, 1500, 0.06, 0.06),
    hit: () => {
      burst(0.35, 0.35);
      tone("sawtooth", 300, 50, 0.25, 0.4);
    },
    bomb: () => {
      burst(0.3, 1.5);
      tone("sawtooth", 70, 210, 0.16, 1.5);
      tone("sine", 100, 900, 0.25, 0.5);
    },
    card: () => {
      // power gathers, then the card is declared
      tone("sine", 180, 1900, 0.16, 0.75);
      tone("triangle", 90, 950, 0.12, 0.75);
      tone("square", 1760, 880, 0.07, 0.5, context.currentTime + 0.75);
      tone("square", 2640, 1320, 0.04, 0.5, context.currentTime + 0.75);
    },
    clear: () => {
      burst(0.3, 0.7);
      tone("sine", 220, 40, 0.3, 0.6);
      [72, 76, 79, 84].forEach((note, i) =>
        tone("triangle", hz(note), hz(note), 0.14, 0.2, context.currentTime + i * 0.08),
      );
    },
    break: () => burst(0.08, 0.12),
    volley: () => tone("square", 1250, 620, 0.03, 0.06),
    tick: () => tone("square", 1800, 1700, 0.08, 0.025),
  };

  const plan = () => music.plan(context.currentTime + 0.3);

  return {
    /** 0 is the way up, then the bosses. */
    theme(index: number): void {
      music.choose(index);
      plan();
    },
    play(event: Noise): void {
      const now = context.currentTime;
      if (now - (last[event] ?? -1) < (event === "shot" ? 0.1 : 0.04)) return;
      last[event] = now;
      PLAY[event]?.();
    },
    start(fresh: boolean): void {
      void context.resume();
      music.start(fresh);
      plan();
      clearInterval(timer);
      timer = setInterval(plan, 100);
    },
    stop(): void {
      clearInterval(timer);
      music.stop();
    },
  };
}
