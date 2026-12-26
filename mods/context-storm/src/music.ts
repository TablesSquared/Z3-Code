/** Five tunes of our own in the manner of Touhou: trumpet, running piano, rock drums, a lift in key. */

/** One bar of 16 steps: its chord, then notes as `name:steps`, `_` for a rest. */
type Bar = readonly [chord: string, notes: string];

export interface Theme {
  readonly name: string;
  readonly bpm: number;
  /** Who plays the running notes and the first tune. */
  readonly keys: "piano" | "bell" | "harpsichord";
  /** Semitones up for the last chorus. */
  readonly lift: number;
  /** A second trumpet all through the chorus, not only the last one. */
  readonly twin?: boolean;
  readonly verse: readonly Bar[];
  /** The last bar of the verse the second time. */
  readonly turn: Bar;
  readonly chorus: readonly Bar[];
}

/** The way up, then one for each boss. */
export const THEMES: readonly Theme[] = [
  {
    name: "Flight to the First Message",
    bpm: 152,
    keys: "piano",
    lift: 2,
    verse: [
      ["F", "A4:3 C5:3 A4:2 E5:4 D5:4"],
      ["G", "B4:3 D5:3 B4:2 G5:4 E5:4"],
      ["Am", "E5:6 D5:2 C5:2 D5:2 E5:4"],
      ["Am", "A4:8 _:2 G4:2 A4:2 B4:2"],
    ],
    turn: ["Am", "A4:4 C5:4 E5:4 G5:4"],
    chorus: [
      ["F", "A5:6 G5:2 F5:4 C5:4"],
      ["G", "G5:6 F5:2 D5:4 B4:4"],
      ["Em", "E5:3 G5:3 B5:4 A5:2 G5:4"],
      ["Am", "A5:10 E5:2 G5:2 A5:2"],
      ["F", "C6:6 B5:2 A5:4 F5:4"],
      ["G", "B5:6 A5:2 G5:4 D5:4"],
      ["Am", "C6:3 B5:3 A5:4 E5:2 G5:2 B5:2"],
      ["Am", "A5:12 _:4"],
    ],
  },
  {
    name: "Great Question, Ordinary Answer",
    bpm: 164,
    keys: "piano",
    lift: 2,
    verse: [
      ["Em", "E5:2 G5:2 F#5:2 E5:2 B4:4 E5:4"],
      ["C", "G5:2 E5:2 C5:2 E5:2 G5:4 A5:4"],
      ["D", "A5:2 F#5:2 D5:2 F#5:2 A5:4 B5:4"],
      ["Bm", "B5:3 A5:3 F#5:4 D5:2 E5:2 F#5:2"],
    ],
    turn: ["Bm", "B5:4 D6:4 B5:4 A5:4"],
    chorus: [
      ["C", "E5:3 G5:3 B5:6 A5:2 G5:2"],
      ["D", "A5:3 F#5:3 D5:6 E5:2 F#5:2"],
      ["Em", "G5:3 B5:3 E6:6 D6:2 B5:2"],
      ["G", "D6:4 B5:4 A5:4 G5:4"],
      ["C", "E5:3 G5:3 C6:6 B5:2 A5:2"],
      ["D", "A5:3 D6:3 F#6:6 E6:2 D6:2"],
      ["B", "D#6:4 B5:4 F#5:4 B5:4"],
      ["B", "D#6:2 E6:2 F#6:4 B5:8"],
    ],
  },
  {
    name: "Twin Stars on Thin Ice",
    bpm: 156,
    keys: "bell",
    lift: 1,
    twin: true,
    verse: [
      ["Bb", "D5:2 F5:2 A5:4 F5:2 A5:2 D6:4"],
      ["C", "C6:4 G5:4 E5:2 G5:2 C6:4"],
      ["Dm", "A5:6 G5:2 F5:4 E5:4"],
      ["F", "F5:4 C5:4 F5:2 G5:2 A5:4"],
    ],
    turn: ["A", "E5:4 G5:4 A5:4 C#6:4"],
    chorus: [
      ["Bb", "F6:6 D6:2 Bb5:4 D6:4"],
      ["C", "E6:6 C6:2 G5:4 C6:4"],
      ["Am", "E6:2 C6:2 A5:4 C6:2 E6:2 G6:4"],
      ["Dm", "F6:4 E6:2 D6:6 A5:4"],
      ["Gm", "Bb5:4 D6:4 G6:4 F6:4"],
      ["A", "E6:4 C#6:4 A5:4 C#6:2 E6:2"],
      ["Dm", "F6:3 E6:3 D6:4 A5:2 C6:4"],
      ["Dm", "D6:12 _:4"],
    ],
  },
  {
    name: "Clockwork of the Real-Time Maid",
    bpm: 160,
    keys: "harpsichord",
    lift: 1,
    verse: [
      ["Cm", "C5:1 D5:1 Eb5:2 G5:4 F5:2 Eb5:2 D5:4"],
      ["Ab", "C5:1 D5:1 Eb5:2 Ab5:4 G5:2 F5:2 Eb5:4"],
      ["Bb", "D5:1 Eb5:1 F5:2 Bb5:4 Ab5:2 G5:2 F5:4"],
      ["G", "G5:3 F5:3 D5:4 B4:2 D5:4"],
    ],
    turn: ["G", "G5:4 B5:4 D6:4 F6:4"],
    chorus: [
      ["Ab", "Eb6:5 D6:1 C6:2 G5:4 Ab5:4"],
      ["Bb", "D6:5 C6:1 Bb5:2 F5:4 Bb5:4"],
      ["Gm", "D6:3 Bb5:3 G5:4 Bb5:2 C6:2 D6:2"],
      ["Cm", "Eb6:4 D6:2 C6:6 G5:4"],
      ["Ab", "C6:3 Eb6:3 G6:4 F6:2 Eb6:4"],
      ["Bb", "D6:3 F6:3 Bb6:4 Ab6:2 F6:4"],
      ["G", "G6:6 F6:2 D6:4 B5:4"],
      ["G", "Ab6:2 G6:2 F6:2 D6:2 B5:4 G5:4"],
    ],
  },
  {
    name: "Shrine at the End of the Context",
    bpm: 168,
    keys: "piano",
    lift: 2,
    verse: [
      ["Bm", "F#5:4 B5:4 A5:2 F#5:2 E5:4"],
      ["G", "D5:4 G5:4 F#5:2 D5:2 B4:4"],
      ["A", "E5:3 A5:3 C#6:4 B5:2 A5:4"],
      ["F#m", "F#5:6 E5:2 C#5:4 F#5:4"],
    ],
    turn: ["F#", "F#5:4 A#5:4 C#6:4 E6:4"],
    chorus: [
      ["G", "D6:6 B5:2 G5:4 B5:4"],
      ["A", "C#6:6 A5:2 E5:4 A5:4"],
      ["F#m", "C#6:3 E6:3 F#6:6 E6:2 C#6:2"],
      ["Bm", "D6:8 C#6:2 B5:2 F#5:4"],
      ["Em", "G5:3 B5:3 E6:4 G6:2 F#6:2 E6:2"],
      ["F#", "F#6:6 E6:2 C#6:4 A#5:4"],
      ["Bm", "B5:2 C#6:2 D6:4 F#6:4 E6:2 D6:2"],
      ["Bm", "B5:12 _:4"],
    ],
  },
];

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const bend = (sign: string | undefined) => (sign === "#" ? 1 : sign === "b" ? -1 : 0);
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

