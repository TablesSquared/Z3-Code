/** Every sound of the game, and the one clock it runs on: the AudioContext's. */
import { openMixer, type Mixer } from "../../../sound/mixer";
import { strike, type DrumName, type SoundName } from "./kit";

// [cheesecake] the mixer's limiter holds sound back by its fixed look-ahead, which the browser does not report
const LIMITER_DELAY = 0.006;
// [cheesecake] measured on five songs: the beat sits 17 to 23 ms behind its chart, partly the onset detector
const SONG_LAG = 0.015;
const SCHEDULE_AHEAD = 0.35;
const MENU_BPM = 126;
const STEP = 60 / MENU_BPM / 4;
const MENU_LEVEL = 0.32;
const DUCKED_LEVEL = 0.07;
// [cheesecake] osu! songs are mastered loud; this much lower, the drums stand out over them
const SONG_LEVEL = 0.75;
// [cheesecake] a drum file can ring for seconds; hit fast, dozens of copies would pile up
const CHOKE_S = 0.02;
const DRUM_LEVEL: Record<DrumName, number> = { don: 0.95, ka: 0.7, "big-don": 1.25, "big-ka": 1 };

// Original 8 bar tune in the yo scale. Eighth notes as MIDI numbers; 0 rests, -1 holds.
const FLUTE = [
  [81, -1, 83, 81, 79, -1, 76, -1],
  [74, 76, 79, -1, 81, -1, -1, 0],
  [83, -1, 86, 83, 81, -1, 79, 81],
  [83, -1, -1, -1, 81, -1, 0, 0],
  [86, -1, 88, 86, 83, 81, 83, -1],
  [81, 79, 76, -1, 79, -1, -1, 0],
  [74, -1, 76, 79, 81, 83, 86, 83],
  [81, -1, 79, -1, 74, -1, -1, 0],
];
const CHORDS = [
  [50, 57, 62],
  [50, 57, 62],
  [55, 62, 67],
  [57, 64, 69],
  [55, 62, 67],
  [52, 59, 64],
  [50, 57, 62],
  [57, 64, 69],
];
const STRUM = [0, 2, 1, 2, 0, 2, 1, 2];

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class TaikoSound {
  private readonly mixer: Mixer = openMixer();
  private readonly context = this.mixer.context;
  private readonly noise: AudioBuffer;
  private readonly menu: GainNode;
  private readonly drums: Readonly<Record<DrumName, AudioBuffer>>;
  private own: ReadonlyMap<SoundName, { readonly blob: Blob; readonly buffer: AudioBuffer }> =
    new Map();
  private song: AudioBufferSourceNode | null = null;
  private songStart = 0;
  private clockOffset: number | null = null;
  private menuTimer: number | undefined;
  private menuStart = 0;
  private nextStep = 0;

  constructor() {
    const length = Math.ceil(this.context.sampleRate * 0.5);
    this.noise = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    this.menu = this.context.createGain();
    this.menu.gain.value = MENU_LEVEL;
    this.mixer.music.gain.value = SONG_LEVEL;
    this.drums = {
      don: this.struck("don"),
      ka: this.struck("ka"),
      "big-don": this.struck("big-don"),
      "big-ka": this.struck("big-ka"),
    };
    this.menu.connect(this.mixer.music);
    void this.context.resume().catch(() => {});
  }

  private struck(name: DrumName): AudioBuffer {
    const samples = strike(name, this.context.sampleRate);
    const buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate);
    buffer.copyToChannel(samples, 0);
    return buffer;
  }

  private ownTurn = 0;
  /** The hit that still rings, by drum. */
  private readonly ringing: Partial<Record<string, readonly [AudioBufferSourceNode, GainNode]>> =
    {};

  /** Takes the user's own files. One that is not sound leaves the game's own in place. */
  async useOwn(files: ReadonlyMap<SoundName, Blob>): Promise<void> {
    this.ownTurn += 1;
    const turn = this.ownTurn;
    const read = await Promise.all(
      Array.from(files, async ([name, blob]) => {
        const known = this.own.get(name);
        if (known?.blob === blob) return [[name, known]] as const;
        const buffer = await blob
          .arrayBuffer()
          .then((data) => this.context.decodeAudioData(data))
          .catch(() => null);
        return buffer ? ([[name, { blob, buffer }]] as const) : [];
      }),
    );
    if (turn === this.ownTurn) this.own = new Map(read.flat());
  }

  private sample(out: AudioNode, buffer: AudioBuffer, at: number, level: number) {
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    gain.gain.value = level;
    source.connect(gain).connect(out);
    source.start(at);
    return [source, gain] as const;
  }

  /** Plays the user's file for `name`. False when there is none. */
  private ownSound(name: SoundName): boolean {
    const own = this.own.get(name);
    if (!own) return false;
    this.sample(this.mixer.effects, own.buffer, this.context.currentTime, 1);
    return true;
  }

  /** Smoothed context time: `currentTime` alone moves in audio-block steps, so notes would jitter. */
  private clock(now: number): number {
    const raw = this.context.currentTime;
    if (this.context.state !== "running") {
      this.clockOffset = null;
      return raw;
    }
    const offset = raw - now / 1000;
    if (this.clockOffset === null || Math.abs(offset - this.clockOffset) > 0.03) {
      this.clockOffset = offset;
    } else this.clockOffset += (offset - this.clockOffset) * 0.02;
    return this.clockOffset + now / 1000;
  }

  /** The speakers are on, so the clock moves. */
  get runs(): boolean {
    return this.context.state === "running" && this.context.currentTime > 0;
  }

  private get latency(): number {
    return (this.context.outputLatency || this.context.baseLatency || 0) + LIMITER_DELAY;
  }

  /** Milliseconds into the song as it leaves the speakers at `now` (a `performance.now` time). */
  time(now: number): number {
    return (this.clock(now) - this.songStart - this.latency - SONG_LAG) * 1000;
  }

  decode(data: ArrayBuffer): Promise<AudioBuffer> {
    return this.context.decodeAudioData(data);
  }

  /** A wood block at each of these milliseconds, as a song to practise to. */
  beats(times: readonly number[]): AudioBuffer {
    const { sampleRate } = this.context;
    const tick = strike("ka", sampleRate);
    // chart times are measured against songs that sit this much behind
    const placeOf = (ms: number) => Math.round((ms / 1000 + SONG_LAG) * sampleRate);
    const length = placeOf(times.at(-1) ?? 0) + tick.length;
    const buffer = this.context.createBuffer(1, length, sampleRate);
    for (const time of times) buffer.copyToChannel(tick, 0, placeOf(time));
    return buffer;
  }

  /** Starts the song after `silenceMs`, on the context's own schedule. */
  play(buffer: AudioBuffer, silenceMs: number): void {
    this.stopSong();
    this.stopMenu();
    void this.context.resume().catch(() => {});
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.mixer.music);
    this.songStart = this.context.currentTime + 0.15 + silenceMs / 1000;
    source.start(this.songStart);
    this.song = source;
  }

  stopSong(): void {
    if (this.song === null) return;
    this.song.stop();
    this.song.disconnect();
    this.song.buffer = null;
    this.song = null;
  }

  pause(): void {
    void this.context.suspend().catch(() => {});
  }

  resume(): void {
    void this.context.resume().catch(() => {});
  }

  private tone(
    out: AudioNode,
    type: OscillatorType,
    at: number,
    from: number,
    to: number,
    level: number,
    length: number,
  ): void {
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(to, at + length * 0.6);
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    oscillator.connect(gain).connect(out);
    oscillator.start(at);
    oscillator.stop(at + length);
  }

  private burst(
    out: AudioNode,
    type: BiquadFilterType,
    at: number,
    frequency: number,
    level: number,
    length: number,
  ): void {
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noise;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = 1.2;
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    source.connect(filter).connect(gain).connect(out);
    source.start(at);
    source.stop(at + length);
  }

  private drum(out: AudioNode, at: number, level: number): void {
    this.sample(out, this.drums.don, at, level);
  }

  private wood(out: AudioNode, at: number, level: number): void {
    this.sample(out, this.drums.ka, at, level);
  }

  hit(name: DrumName): void {
    const drum = name === "big-don" ? "don" : name === "big-ka" ? "ka" : name;
    const now = this.context.currentTime;
    const last = this.ringing[drum];
    if (last) {
      last[1].gain.setTargetAtTime(0, now, CHOKE_S);
      last[0].stop(now + CHOKE_S * 6);
    }
    // a user's plain drum also serves the big notes
    const own = this.own.get(name) ?? this.own.get(drum);
    this.ringing[drum] = own
      ? this.sample(this.mixer.instant, own.buffer, now, 1)
      : this.sample(this.mixer.instant, this.drums[name], now, DRUM_LEVEL[name]);
  }

  /** A small bell figure for a run of hits, a rising one for the clear mark and the full gauge. */
  cheer(kind: "combo" | "clear" | "full"): void {
    if (this.ownSound(kind)) return;
    const at = this.context.currentTime;
    const notes = { combo: [86, 93], clear: [81, 86, 90, 93], full: [86, 90, 93, 98, 102] }[kind];
    for (const [i, note] of notes.entries()) {
      this.tone(this.mixer.effects, "sine", at + i * 0.07, hz(note), hz(note), 0.26, 0.4);
      this.tone(
        this.mixer.effects,
        "sine",
        at + i * 0.07,
        hz(note) * 2.76,
        hz(note) * 2.76,
        0.07,
        0.14,
      );
    }
  }

  /** Two notes that sink, when a song was not cleared. */
  sigh(): void {
    const at = this.context.currentTime;
    this.tone(this.mixer.effects, "triangle", at, hz(69), hz(67), 0.26, 0.4);
    this.tone(this.mixer.effects, "triangle", at + 0.36, hz(64), hz(57), 0.26, 0.8);
  }

  /** The rising breath of an arrow in the lane game. */
  air(): void {
    const at = this.context.currentTime;
    this.burst(this.mixer.instant, "bandpass", at, 2600, 0.5, 0.14);
    this.tone(this.mixer.instant, "sine", at, hz(81), hz(98), 0.3, 0.2);
  }

  pop(): void {
    if (this.ownSound("pop")) return;
    const at = this.context.currentTime;
    this.burst(this.mixer.effects, "lowpass", at, 4200, 0.9, 0.22);
    this.tone(this.mixer.effects, "square", at, 320, 1280, 0.18, 0.18);
  }

  /** Menu moves: a step through the list, a choice, a step back. */
  blip(kind: "move" | "choose" | "back"): void {
    if (this.ownSound(kind)) return;
    const at = this.context.currentTime;
    const out = this.mixer.effects;
    if (kind === "move") this.tone(out, "triangle", at, 1180, 1180, 0.18, 0.05);
    else if (kind === "choose") {
      this.drum(out, at, 0.6);
      this.tone(out, "square", at + 0.04, hz(81), hz(81), 0.1, 0.09);
      this.tone(out, "square", at + 0.11, hz(86), hz(86), 0.1, 0.16);
    } else {
      this.tone(out, "square", at, hz(76), hz(76), 0.09, 0.08);
      this.tone(out, "square", at + 0.07, hz(69), hz(69), 0.09, 0.12);
    }
  }

  jingle(cleared: boolean): void {
    if (this.ownSound(cleared ? "win" : "fail")) return;
    const at = this.context.currentTime + 0.05;
    const out = this.mixer.effects;
    const notes = cleared ? [74, 79, 81, 86, 83, 86] : [71, 69, 64, 62];
    const gap = cleared ? 0.13 : 0.28;
    for (const [i, note] of notes.entries()) {
      const last = i === notes.length - 1;
      this.tone(out, "triangle", at + i * gap, hz(note), hz(note), 0.3, last ? 0.8 : gap * 1.4);
      if (cleared) this.drum(out, at + i * gap, last ? 0.8 : 0.4);
    }
    if (!cleared) this.drum(out, at + notes.length * gap, 0.6);
  }

  private flute(at: number, note: number, length: number): void {
    const oscillator = this.context.createOscillator();
    const vibrato = this.context.createOscillator();
    const depth = this.context.createGain();
    const gain = this.context.createGain();
    oscillator.frequency.value = hz(note);
    vibrato.frequency.value = 5.5;
    depth.gain.value = hz(note) * 0.008;
    vibrato.connect(depth).connect(oscillator.frequency);
    gain.gain.setValueAtTime(0.001, at);
    gain.gain.exponentialRampToValueAtTime(0.32, at + 0.05);
    gain.gain.setValueAtTime(0.32, at + Math.max(0.06, length - 0.08));
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    oscillator.connect(gain).connect(this.menu);
    for (const each of [oscillator, vibrato]) {
      each.start(at);
      each.stop(at + length);
    }
    this.burst(this.menu, "bandpass", at, hz(note) * 2, 0.07, 0.07);
  }

  private pluck(at: number, note: number): void {
    const oscillator = this.context.createOscillator();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    oscillator.type = "sawtooth";
    oscillator.frequency.value = hz(note);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(3600, at);
    filter.frequency.exponentialRampToValueAtTime(500, at + 0.16);
    gain.gain.setValueAtTime(0.28, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
    oscillator.connect(filter).connect(gain).connect(this.menu);
    oscillator.start(at);
    oscillator.stop(at + 0.23);
  }

  private menuStep(step: number, at: number): void {
    const bar = Math.floor(step / 16) % FLUTE.length;
    const beat = step % 16;
    const fill = bar === FLUTE.length - 1 && beat >= 8;
    if (beat === 0 || beat === 6 || beat === 8) this.drum(this.menu, at, 0.55);
    if (beat === 4 || beat === 12 || beat === 14 || fill) this.wood(this.menu, at, 0.22);
    if (beat % 2 !== 0) return;
    const eighth = beat / 2;
    this.pluck(at, CHORDS[bar]![STRUM[eighth]!]!);
    const note = FLUTE[bar]![eighth]!;
    if (note <= 0) return;
    let held = 1;
    while (FLUTE[bar]![eighth + held] === -1) held += 1;
    this.flute(at, note, held * STEP * 2);
  }

  /** The festival loop of the menus, scheduled a little ahead of the clock. */
  startMenu(after = 0): void {
    if (this.menuTimer !== undefined) return;
    this.menuStart = this.context.currentTime + 0.08 + after;
    this.nextStep = 0;
    const schedule = () => {
      const now = this.context.currentTime;
      // [cheesecake] after a hidden window, skip what is past so it does not all sound at once
      const behind = Math.floor((now - this.menuStart) / STEP);
      if (behind > this.nextStep) this.nextStep = behind;
      while (this.menuStart + this.nextStep * STEP < now + SCHEDULE_AHEAD) {
        this.menuStep(this.nextStep, this.menuStart + this.nextStep * STEP);
        this.nextStep += 1;
      }
    };
    this.menu.gain.cancelScheduledValues(this.context.currentTime);
    this.menu.gain.setValueAtTime(MENU_LEVEL, this.context.currentTime);
    schedule();
    this.menuTimer = window.setInterval(schedule, 100);
  }

  stopMenu(): void {
    if (this.menuTimer === undefined) return;
    window.clearInterval(this.menuTimer);
    this.menuTimer = undefined;
    this.menu.gain.setTargetAtTime(0, this.context.currentTime, 0.04);
  }

  /** Quieter while a song preview plays. */
  duck(ducked: boolean): void {
    if (this.menuTimer === undefined) return;
    this.menu.gain.setTargetAtTime(
      ducked ? DUCKED_LEVEL : MENU_LEVEL,
      this.context.currentTime,
      0.15,
    );
  }

  /** Beats since the menu loop began, or null while it is silent. */
  menuBeat(now: number): number | null {
    if (this.menuTimer === undefined) return null;
    return (this.clock(now) - this.menuStart - this.latency) / (STEP * 4);
  }

  close(): void {
    this.stopSong();
    this.stopMenu();
    this.mixer.close();
  }
}
