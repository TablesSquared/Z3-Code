/** The lane game while a song runs: its frame loop, input and drawing. The menus are not its own. */
import type { DesktopTrackpadTouch } from "@t3tools/contracts/ipc";

import { CLEAR_GAUGE, type HitResult, type Summary } from "../judge";
import type { Labels, Theme } from "../scene";
import type { TaikoSound } from "../sound";
import { handOver, Warmup } from "../warmup";
import { type Fit, type Sample, type Trace, USUAL_FIT } from "./calibrate";
import type { GroundChart } from "./chart";
import { AIR_KEY, type PlayKey } from "./keys";
import { GroundPlay, type GroundResult, type Judged } from "./play";
import {
  BODY,
  buildGround,
  measure,
  slab,
  SPARK_FRAMES,
  type Ground,
  type GroundSprites,
} from "./scene";
import { CELLS, FINGER, placeAt, type GroundNote } from "./spread";
import { Flick } from "./flick";
import { cellOf } from "./trackpad";

/** Draws every other refresh from 180 Hz up, like the drum game. */
const PLAY_GAP = 5.5;
const COUNT_STEP = 600;
const RECORD_MS = 2_400;
const JUDGE_MS = 420;
const SPARK_MS = 38;
/** Milliseconds of a slide that one straight piece shows. */
const PIECE_MS = 45;
const EFFECTS = 20;
/** Pointers get numbers after the keys. */
const FIRST_FINGER = 1000;
/** Something passed is shown this far below the line. */
const PASSED = -0.035;
const SPEED_KEY = "t3code:surprise-me:speed";
const SPEEDS = { min: 1, usual: 5, max: 10 };
/** How long a note is on its way, by speed. */
const travelOf = (speed: number) => 2_600 / (1 + speed * 0.42);
const SWIPE = 28;
/** [cheesecake] fingers that flick together are one flick */
const TOGETHER_MS = 60;
/** [cheesecake] while measuring, a small flick (mm) is answered too */
const BLIND_FAR = 3;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function readSpeed(): number {
  try {
    const kept = Number(window.localStorage.getItem(SPEED_KEY) ?? SPEEDS.usual);
    return Number.isInteger(kept) ? clamp(kept, SPEEDS.min, SPEEDS.max) : SPEEDS.usual;
  } catch {
    return SPEEDS.usual;
  }
}

export interface GroundHooks {
  readonly finished: (summary: Summary) => void;
  readonly hit: (result: HitResult) => void;
  readonly speed: (speed: number) => string;
}

/** A run of the practice chart. */
export interface Practice {
  /** The fingers are only measured: they are not drawn, and hit wherever they are. */
  readonly blind: boolean;
  readonly done: (summary: Summary, samples: readonly Sample[], traces: readonly Trace[]) => void;
}

interface Finger {
  left: number;
  readonly width: number;
  readonly y: number;
  /** Which way it swiped last. */
  swiped: "up" | "down" | null;
  /** On the touchpad only: its strokes forward and back. */
  readonly flicks: { readonly up: Flick; readonly down: Flick } | null;
}

/** A judgement on the floor: its word and, for a hit, its sparks. */
interface Effect {
  at: number;
  middle: number;
  width: number;
  result: GroundResult;
  isAir: boolean;
}