interface Note {
  readonly at: number;
  readonly length: number;
  readonly note: number;
}

export interface Measure {
  /** The three notes of the chord, the root between 36 and 47. */
  readonly chord: readonly number[];
  readonly notes: readonly Note[];
  readonly part: "verse" | "quiet" | "chorus";
  readonly twin: boolean;
  /** The first bar of a part gets a cymbal, the last one a drum roll. */
  readonly first: boolean;
  readonly last: boolean;
}

function measure([name, line]: Bar, up: number) {
  const root = 36 + ((LETTERS[name[0]!]! + bend(name[1]) + up + 12) % 12);
  let at = 0;
  const notes: Note[] = [];
  for (const token of line.split(" ")) {
    const [what, steps] = token.split(":") as [string, string];
    const length = Number(steps);
    if (what !== "_") {
      const note = LETTERS[what[0]!]! + bend(what[1]) + 12 * (Number(what.at(-1)) + 1) + up;
      notes.push({ at, length, note });
    }
    at += length;
  }
  return { chord: [root, root + (name.endsWith("m") ? 3 : 4), root + 7], notes };
}

/** Verse twice, chorus, a quiet verse, a full one, and the chorus once more, higher. */
export function arrange(theme: Theme): Measure[] {
  const again = [...theme.verse.slice(0, -1), theme.turn];
  const parts: [readonly Bar[], Measure["part"], number, boolean][] = [
    [theme.verse, "verse", 0, false],
    [again, "verse", 0, false],
    [theme.chorus, "chorus", 0, theme.twin === true],
    [theme.verse, "quiet", 0, false],
    [again, "verse", 0, false],
    [theme.chorus, "chorus", theme.lift, true],
  ];
  return parts.flatMap(([bars, part, up, twin]) =>
    bars.map((bar, i) => ({
      ...measure(bar, up),
      part,
      twin,
      first: i === 0,
      last: i === bars.length - 1,
    })),
  );
}

/** Steps through the notes of a chord, low to high and back. */
const RUN = [0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 6, 5, 4, 2];
const BASS = [0, -1, 0, 12, -1, 0, 12, -1, 0, -1, 0, 12, 0, -1, 12, 7];

export function createMusic(context: BaseAudioContext, out: AudioNode, noise: AudioBuffer) {
  const wave = (...levels: number[]) =>
    context.createPeriodicWave(
      new Float32Array(levels.length + 1),
      new Float32Array([0, ...levels]),
    );
  const waves = {
    trumpet: wave(0.8, 1, 0.9, 0.7, 0.5, 0.36, 0.24, 0.16, 0.1, 0.06),
    piano: wave(1, 0.5, 0.22, 0.16, 0.07, 0.05, 0.02),
    bell: wave(1, 0, 0.12, 0.45, 0, 0, 0.1, 0, 0, 0.08),
    harpsichord: wave(0.6, 0.7, 0.8, 0.6, 0.6, 0.4, 0.4, 0.3, 0.25, 0.2),
    strings: wave(1, 0.45, 0.3, 0.2, 0.12, 0.08),
    bass: wave(1, 0.7, 0.45, 0.3, 0.18, 0.1),
  };
  const songs = THEMES.map((theme) => ({ theme, bars: null as Measure[] | null }));
  let bus: GainNode | null = null;
  let echo: DelayNode | null = null;
  let song = 0;
  let step = 0;
  let next = 0;

  /** Struck: loud at once, then dying away. */
  function pluck(
    kind: keyof typeof waves,
    note: number,
    level: number,
    at: number,
    length: number,
  ) {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.setPeriodicWave(waves[kind]);
    osc.frequency.value = hz(note);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(level * 0.02, at + length);
    osc.connect(gain).connect(bus!);
    osc.start(at);
    osc.stop(at + length);
    return gain;
  }

  /** Blown or bowed: held for its length. The trumpet slides in and starts to shake when held long. */
  function hold(
    kind: "trumpet" | "strings",
    note: number,
    level: number,
    at: number,
    length: number,
  ) {
    const horn = kind === "trumpet";
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + (horn ? 0.018 : 0.12));
    gain.gain.setTargetAtTime(level * 0.72, at + 0.05, 0.12);
    gain.gain.setTargetAtTime(0, at + length * 0.94, horn ? 0.025 : 0.07);
    gain.connect(bus!);
    if (horn) gain.connect(echo!);
    const end = at + length + 0.2;
    let shake: GainNode | null = null;
    if (horn && length > 0.3) {
      const lfo = context.createOscillator();
      lfo.frequency.value = 6.2;
      shake = context.createGain();
      shake.gain.setValueAtTime(0, at + 0.16);
      shake.gain.linearRampToValueAtTime(22, at + 0.34);
      lfo.connect(shake);
      lfo.start(at);
      lfo.stop(end);
    }
    for (const cents of horn ? [-5, 6] : [-8, 8]) {
      const osc = context.createOscillator();
      osc.setPeriodicWave(waves[kind]);
      osc.detune.value = cents;
      if (horn) {
        osc.frequency.setValueAtTime(hz(note - 0.8), at);
        osc.frequency.exponentialRampToValueAtTime(hz(note), at + 0.035);
      } else osc.frequency.value = hz(note);
      shake?.connect(osc.detune);
      osc.connect(gain);
      osc.start(at);
      osc.stop(end);
    }
  }

  function hiss(type: BiquadFilterType, cut: number, level: number, at: number, length: number) {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = cut;
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0005, at + length);
    source.connect(filter).connect(gain).connect(bus!);
    source.start(at, (step * 0.037) % 0.4);
    source.stop(at + length);
  }
  function drop(from: number, to: number, level: number, at: number, length: number) {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length * 0.6);
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    osc.connect(gain).connect(bus!);
    osc.start(at);
    osc.stop(at + length);
  }
  const snare = (level: number, at: number) => {
    hiss("highpass", 1400, level, at, 0.13);
    drop(260, 150, level, at, 0.09);
  };

  function drums(bar: Measure, s: number, at: number): void {
    if (bar.first && s === 0) hiss("highpass", 4200, 0.16, at, 1.1);
    if (bar.part === "quiet") {
      if (s % 4 === 0) hiss("highpass", 8000, 0.04, at, 0.04);
      if (bar.last && s >= 8) snare(0.05 + (s - 8) * 0.018, at);
      return;
    }
    if (bar.last && s >= 10) return snare(0.12 + (s - 10) * 0.015, at);
    if (s === 0 || s === 6 || s === 8 || (bar.part === "chorus" && s === 14)) {
      drop(150, 42, 0.32, at, 0.2);
    }
    if (s === 4 || s === 12) snare(0.22, at);
    if (s % 2 === 0)
      hiss("highpass", 8000, s % 4 === 2 ? 0.08 : 0.05, at, s % 4 === 2 ? 0.09 : 0.04);
  }

  function play(at: number): void {
    const { theme } = songs[song]!;
    const bars = (songs[song]!.bars ??= arrange(theme));
    const bar = bars[Math.floor(step / 16) % bars.length]!;
    const s = step % 16;
    const unit = 60 / theme.bpm / 4;
    const chorus = bar.part === "chorus";
    drums(bar, s, at);

    const i = RUN[s]!;
    const run = bar.chord[i % 3]! + 24 + 12 * Math.floor(i / 3);
    pluck(theme.keys, run, chorus ? 0.05 : 0.065, at, unit * 3.4);

    const low = BASS[s]!;
    if (low >= 0 && bar.part !== "quiet") pluck("bass", bar.chord[0]! + low, 0.17, at, unit * 2.2);
    if (s === 0) {
      if (bar.part === "quiet") pluck("bass", bar.chord[0]!, 0.16, at, unit * 15);
      for (const note of bar.chord)
        hold("strings", note + 24, chorus ? 0.02 : 0.015, at, unit * 16);
    }

    for (const { at: when, length, note } of bar.notes) {
      if (when !== s) continue;
      if (chorus) {
        hold("trumpet", note, 0.088, at, unit * length);
        // the second horn takes the nearest note of the chord a third or more below
        const under = [3, 4, 5, 6, 7, 8].find((gap) =>
          bar.chord.some((tone) => (note - gap - tone) % 12 === 0),
        );
        if (bar.twin && under) hold("trumpet", note - under, 0.044, at, unit * length);
      } else {
        const ring = unit * Math.max(4, length * 1.6);
        pluck(theme.keys, note, 0.15, at, ring).connect(echo!);
        pluck(theme.keys, note + 12, 0.05, at, ring);
      }
    }
  }

  return {
    /** Changes the tune; the new one starts from its beginning. */
    choose(index: number): void {
      if (index === song) return;
      song = index;
      step = 0;
      if (bus) {
        this.stop();
        this.start();
      }
    },
    /** Carries on where it stopped, or from the top. */
    start(fresh = false): void {
      if (fresh) step = 0;
      if (bus) return;
      bus = context.createGain();
      bus.gain.value = 0.75;
      bus.connect(out);
      echo = context.createDelay(1);
      echo.delayTime.value = (60 / THEMES[song]!.bpm) * 0.75;
      const back = context.createGain();
      back.gain.value = 0.26;
      echo.connect(back).connect(bus);
      back.connect(echo);
      next = context.currentTime + 0.05;
    },
    /** Plans the notes up to `until`, seconds on the clock of the context. */
    plan(until: number): void {
      if (!bus) return;
      // after a stall the lost notes are dropped, not all played at once
      if (next < context.currentTime - 0.05) next = context.currentTime + 0.02;
      while (next < until) {
        play(next);
        next += 60 / THEMES[song]!.bpm / 4;
        step += 1;
      }
    },
    stop(): void {
      if (!bus) return;
      const old = bus;
      old.gain.setTargetAtTime(0, context.currentTime, 0.03);
      setTimeout(() => old.disconnect(), 250);
      bus = null;
    },
  };
}