export class GroundEngine {
  private readonly context: CanvasRenderingContext2D;
  private size: { width: number; height: number; dpr: number } | null = null;
  private ground: Ground | null = null;
  private sprites: GroundSprites | null = null;
  private play: GroundPlay | null = null;
  private raf = 0;
  private drawnAt = 0;
  private endsAt = 0;
  private paused = false;
  private countdownAt = 0;
  private frozenTime = 0;
  private speed = readSpeed();
  private firstNote = 0;
  private firstAir = 0;
  private firstBar = 0;
  /** When each key went down, -1 while it is up. */
  private downAt = new Float64Array(0);
  private readonly effects: Effect[] = Array.from({ length: EFFECTS }, () => ({
    at: -1e9,
    middle: 0,
    width: 1,
    result: "good",
    isAir: false,
  }));
  private nextEffect = 0;
  /** Starts the song once the frames are steady. */
  private pending: { readonly warmup: Warmup; readonly begin: () => void } | null = null;
  private leadTime = 0;
  private readonly fingers = new Map<number, Finger>();
  private fit: Fit | null = null;
  private practice: Practice | null = null;
  /** What the pad saw during a blind run, and the one finger on it now. */
  private samples: Sample[] = [];
  private traces: Trace[] = [];
  private lone: number | null = null;
  private readonly flickedAt = { up: -1e9, down: -1e9 };
  private comboAt = -1e9;
  private missAt = -1e9;
  /** The gauge at the last judgement. */
  private gauge = 0;
  private toBeat = 0;
  private banner: HTMLCanvasElement | null = null;
  private bannerAt = -1e9;
  private toast: HTMLCanvasElement | null = null;
  private toastAt = -1e9;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly sound: TaikoSound,
    private readonly hooks: GroundHooks,
    private labels: Labels,
    private theme: Theme,
    private keys: readonly PlayKey[],
    settings: CanvasRenderingContext2DSettings,
  ) {
    this.context = canvas.getContext("2d", settings)!;
  }

  resize(width: number, height: number, dpr: number): void {
    if (width < 50 || height < 80) return;
    this.size = { width, height, dpr };
    this.rebuild();
  }

  setLook(theme: Theme, labels: Labels): void {
    const same = theme.light === this.theme.light && theme.style === this.theme.style;
    this.theme = theme;
    this.labels = labels;
    if (!same) this.rebuild();
  }

  setKeys(keys: readonly PlayKey[]): void {
    this.keys = keys;
    this.downAt = new Float64Array(keys.length).fill(-1);
    this.rebuild();
  }

  private rebuild(): void {
    if (!this.size || !this.play) return;
    const { width, height, dpr } = this.size;
    const { chart } = this.play;
    this.ground = measure(width, height, dpr, this.keys.at(-1)!.row + 1);
    this.canvas.width = this.ground.w;
    this.canvas.height = this.ground.h;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.sprites = buildGround(this.ground, this.theme, this.labels, chart, this.keys);
    this.banner = this.toast = null;
    this.draw(performance.now());
  }

  /** How the touchpad is read; `null` while it is not played on. */
  setFit(fit: Fit | null): void {
    this.fit = fit;
  }

  start(
    chart: GroundChart,
    buffer: AudioBuffer,
    best: number,
    practice: Practice | null = null,
  ): void {
    this.stop();
    this.practice = practice;
    this.play = new GroundPlay(chart, this.judged);
    const lastNote = chart.notes.reduce(
      (end, note) => Math.max(end, note.end),
      chart.airs.at(-1)?.time ?? 0,
    );
    this.endsAt = Math.max(
      Math.min(lastNote + 2_000, buffer.duration * 1000 + 1_000),
      lastNote + 600,
    );
    this.firstNote = this.firstAir = this.firstBar = 0;
    this.downAt = new Float64Array(this.keys.length).fill(-1);
    for (const effect of this.effects) effect.at = -1e9;
    this.comboAt = this.missAt = this.bannerAt = this.toastAt = -1e9;
    this.toBeat = best;
    this.gauge = 0;
    // the first note gets two seconds on screen
    const silence = Math.max(chart.audioLeadIn, 2_000 - chart.notes[0]!.time, 0);
    this.leadTime = -silence - 150;
    this.sound.stopSong();
    this.sound.stopMenu();
    this.sound.resume();
    this.pending = { warmup: new Warmup(), begin: () => this.sound.play(buffer, silence) };
    this.rebuild();
    this.wake();
  }

  /** Ends the song without a result. */
  stop(): void {
    this.sleep();
    this.play = null;
    this.pending = null;
    this.practice = null;
    this.samples = [];
    this.traces = [];
    this.lone = null;
    this.ground = null;
    this.sprites = null;
    this.paused = false;
    this.countdownAt = 0;
    this.fingers.clear();
    this.canvas.width = 0;
  }

  private wake(): void {
    if (this.raf === 0) this.raf = requestAnimationFrame(this.frame);
  }

  private sleep(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  pause(): void {
    if (!this.play) return;
    if (!this.paused) {
      const now = performance.now();
      this.frozenTime = this.timeAt(now);
      for (const id of this.fingers.keys()) this.lift(id, now);
      for (let at = 0; at < this.keys.length; at += 1) this.release(at, now);
      this.fingers.clear();
      this.paused = true;
      this.sound.pause();
    }
    this.countdownAt = 0;
    this.sleep();
    this.draw(performance.now());
  }

  /** Counts 3, 2, 1 and only then lets the clock run again. */
  resume(): void {
    if (!this.paused || this.countdownAt !== 0) return;
    this.countdownAt = performance.now();
    this.wake();
  }

  private say(words: string): void {
    this.toast = this.sprites?.text(words, 14) ?? null;
    this.toastAt = performance.now();
  }

  showVolume(percent: number): void {
    this.say(this.labels.volume(percent));
  }

  changeSpeed(step: number): void {
    this.speed = clamp(this.speed + step, SPEEDS.min, SPEEDS.max);
    this.say(this.hooks.speed(this.speed));
    try {
      window.localStorage.setItem(SPEED_KEY, String(this.speed));
    } catch {
      // The choice still holds while the game is open.
    }
  }

  /** Takes a key of the game; false for any other. */
  key(code: string, down: boolean, repeat: boolean, at: number): boolean {
    const index = this.keys.findIndex((key) => key.code === code);
    if (index < 0 && code !== AIR_KEY) return false;
    if (repeat || this.paused) return true;
    if (index < 0) {
      if (down) this.air(at, null);
    } else if (down) this.press(index, at);
    else this.release(index, at);
    return true;
  }

  private cellAt(x: number): number {
    const { dpr, cell } = this.ground!;
    return (x * dpr - this.ground!.x(0, 1)) / cell - FINGER / 2;
  }

  touch(id: number, x: number, y: number, at: number): void {
    if (this.ground) this.land(id, this.cellAt(x), FINGER, y, at, null);
  }

  drag(id: number, x: number, y: number, at: number): void {
    if (!this.ground) return;
    this.slide(id, this.cellAt(x), at);
    const finger = this.fingers.get(id);
    if (!finger || Math.abs(finger.y - y) < SWIPE) return;
    const way = y < finger.y ? "up" : "down";
    if (finger.swiped === way) return;
    finger.swiped = way;
    this.air(at, way);
  }

  /** Every finger that is on the touchpad right now; `pad` is its size in millimetres. */
  pads(
    touches: readonly DesktopTrackpadTouch[],
    pad: { readonly width: number; readonly height: number },
    at: number,
  ): void {
    // below zero, so they never meet a mouse or a touch screen
    const seen = new Set(touches.map(([id]) => -1 - id));
    for (const id of this.fingers.keys()) if (id < 0 && !seen.has(id)) this.lift(id, at);
    const fit = this.fit ?? USUAL_FIT;
    const blind = this.practice?.blind === true;
    // two fingers do not say which of them follows the trail
    this.lone = touches.length === 1 ? touches[0]![1] : null;
    for (const [number, x, y] of touches) {
      const id = -1 - number;
      const width = blind ? CELLS : fit.finger;
      const left = blind ? 0 : cellOf(x, fit) - width / 2;
      const [across, down] = [x * pad.width, y * pad.height];
      const finger = this.fingers.get(id);
      if (blind && !this.paused && !this.pending) {
        this.traces.push({ id, time: this.sound.time(at), x: across, y: down });
      }
      if (finger) {
        this.slide(id, left, at);
        if (finger.flicks?.up.move(across, down, at)) this.flicked("up", at);
        if (finger.flicks?.down.move(across, -down, at)) this.flicked("down", at);
      } else {
        this.land(id, left, width, down, at, {
          up: new Flick(across, down, at, blind ? BLIND_FAR : fit.up),
          down: new Flick(across, -down, at, blind ? BLIND_FAR : fit.down),
        });
        if (blind && !this.paused && !this.pending) {
          this.samples.push({ time: this.sound.time(at), x, down: true });
        }
      }
    }
  }

  private flicked(way: "up" | "down", at: number): void {
    if (at - this.flickedAt[way] <= TOGETHER_MS) return;
    this.flickedAt[way] = at;
    this.air(at, way);
  }

  /** The song as the player hears it: one who is always late by the same bit is on time. */
  private playTime(at: number): number {
    return this.sound.time(at) - (this.fit?.late ?? 0);
  }

  private land(
    id: number,
    left: number,
    width: number,
    y: number,
    at: number,
    flicks: Finger["flicks"],
  ): void {
    if (!this.ground || !this.play || this.paused) return;
    if (left < -width || left > CELLS) return;
    this.fingers.set(id, { left, width, y, swiped: null, flicks });
    this.sound.hit("ka");
    if (this.pending) return;
    this.play.press(FIRST_FINGER + id, left, left + width, this.playTime(at));
  }

  private slide(id: number, left: number, at: number): void {
    const finger = this.fingers.get(id);
    if (!finger) return;
    finger.left = left;
    if (!this.pending) {
      this.play?.move(FIRST_FINGER + id, left, left + finger.width, this.playTime(at));
    }
  }

  lift(id: number, at: number): void {
    if (!this.fingers.delete(id) || this.pending) return;
    this.play?.release(FIRST_FINGER + id, this.playTime(at));
  }

  private press(index: number, at: number): void {
    if (!this.play) return;
    this.downAt[index] = performance.now();
    this.sound.hit("ka");
    if (this.pending) return;
    const { left, width } = this.keys[index]!;
    this.play.press(index, left, left + width, this.playTime(at));
  }

  private release(index: number, at: number): void {
    if (!this.play || this.paused) return;
    this.downAt[index] = -1;
    if (!this.pending) this.play.release(index, this.playTime(at));
  }

  /** `way` is where a finger went; `null` is the key, which hits every arrow. */
  private air(at: number, way: "up" | "down" | null): void {
    if (this.pending || !this.play) return;
    // a finger's own lateness; the key is hit like any other
    const late = way === null ? undefined : this.fit?.flickLate;
    const time = late === undefined ? this.playTime(at) : this.sound.time(at) - late;
    if (this.play.air(time, way === null ? undefined : way === "down")) this.sound.air();
  }

  private readonly judged = ({ kind, index, result, left, width }: Judged) => {
    const play = this.play;
    if (!play) return;
    const now = performance.now();
    const effect = this.effects[this.nextEffect]!;
    this.nextEffect = (this.nextEffect + 1) % EFFECTS;
    effect.at = now;
    effect.middle = left + width / 2;
    effect.width = width;
    effect.result = result;
    effect.isAir = kind === "air";
    this.hooks.hit(result);
    const before = this.gauge;
    this.gauge = play.gauge;
    if (result === "bad") {
      this.missAt = now;
      return;
    }
    if (before < 100 && play.gauge >= 100) this.sound.cheer("full");
    else if (before < CLEAR_GAUGE && play.gauge >= CLEAR_GAUGE) this.sound.cheer("clear");
    this.comboAt = now;
    if (kind === "note" && play.chart.notes[index]!.gold) this.sound.hit("big-ka");
    const { combo } = play;
    if (combo === 50 || (combo > 0 && combo % 100 === 0)) {
      this.show(this.labels.combo(combo), now);
      this.sound.cheer("combo");
    }
    if (this.toBeat > 0 && play.score > this.toBeat) {
      this.toBeat = 0;
      this.show(`* ${this.labels.record} *`, now);
      this.sound.cheer("full");
    }
  };

  private show(words: string, now: number): void {
    this.banner = this.sprites?.text(words, 20, "#ffd23f") ?? null;
    this.bannerAt = now;
  }

  private readonly frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    if (now - this.drawnAt < PLAY_GAP) return;
    this.drawnAt = now;
    this.draw(now);
  };

  private timeAt(now: number): number {
    return this.pending ? this.leadTime : this.sound.time(now);
  }

  private songTime(now: number): number {
    if (!this.paused) {
      if (this.pending?.warmup.ready(now, this.sound.runs)) {
        this.pending.begin();
        this.pending = null;
        return this.leadTime;
      }
      return this.timeAt(now);
    }
    if (this.countdownAt !== 0 && now - this.countdownAt >= COUNT_STEP * 3) {
      this.paused = false;
      this.countdownAt = 0;
      this.sound.resume();
    }
    return this.frozenTime;
  }

  private draw(now: number): void {
    const { ground, sprites, play, context: c } = this;
    if (!ground || !sprites || !play) return;
    const time = this.songTime(now);
    if (!this.paused) {
      play.advance(this.pending ? time : time - (this.fit?.late ?? 0));
      if (this.lone !== null && !this.pending && this.practice?.blind) {
        this.samples.push({ time, x: this.lone, down: false });
      }
      if (time >= this.endsAt) {
        const summary = play.summary();
        const { practice, samples, traces } = this;
        this.stop();
        if (practice) practice.done(summary, samples, traces);
        else this.hooks.finished(summary);
        return;
      }
    }
    const travel = travelOf(this.speed);
    const until = time + travel;
    c.clearRect(0, 0, ground.w, ground.h);
    c.drawImage(sprites.floor, 0, 0);
    this.drawBars(c, ground, sprites, time, travel);
    this.drawBeams(c, ground, sprites, now);
    this.drawCombo(c, ground, sprites, now);

    const { notes, airs } = play.chart;
    while (this.firstNote < notes.length && notes[this.firstNote]!.end < time - 200) {
      this.firstNote += 1;
    }
    let last = this.firstNote;
    while (last < notes.length && notes[last]!.time <= until) last += 1;
    // the farthest first, so nearer ones lie on top
    for (let i = last - 1; i >= this.firstNote; i -= 1) {
      const note = notes[i]!;
      if (note.end > note.time) this.drawBody(c, ground, i, note, time, travel);
    }
    for (let i = last - 1; i >= this.firstNote; i -= 1) {
      if (play.notes[i] === 1) continue;
      const note = notes[i]!;
      const depth = (note.time - time) / travel;
      if (depth < PASSED) continue;
      const look = note.slides
        ? "slide"
        : note.end > note.time
          ? "hold"
          : note.gold
            ? "gold"
            : "tap";
      const size = ground.sizeAt(depth);
      const { left, width } = note.steps[0]!;
      this.bar(c, ground, sprites.pick(sprites.notes[look], size), left, width, size);
    }
    while (this.firstAir < airs.length && airs[this.firstAir]!.time < time - 200) {
      this.firstAir += 1;
    }
    const bob = this.theme.reducedMotion ? 0 : Math.sin(now / 110) * 0.06;
    for (let i = this.firstAir; i < airs.length && airs[i]!.time <= until; i += 1) {
      const depth = (airs[i]!.time - time) / travel;
      if (play.airs[i] !== 0 || depth < PASSED) continue;
      const size = ground.sizeAt(depth);
      const lift = 2.4 + bob * 4;
      const look = airs[i]!.down ? sprites.downArrows : sprites.arrows;
      this.arrow(c, ground, sprites.pick(look, size), airs[i]!, size, lift);
    }
    this.drawHits(c, ground, sprites, now);
    this.drawHud(c, ground, sprites, now, play);
    if (this.countdownAt !== 0) {
      const count = Math.max(1, 3 - Math.floor((now - this.countdownAt) / COUNT_STEP));
      this.number(c, sprites.combo, count, ground.w / 2, ground.h * 0.3, 2);
    } else if (this.pending) {
      const { ready } = sprites;
      c.drawImage(ready, (ground.w - ready.width) / 2, ground.h * 0.3 - ready.height / 2);
      // [cheesecake] after the frame: a cleared canvas forgets what was drawn before
      handOver(c, sprites);
    }
  }

  /** A bar of any width, from the two ends of the widest one. */
  private bar(
    c: CanvasRenderingContext2D,
    ground: Ground,
    sprite: HTMLCanvasElement,
    left: number,
    width: number,
    size: number,
  ): void {
    const from = Math.round(ground.x(left + 0.05, size));
    const half = Math.round(((width - 0.1) * ground.cell * size) / 2);
    const height = ground.noteH * size;
    const top = ground.y(size) - height / 2;
    const part = Math.min(sprite.width / 2, (half * sprite.height) / height);
    const { width: full, height: tall } = sprite;
    c.imageSmoothingEnabled = this.theme.style !== "blocks";
    c.drawImage(sprite, 0, 0, part, tall, from, top, half, height);
    c.drawImage(sprite, full - part, 0, part, tall, from + half, top, half, height);
  }

  /** An arrow above its cells, `lift` cells high. */
  private arrow(
    c: CanvasRenderingContext2D,
    ground: Ground,
    sprite: HTMLCanvasElement,
    { left, width: cells }: { readonly left: number; readonly width: number },
    size: number,
    lift: number,
  ): void {
    const width = ground.cell * size * Math.min(6, Math.max(3, cells));
    const height = (width * sprite.height) / sprite.width;
    const y = ground.y(size) - lift * ground.cell * size;
    c.imageSmoothingEnabled = this.theme.style !== "blocks";
    const middle = ground.x(left + cells / 2, size);
    c.drawImage(sprite, middle - width / 2, y - height / 2, width, height);
  }

  private drawBars(
    c: CanvasRenderingContext2D,
    ground: Ground,
    sprites: GroundSprites,
    time: number,
    travel: number,
  ): void {
    const { bars } = this.play!.chart;
    while (this.firstBar < bars.length && bars[this.firstBar]! < time) this.firstBar += 1;
    c.fillStyle = sprites.bar;
    for (let i = this.firstBar; i < bars.length && bars[i]! <= time + travel; i += 1) {
      const size = ground.sizeAt((bars[i]! - time) / travel);
      const height = Math.max(1, 2 * ground.dpr * size);
      c.fillRect(ground.x(0, size), ground.y(size), CELLS * ground.cell * size, height);
    }
  }

  private drawBeams(
    c: CanvasRenderingContext2D,
    ground: Ground,
    sprites: GroundSprites,
    now: number,
  ): void {
    c.fillStyle = sprites.beam;
    const far = ground.sizeAt(0.4);
    for (let i = 0; i < this.keys.length; i += 1) {
      if (this.downAt[i]! < 0) continue;
      const { left, width } = this.keys[i]!;
      c.globalAlpha = now - this.downAt[i]! < 80 ? 1 : 0.65;
      slab(c, ground, left, left + width, far, 1);
      c.fill();
    }
    c.globalAlpha = 0.8;
    if (this.practice?.blind) c.globalAlpha = 0;
    for (const { left, width } of this.fingers.values()) {
      slab(c, ground, left, left + width, far, 1);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  /** The band of a hold, along its way over the floor. */
  private drawBody(
    c: CanvasRenderingContext2D,
    ground: Ground,
    index: number,
    note: GroundNote,
    time: number,
    travel: number,
  ): void {
    const play = this.play!;
    // a hold that was judged is over
    if (play.holds[index] === 2) return;
    const held = play.holds[index] === 1;
    const from = Math.max(note.time, time + (held ? 0 : PASSED * travel));
    const to = Math.min(note.end, time + travel);
    if (to <= from) return;
    c.fillStyle = BODY[note.slides ? "slide" : "hold"];
    c.globalAlpha = held ? (play.covered(index, time) ? 0.85 : 0.28) : 0.55;
    const pieces = note.slides ? Math.max(1, Math.ceil((to - from) / PIECE_MS)) : 1;
    // one shape, or the joints between see-through pieces would show
    c.beginPath();
    for (let i = 0; i <= pieces; i += 1)
      this.edge(c, ground, note, from, to, i / pieces, 0.12, time);
    for (let i = pieces; i >= 0; i -= 1) this.edge(c, ground, note, from, to, i / pieces, 1, time);
    c.closePath();
    c.fill();
    c.globalAlpha = 1;
  }

  /** Adds one corner of a band; `side` 1 is its right edge, anything else its left one. */
  private edge(
    c: CanvasRenderingContext2D,
    ground: Ground,
    note: GroundNote,
    from: number,
    to: number,
    share: number,
    side: number,
    time: number,
  ): void {
    const at = from + (to - from) * share;
    const size = ground.sizeAt((at - time) / travelOf(this.speed));
    const left = placeAt(note, at, "left");
    const cell = side === 1 ? left + placeAt(note, at, "width") - 0.12 : left + side;
    c.lineTo(ground.x(cell, size), ground.y(size));
  }

  private drawHits(
    c: CanvasRenderingContext2D,
    ground: Ground,
    sprites: GroundSprites,
    now: number,
  ): void {
    c.imageSmoothingEnabled = this.theme.style !== "blocks";
    for (const effect of this.effects) {
      // [cheesecake] a hit can be newer than the frame it is drawn in
      const age = Math.max(0, now - effect.at);
      if (age >= JUDGE_MS) continue;
      const middle = ground.x(effect.middle, 1);
      const step = Math.floor(age / SPARK_MS);
      if (effect.result !== "bad" && step < SPARK_FRAMES && !this.theme.reducedMotion) {
        const spark = sprites.sparks[effect.isAir ? "air" : effect.result][step]!;
        const width = ground.cell * clamp(effect.width * 1.5, 4, 12);
        const height = ground.cell * 3.8;
        c.drawImage(spark, middle - width / 2, ground.lineY - height * 0.86, width, height);
      }
      const word = sprites.judge[effect.result];
      const rise = this.theme.reducedMotion ? 1 : Math.min(1, age / 120);
      const scale = Math.min(1, (ground.cell * 4) / word.width);
      c.globalAlpha = age < 260 ? 1 : 1 - (age - 260) / (JUDGE_MS - 260);
      c.drawImage(
        word,
        middle - (word.width * scale) / 2,
        ground.lineY - ground.noteH - word.height * scale - rise * 10 * ground.dpr,
        word.width * scale,
        word.height * scale,
      );
      c.globalAlpha = 1;
    }
  }

  private drawCombo(
    c: CanvasRenderingContext2D,
    ground: Ground,
    sprites: GroundSprites,
    now: number,
  ): void {
    const { combo } = this.play!;
    if (combo < 2) return;
    const age = now - this.comboAt;
    const scale = !this.theme.reducedMotion && age < 110 ? 1.18 - (age / 110) * 0.18 : 1;
    c.globalAlpha = 0.6;
    this.number(c, sprites.combo, combo, ground.w / 2, ground.h * 0.46, scale);
    c.globalAlpha = 1;
  }

  /** Centered on `x`, `y`. */
  private number(
    c: CanvasRenderingContext2D,
    digits: readonly HTMLCanvasElement[],
    value: number,
    x: number,
    y: number,
    scale: number,
  ): void {
    const width = digits[0]!.width * scale;
    const height = digits[0]!.height * scale;
    let places = 1;
    for (let rest = value; rest >= 10; rest = Math.floor(rest / 10)) places += 1;
    let rest = value;
    for (let i = places - 1; i >= 0; i -= 1) {
      c.drawImage(digits[rest % 10]!, x + (i - places / 2) * width, y - height / 2, width, height);
      rest = Math.floor(rest / 10);
    }
  }

  private drawHud(
    c: CanvasRenderingContext2D,
    ground: Ground,
    sprites: GroundSprites,
    now: number,
    play: GroundPlay,
  ): void {
    const { dpr, w } = ground;
    const left = 10 * dpr;
    const width = Math.min(170 * dpr, w * 0.24);
    const top = 40 * dpr;
    const height = 8 * dpr;
    c.fillStyle = sprites.track;
    c.fillRect(left, top, width, height);
    const cleared = play.gauge >= CLEAR_GAUGE;
    c.fillStyle = cleared ? "#ffc928" : "#8a6cff";
    c.fillRect(left, top, (width * play.gauge) / 100, height);
    const mark = left + (width * CLEAR_GAUGE) / 100;
    c.fillStyle = "#ff4a6a";
    c.fillRect(mark - dpr, top - 2 * dpr, 2 * dpr, height + 4 * dpr);
    c.drawImage(sprites.clear, mark - sprites.clear.width / 2, top + height + 2 * dpr);
    let places = 1;
    for (let rest = play.score; rest >= 10; rest = Math.floor(rest / 10)) places += 1;
    const half = (places * sprites.score[0]!.width) / 2;
    this.number(c, sprites.score, play.score, left + half, top + height + 28 * dpr, 1);

    if (now - this.missAt < 160 && !this.theme.reducedMotion) {
      c.fillStyle = `rgba(255,40,70,${0.3 * (1 - (now - this.missAt) / 160)})`;
      c.fillRect(
        ground.x(0, 1),
        ground.lineY - ground.noteH / 2,
        CELLS * ground.cell,
        ground.noteH,
      );
    }
    const since = now - this.bannerAt;
    if (this.banner && since < RECORD_MS) {
      const still = this.theme.reducedMotion || since > 200;
      const scale = still ? 1 : 1.4 - (since / 200) * 0.4;
      const wide = this.banner.width * scale;
      const tall = this.banner.height * scale;
      c.globalAlpha = Math.min(1, (RECORD_MS - since) / 300);
      c.drawImage(this.banner, (w - wide) / 2, ground.h * 0.24 - tall / 2, wide, tall);
      c.globalAlpha = 1;
    }
    if (this.toast && now - this.toastAt < 900) {
      c.drawImage(this.toast, w - this.toast.width - 10 * dpr, 40 * dpr);
    }
  }
}
