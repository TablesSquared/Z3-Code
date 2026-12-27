/**
 * The one frame loop: the mascot, the lane and the effects, timed by the sound's clock. Everything
 * it draws is a sprite made earlier, so a frame allocates nothing.
 */
import type { DesktopTrackpadTouch } from "@t3tools/contracts/ipc";

import type { PoseName } from "./art";
import { frameAt, type SheetName } from "./sheets";
import type { Chart, ChartObject, NoteKind } from "./chart";
import type { Tap } from "./drum/calibrate";
import { type DrumFit, kindAt, type PadSize } from "./drum/drum";
import { drawFinale, FINALE_MS, FINALE_REST, type Verdict, verdictOf } from "./finale";
import {
  advance,
  CLEAR_GAUGE,
  createPlay,
  press,
  summarize,
  type HitResult,
  type Play,
  type Summary,
} from "./judge";
import {
  buildSprites,
  computeLayout,
  CORNER,
  paintBackdrop,
  type Backdrop,
  type Labels,
  type Layout,
  type Sprites,
  type Theme,
} from "./scene";
import type { TaikoSound } from "./sound";
import { handOver, Warmup } from "./warmup";

const HORIZON_MS = 12_000;
/** Draws every other refresh from 180 Hz up: past 120 a second only the graphics card notices. */
const PLAY_GAP = 5.5;
/** Rest between menu frames, for about 60 a second on any screen. */
const MENU_REST = 12;
const RECORD_MS = 2_400;
const COUNT_STEP = 600;
const SPIN_MS = 620;
/** [cheesecake] two hands on one zone this close together are one hit, as on a big note */
const TOGETHER_MS = 25;

interface Particle {
  at: number;
  sprite: HTMLCanvasElement | null;
  frames: ReadonlyArray<HTMLCanvasElement>;
}

const pool = (size: number): Particle[] =>
  Array.from({ length: size }, () => ({ at: -1e9, sprite: null, frames: [] }));

export interface EngineHooks {
  readonly finished: (summary: Summary) => void;
  readonly laidOut: (menuLeft: number) => void;
  readonly pressed: (kind: NoteKind) => void;
  readonly hit: (result: HitResult) => void;
}

/** A run of the practice chart. */
export interface DrumPractice {
  readonly done: (summary: Summary, taps: readonly Tap[]) => void;
}

export type Scene = "menu" | "play" | "results";

export class Engine {
  private layout: Layout | null = null;
  private sprites: Sprites | null = null;
  private backdrop: Backdrop | null = null;
  private readonly context: CanvasRenderingContext2D;
  /** Lettering, over the art and always sharp. */
  private readonly ink: CanvasRenderingContext2D;
  private size: { width: number; height: number; dpr: number } | null = null;
  private theme: Theme;
  private labels: Labels;
  private scene: Scene = "menu";
  private raf = 0;
  private timer = 0;
  private drawnAt = 0;
  private play: Play | null = null;
  private gone = new Uint8Array(0);
  private chart: Chart | null = null;
  private endsAt = 0;
  private finaleAt = Infinity;
  /** How the song went, from the finale on. */
  private verdict: Verdict | null = null;
  private paused = false;
  /** Starts the song once the frames are steady. */
  private pending: { readonly warmup: Warmup; readonly begin: () => void } | null = null;
  private leadTime = 0;
  private countdownAt = 0;
  private frozenTime = 0;
  private cleared = false;
  private gogo = false;

  private introAt = 0;
  private talkAt = -1e9;
  private hitAt = -1e9;
  private hitKind: NoteKind = "don";
  private missAt = -1e9;
  private jumpAt = -1e9;
  private readonly keyAt = { don: -1e9, ka: -1e9 };
  private judgeAt = -1e9;
  private judgeKind: "good" | "ok" | "bad" = "good";
  private comboAt = -1e9;
  private bubbleAt = -1e9;
  private bubble: HTMLCanvasElement | null = null;
  private rollAt = -1e9;
  private rollCount = 0;
  /** Best score so far; 0 once it is passed, or on a first play. */
  private toBeat = 0;
  private recordAt = -1e9;
  private record: HTMLCanvasElement | null = null;
  private toastAt = -1e9;
  private toast: HTMLCanvasElement | null = null;
  private readonly flights = pool(16);
  private readonly bursts = pool(8);
  private flightNext = 0;
  private burstNext = 0;
  private readonly visible = new Int32Array(512);
  private beatIndex = 0;
  private shown: HTMLCanvasElement | null = null;
  private drawn = "";
  private dead = false;
  /** How the touchpad or phone is read as a drum, while it plays. */
  private drum: DrumFit | null = null;
  private practice: DrumPractice | null = null;
  private taps: Tap[] = [];
  private touching: ReadonlySet<number> = new Set();
  private readonly tappedAt = { don: -1e9, ka: -1e9 };
  /** Another game has the stage. */
  private resting = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly overlay: HTMLCanvasElement,
    private readonly sound: TaikoSound,
    private readonly hooks: EngineHooks,
    labels: Labels,
    theme: Theme,
    settings: CanvasRenderingContext2DSettings,
  ) {
    this.context = canvas.getContext("2d", settings)!;
    this.ink = overlay.getContext("2d", settings)!;
    this.labels = labels;
    this.theme = theme;
    this.introAt = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  resize(width: number, height: number, dpr: number): void {
    if (this.dead || width < 50 || height < 80) return;
    this.size = { width, height, dpr };
    this.rebuild();
  }

  setLook(theme: Theme, labels: Labels): void {
    const same =
      theme.light === this.theme.light &&
      theme.reducedMotion === this.theme.reducedMotion &&
      theme.style === this.theme.style &&
      theme.sheets === this.theme.sheets;
    this.theme = theme;
    this.labels = labels;
    if (!same) this.rebuild();
  }

  private rebuild(): void {
    if (!this.size) return;
    const { width, height, dpr } = this.size;
    const layout = computeLayout(width, height, dpr, this.theme.style);
    this.layout = layout;
    this.canvas.width = layout.width;
    this.canvas.height = layout.height;
    // whole device pixels per art pixel, so blocks stay square
    this.canvas.style.width = `${(layout.width * layout.f) / dpr}px`;
    this.canvas.style.height = `${(layout.height * layout.f) / dpr}px`;
    this.overlay.width = layout.inkWidth;
    this.overlay.height = layout.inkHeight;
    this.overlay.style.width = `${width}px`;
    this.overlay.style.height = `${height}px`;
    this.sprites = buildSprites(layout, this.theme, this.labels);
    this.bubble = this.toast = this.record = null;
    for (const each of this.flights) each.at = -1e9;
    for (const each of this.bursts) each.at = -1e9;
    this.drawn = "";
    this.paintSong();
    this.hooks.laidOut(layout.menuLeft);
    this.draw(performance.now());
  }

  private paintSong(): void {
    const { layout, sprites, chart } = this;
    this.backdrop =
      layout && sprites && chart
        ? paintBackdrop(layout, sprites, this.theme, this.labels, chart)
        : null;
  }

  talk(): void {
    this.talkAt = performance.now();
  }

  private readonly wake = (): void => {
    window.clearTimeout(this.timer);
    if (this.raf === 0) this.raf = requestAnimationFrame(this.frame);
  };

  /** Clears the stage and stops drawing until `menu`. */
  rest(): void {
    this.resting = true;
    this.sleep();
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ink.clearRect(0, 0, this.overlay.width, this.overlay.height);
  }

  /** `musicAfter` seconds of quiet first, so a jingle can finish. */
  menu(musicAfter = 0): void {
    this.scene = "menu";
    this.practice = null;
    this.resting = false;
    this.play = null;
    this.verdict = null;
    this.pending = null;
    this.chart = null;
    this.paused = false;
    this.countdownAt = 0;
    this.gogo = false;
    this.drawn = "";
    this.sound.stopSong();
    this.sound.resume();
    this.sound.startMenu(musicAfter);
    this.wake();
  }

  results(cleared: boolean): void {
    this.menu(2.4);
    this.scene = "results";
    this.cleared = cleared;
    this.jumpAt = cleared ? performance.now() : -1e9;
  }

  start(chart: Chart, buffer: AudioBuffer, best = 0, practice: DrumPractice | null = null): void {
    this.scene = "play";
    this.practice = practice;
    this.taps = [];
    this.chart = chart;
    this.play = createPlay(chart);
    this.gone = new Uint8Array(chart.objects.length);
    this.endsAt = chart.objects.reduce((end, object) => Math.max(end, object.end), 0) + 2_000;
    this.endsAt = Math.min(this.endsAt, buffer.duration * 1000 + 1_000);
    this.endsAt = Math.max(this.endsAt, chart.objects.at(-1)!.end + 600);
    this.verdict = null;
    this.finaleAt = Infinity;
    if (!practice) {
      this.finaleAt =
        chart.objects.reduce((end, { end: at }) => Math.max(end, at), 0) + FINALE_REST;
      this.endsAt = Math.max(this.endsAt, this.finaleAt + FINALE_MS);
    }
    this.paused = false;
    this.countdownAt = 0;
    this.beatIndex = 0;
    this.missAt = this.hitAt = this.jumpAt = this.judgeAt = this.rollAt = this.recordAt = -1e9;
    this.toBeat = best;
    this.sprites?.prepare();
    this.paintSong();
    this.ink.clearRect(0, 0, this.overlay.width, this.overlay.height);
    // [cheesecake] the first note gets two seconds on screen, whatever the song's own intro
    const first = chart.objects[0]!.time;
    const silence = Math.max(chart.audioLeadIn, 2_000 - first, 0);
    this.leadTime = -silence - 150;
    this.sound.stopSong();
    this.sound.stopMenu();
    this.sound.resume();
    this.pending = { warmup: new Warmup(), begin: () => this.sound.play(buffer, silence) };
    this.wake();
  }

  pause(): void {
    if (this.scene !== "play") return;
    if (!this.paused) {
      this.frozenTime = this.timeAt(performance.now());
      this.paused = true;
      this.sound.pause();
    }
    this.countdownAt = 0;
    this.sleep();
    this.draw(performance.now());
  }

  /** Goes on to the results. False while there are still notes to play. */
  skipFinale(): boolean {
    if (this.scene !== "play" || this.paused || this.verdict === null) return false;
    this.endsAt = 0;
    return true;
  }

  /** Stops the menus and their music while the game is out of sight. */
  hide(hidden: boolean): void {
    if (this.scene === "play") return;
    if (hidden) {
      this.sleep();
      this.sound.pause();
    } else {
      this.sound.resume();
      if (!this.resting) this.wake();
    }
  }

  /** Counts 3, 2, 1 and only then lets the clock run again. */
  resume(): void {
    if (!this.paused || this.countdownAt !== 0) return;
    this.countdownAt = performance.now();
    this.wake();
  }

  showVolume(percent: number): void {
    this.toast = this.sprites?.text(this.labels.volume(percent), 14) ?? null;
    this.toastAt = performance.now();
  }

  setDrum(fit: DrumFit | null): void {
    this.drum = fit;
    this.touching = new Set();
  }

  /** Every finger that is on the touchpad or phone right now. Only landing hits the drum. */
  pads(touches: readonly DesktopTrackpadTouch[], pad: PadSize, at: number): void {
    const before = this.touching;
    this.touching = new Set(touches.map(([id]) => id));
    if (!this.drum || !this.play) return;
    for (const [id, x, y] of touches) {
      if (before.has(id)) continue;
      if (this.practice && !this.paused && !this.pending) {
        this.taps.push({ time: this.sound.time(at) });
      }
      const kind = kindAt(x, y, this.drum, pad);
      const together = at - this.tappedAt[kind] <= TOGETHER_MS;
      this.tappedAt[kind] = at;
      if (!together) this.press(kind, at, this.drum.late);
    }
  }

  press(kind: NoteKind, at: number, late = 0): void {
    const now = performance.now();
    this.keyAt[kind] = now;
    // [cheesecake] in a song the drum and lane light up; a change to the page per press costs frames
    if (this.scene !== "play") this.hooks.pressed(kind);
    if (this.scene !== "play" || this.paused || !this.play) return;
    this.hitAt = now;
    this.hitKind = kind;
    if (this.pending) return this.sound.hit(kind);
    const time = this.sound.time(at) - late;
    // notes that got away count first, so a drop below the mark can be won back aloud
    advance(this.play, time, this.missed);
    const before = this.play.gauge;
    const hit = press(this.play, kind, time, this.missed);
    const object = hit && this.play.chart.objects[hit.index]!;
    this.sound.hit(object?.big && hit?.result !== "bad" ? `big-${kind}` : kind);
    if (!hit || !object) return;
    this.hooks.hit(hit.result);
    this.checkRecord(now);
    const { gauge } = this.play;
    if (before < 100 && gauge >= 100) this.sound.cheer("full");
    else if (before < CLEAR_GAUGE && gauge >= CLEAR_GAUGE) this.sound.cheer("clear");
    const { sprites } = this;
    if (hit.result === "good" || hit.result === "ok") {
      this.gone[hit.index] = 1;
      this.judged(hit.result, now);
      this.comboAt = now;
      this.fly(now, this.head(object));
      this.spark(now, hit.result === "good" ? sprites?.goodBurst : sprites?.okBurst);
      const { combo } = this.play;
      if (combo === 10 || combo === 50 || (combo > 0 && combo % 100 === 0)) {
        this.jumpAt = now;
        this.bubbleAt = now;
        this.sound.cheer("combo");
        this.bubble = sprites?.text(this.labels.combo(combo), 15, "#ffd23f") ?? null;
      }
    } else if (hit.result === "bad") {
      this.gone[hit.index] = 1;
      this.judged("bad", now);
      this.missAt = now;
    } else {
      this.rollCount = this.play.hits;
      this.rollAt = now;
      if (hit.result === "pop") {
        this.gone[hit.index] = 1;
        this.rollCount = object.hits;
        this.sound.pop();
        this.spark(now, sprites?.goodBurst);
        this.fly(now, sprites?.balloonHead);
      } else if (hit.result === "roll") {
        this.fly(now, sprites?.rollHead);
      } else this.rollCount = object.hits - this.play.hits;
    }
  }

  private checkRecord(now: number): void {
    if (this.toBeat === 0 || this.play!.score <= this.toBeat) return;
    this.toBeat = 0;
    this.recordAt = this.jumpAt = now;
    this.record = this.sprites?.text(`* ${this.labels.record} *`, 20, "#ffd23f") ?? null;
    this.sound.cheer("full");
  }

  private readonly missed = () => {
    const now = performance.now();
    this.judged("bad", now);
    this.missAt = now;
  };

  private judged(kind: "good" | "ok" | "bad", now: number): void {
    this.judgeKind = kind;
    this.judgeAt = now;
  }

  private head(object: ChartObject): HTMLCanvasElement | undefined {
    const sprites = this.sprites;
    if (!sprites) return undefined;
    return object.kind === "don"
      ? object.big
        ? sprites.bigDon
        : sprites.don
      : object.big
        ? sprites.bigKa
        : sprites.ka;
  }

  private fly(now: number, sprite: HTMLCanvasElement | undefined): void {
    if (this.theme.reducedMotion || !sprite) return;
    const slot = this.flights[this.flightNext]!;
    this.flightNext = (this.flightNext + 1) % this.flights.length;
    slot.at = now;
    slot.sprite = sprite;
  }

  private spark(now: number, frames: ReadonlyArray<HTMLCanvasElement> | undefined): void {
    if (this.theme.reducedMotion || !frames) return;
    const slot = this.bursts[this.burstNext]!;
    this.burstNext = (this.burstNext + 1) % this.bursts.length;
    slot.at = now;
    slot.frames = frames;
  }

  private readonly frame = (now: number) => {
    if (this.scene === "play") {
      this.raf = requestAnimationFrame(this.frame);
      if (now - this.drawnAt < PLAY_GAP) return;
    } else {
      this.raf = 0;
      this.timer = window.setTimeout(this.wake, MENU_REST);
    }
    this.drawnAt = now;
    this.draw(now);
  };

  private sleep(): void {
    window.clearTimeout(this.timer);
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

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

  /** Beats since the song's first tempo point, following tempo changes. */
  private songBeat(time: number): number {
    const beats = this.chart!.beats;
    while (this.beatIndex < beats.length - 1 && beats[this.beatIndex + 1]!.time <= time) {
      this.beatIndex += 1;
    }
    const point = beats[this.beatIndex]!;
    return (time - point.time) / point.length;
  }

  private draw(now: number): void {
    const { layout, sprites, context } = this;
    if (!layout || !sprites || this.resting) return;
    if (this.scene !== "play" || !this.play || !this.backdrop) {
      this.drawMascotOnly(layout, sprites, now);
      return;
    }
    const play = this.play;
    const time = this.songTime(now);
    if (!this.paused) {
      advance(play, time - Math.max(0, this.drum?.late ?? 0), this.missed);
      if (time >= this.endsAt) {
        this.scene = "results";
        const { practice, taps } = this;
        this.practice = null;
        if (practice) practice.done(summarize(play), taps);
        else this.hooks.finished(summarize(play));
        return;
      }
      if (this.verdict === null && time >= this.finaleAt) {
        this.verdict = verdictOf(summarize(play));
        if (this.verdict === "fail") this.sound.sigh();
        else this.sound.cheer(this.verdict);
      }
    }
    const beat = this.songBeat(time);
    const spans = this.chart!.gogo;
    this.gogo = false;
    for (let i = 0; i < spans.length; i += 1) {
      if (time >= spans[i]!.start && time < spans[i]!.end) this.gogo = true;
    }
    const still = this.theme.reducedMotion;
    const { lane, k, dpr } = layout;
    const { ink } = this;

    context.clearRect(0, 0, layout.width, layout.height);
    context.drawImage(this.backdrop.art, 0, 0);
    ink.clearRect(0, 0, layout.inkWidth, layout.inkHeight);
    for (let i = 0; i < this.backdrop.lettering.length; i += 1) {
      const line = this.backdrop.lettering[i]!;
      ink.drawImage(line[0], line[1], line[2]);
    }
    this.drawUnder(layout, sprites, now, beat);

    context.save();
    context.beginPath();
    context.rect(
      lane.x + layout.drum,
      lane.y - layout.big,
      lane.w - layout.drum,
      lane.h + layout.big * 2,
    );
    context.clip();
    if (this.gogo) {
      context.fillStyle = "rgba(255,92,30,0.24)";
      context.fillRect(lane.x, lane.y, lane.w, lane.h);
    }
    if (!still) {
      for (let i = 0; i < 2; i += 1) {
        const age = now - this.keyAt[i === 0 ? "don" : "ka"];
        if (age >= 120) continue;
        context.globalAlpha = 0.34 * (1 - age / 120);
        context.fillStyle = i === 0 ? "#ff5133" : "#3cc0ff";
        context.fillRect(lane.x, lane.y, lane.w, lane.h);
        context.globalAlpha = 1;
      }
      if (this.gogo) {
        const flame = sprites.flames[Math.floor(now / 90) % sprites.flames.length]!;
        context.drawImage(
          flame,
          layout.ringX - (flame.width >> 1),
          layout.centerY + (layout.big >> 1) - flame.height + Math.round(6 * k),
        );
      }
    }
    context.drawImage(
      sprites.ring,
      layout.ringX - (sprites.ring.width >> 1),
      layout.centerY - (sprites.ring.height >> 1),
    );
    if (!still) {
      for (let i = 0; i < 2; i += 1) {
        const age = now - this.keyAt[i === 0 ? "don" : "ka"];
        if (age >= 90) continue;
        const flash = sprites.flash[i]!;
        context.globalAlpha = 0.7 * (1 - age / 90);
        context.drawImage(
          flash,
          layout.ringX - (flash.width >> 1),
          layout.centerY - (flash.height >> 1),
        );
        context.globalAlpha = 1;
      }
    }
    this.drawNotes(layout, sprites, time, beat);
    context.restore();

    this.drawDrum(layout, sprites, now);
    this.drawGauge(layout, sprites, now);
    this.drawEffects(layout, sprites, now);
    this.drawMascot(layout, sprites, now, beat);
    if (this.verdict) {
      drawFinale(context, sprites.finale(this.verdict), time - this.finaleAt, beat, still);
    }
    this.drawNumber(sprites.score, play.score, layout.inkWidth - CORNER * dpr, 6 * dpr, 1, 7);
    const done = Math.min(1, Math.max(0, time / this.endsAt));
    const bar = sprites.progress[1];
    const width = Math.round(bar.width * done);
    if (width > 0) {
      const x = layout.under.x + Math.round(10 * k);
      const y = layout.height - Math.round(14 * k);
      context.drawImage(bar, 0, 0, width, bar.height, x, y, width, bar.height);
    }
    if (this.countdownAt !== 0) {
      const digit =
        sprites.countdown[
          Math.max(0, Math.min(2, Math.floor((now - this.countdownAt) / COUNT_STEP)))
        ]!;
      context.drawImage(
        digit,
        lane.x + ((lane.w - digit.width) >> 1),
        layout.centerY - (digit.height >> 1),
      );
    } else if (this.pending) {
      const { ready } = sprites;
      const x = (lane.x + layout.drum + lane.w) * layout.f;
      ink.drawImage(ready, (x - ready.width) / 2, layout.centerY * layout.f - ready.height / 2);
      // [cheesecake] after the frame: a cleared canvas forgets what was drawn before
      handOver(context, sprites);
      handOver(ink, sprites);
      sprites.prepared((picture) => handOver(context, picture));
    }
  }

  /** A number in block digits on the lettering layer, right edge at `right`. */
  private drawNumber(
    digits: ReadonlyArray<HTMLCanvasElement>,
    value: number,
    right: number,
    top: number,
    scale: number,
    pad = 1,
  ): void {
    let rest = Math.floor(value);
    let x = right;
    for (let i = 0; i < pad || rest > 0; i += 1) {
      const sprite = digits[rest % 10]!;
      const width = Math.round(sprite.width * scale);
      x -= width + 1;
      this.ink.drawImage(sprite, x, top, width, Math.round(sprite.height * scale));
      rest = Math.floor(rest / 10);
    }
  }

  private noteX(layout: Layout, object: ChartObject, at: number, time: number): number {
    const span = layout.lane.x + layout.lane.w - layout.ringX;
    return Math.round(layout.ringX + ((at - time) * object.scroll * span) / layout.crossing);
  }

  private drawNotes(layout: Layout, sprites: Sprites, time: number, beat: number): void {
    const { context, ink } = this;
    const chart = this.chart!;
    const { objects, bars } = chart;
    const { lane, ringX, centerY, big } = layout;
    const right = lane.x + lane.w + big;
    const span = right - ringX;
    for (let i = 0; i < bars.length; i += 1) {
      const bar = bars[i]!;
      const ahead = bar.time - time;
      if (ahead < -1_000 || ahead > HORIZON_MS) continue;
      const x = Math.round(
        ringX + (ahead * bar.scroll * (lane.x + lane.w - ringX)) / layout.crossing,
      );
      if (x < lane.x || x > right) continue;
      context.drawImage(sprites.bar, x, lane.y);
    }
    // beat ticks under the lane run at the speed of the next note
    const next = objects[Math.min(this.play!.index, objects.length - 1)]!;
    const step =
      (next.scroll * (lane.x + lane.w - ringX) * chart.beats[this.beatIndex]!.length) /
      layout.crossing;
    if (step > 8) {
      let x = ringX + (1 - (beat - Math.floor(beat))) * step;
      for (let i = 0; i < 64 && x < ringX + span; i += 1, x += step) {
        context.drawImage(sprites.tick, Math.round(x), lane.y);
      }
    }

    let count = 0;
    for (let i = Math.max(0, this.play!.index - 48); i < objects.length; i += 1) {
      const object = objects[i]!;
      if (object.time - time > HORIZON_MS) break;
      if (this.gone[i] === 0 && count < this.visible.length) this.visible[count++] = i;
    }
    // later notes first, so the one due next lies on top
    for (let slot = count - 1; slot >= 0; slot -= 1) {
      const index = this.visible[slot]!;
      const object = objects[index]!;
      let x = this.noteX(layout, object, object.time, time);
      let tail = x;
      if (object.type === "roll") tail = this.noteX(layout, object, object.end, time);
      if (object.type === "balloon" && time > object.time) {
        x = time <= object.end ? ringX : this.noteX(layout, object, object.end, time);
        tail = x;
      }
      if (x - big > right || tail + big < lane.x) continue;
      if (object.type === "roll") {
        const { body, end } = sprites.rollBody[object.big ? 1 : 0]!;
        const length = Math.min(body.width, Math.max(0, tail - x));
        const from = Math.max(x, tail - length);
        const top = centerY - (body.height >> 1);
        if (length > 0)
          context.drawImage(body, 0, 0, length, body.height, from, top, length, body.height);
        context.drawImage(end, tail - (end.width >> 1), top);
      }
      const set =
        object.type === "roll"
          ? object.big
            ? sprites.bigRollHead
            : sprites.rollHead
          : object.type === "balloon"
            ? sprites.balloonHead
            : null;
      const head = set ?? this.head(object)!;
      if (object.type === "balloon") {
        const inflated =
          time > object.time && this.play!.index === index ? this.play!.hits / object.hits : 0;
        const balloon = sprites.balloon[Math.min(4, Math.floor(inflated * 5))]!;
        context.drawImage(balloon, x + (head.width >> 2), centerY - (balloon.height >> 1));
      }
      context.drawImage(head, x - (head.width >> 1), centerY - (head.height >> 1));
      if (object.type === "balloon") {
        const left = object.hits - (this.play!.index === index ? this.play!.hits : 0);
        const digits = sprites.combo;
        const right = (x + head.width) * layout.f + digits[0]!.width;
        this.drawNumber(digits, left, right, centerY * layout.f - (digits[0]!.height >> 1), 1);
      } else {
        const name =
          object.type === "roll"
            ? sprites.rollLabel
            : object.big
              ? object.kind === "don"
                ? sprites.names.bigDon
                : sprites.names.bigKa
              : sprites.names[object.kind];
        // past the ring, or not fully in yet, the label would hang outside the lane
        if (
          x >= ringX - (big >> 1) &&
          x * layout.f + (name.width >> 1) <= (lane.x + lane.w) * layout.f
        )
          ink.drawImage(
            name,
            x * layout.f - (name.width >> 1),
            layout.labelY * layout.f - (name.height >> 1),
          );
      }
    }
  }

  private drawDrum(layout: Layout, sprites: Sprites, now: number): void {
    const { context } = this;
    const { lane, f } = layout;
    const inset = Math.round(2 * layout.k);
    const donLit = now - this.keyAt.don < 100;
    const sprite = sprites.drum[donLit ? 1 : now - this.keyAt.ka < 100 ? 2 : 0]!;
    context.drawImage(sprite, lane.x + inset, lane.y + ((lane.h - sprite.height) >> 1));
    const { combo } = this.play!;
    if (combo < 2) return;
    const age = now - this.comboAt;
    const scale = !this.theme.reducedMotion && age < 120 ? 1.35 - (age / 120) * 0.35 : 1;
    const digits = combo >= 50 ? sprites.bigCombo : sprites.combo;
    const places = combo >= 1000 ? 4 : combo >= 100 ? 3 : combo >= 10 ? 2 : 1;
    const width = places * (digits[0]!.width * scale + 1);
    this.drawNumber(
      digits,
      combo,
      Math.round((lane.x + inset + sprite.width / 2) * f + width / 2),
      Math.round(layout.centerY * f - (digits[0]!.height * scale) / 2),
      scale,
    );
  }

  private drawGauge(layout: Layout, sprites: Sprites, now: number): void {
    const { context } = this;
    const { gauge } = layout;
    const { segment } = sprites;
    const value = this.play!.gauge;
    const filled = Math.floor(value / 2) * segment;
    if (filled > 0) {
      const step = this.theme.reducedMotion ? 0 : Math.floor(now / 70) % 10;
      context.drawImage(
        value >= 100 ? sprites.rainbow(step) : sprites.gaugeFull,
        0,
        0,
        filled,
        gauge.h,
        gauge.x,
        gauge.y,
        filled,
        gauge.h,
      );
    }
    const cleared = value >= CLEAR_GAUGE;
    if (cleared && !this.theme.reducedMotion) {
      const x = Math.floor((now / 3) % (filled + segment * 12));
      const width = Math.min(sprites.glint.width, filled - x);
      if (width > 0) {
        context.globalAlpha = 0.55;
        context.drawImage(
          sprites.glint,
          0,
          0,
          width,
          gauge.h,
          gauge.x + x,
          gauge.y,
          width,
          gauge.h,
        );
        context.globalAlpha = 1;
      }
    }
    const orb = sprites.orb[cleared ? 1 : 0]!;
    context.drawImage(orb, gauge.x + segment * 50 + 2, gauge.y + ((gauge.h - orb.height) >> 1));
  }

  private drawEffects(layout: Layout, sprites: Sprites, now: number): void {
    const { context, ink } = this;
    const { dpr, k, f, ringX, centerY, lane, gauge } = layout;
    for (let i = 0; i < this.bursts.length; i += 1) {
      const burst = this.bursts[i]!;
      const frame = Math.floor((now - burst.at) / 45);
      if (frame < 0 || frame >= burst.frames.length) continue;
      const sprite = burst.frames[frame]!;
      context.drawImage(sprite, ringX - (sprite.width >> 1), centerY - (sprite.height >> 1));
    }
    const targetX = gauge.x + sprites.segment * 50;
    const targetY = gauge.y + (gauge.h >> 1);
    for (let i = 0; i < this.flights.length; i += 1) {
      const flight = this.flights[i]!;
      const t = (now - flight.at) / 420;
      if (t < 0 || t >= 1 || !flight.sprite) continue;
      // a quadratic arc from the ring up and over to the orb
      const keep = 1 - t;
      const controlY = targetY - 46 * k;
      const x =
        keep * keep * ringX + 2 * keep * t * (ringX + (targetX - ringX) * 0.4) + t * t * targetX;
      const y = keep * keep * centerY + 2 * keep * t * controlY + t * t * targetY;
      const size = Math.round(flight.sprite.width * (1 - t * 0.45));
      context.drawImage(
        flight.sprite,
        Math.round(x - size / 2),
        Math.round(y - size / 2),
        size,
        size,
      );
    }
    const age = now - this.judgeAt;
    if (age < 420) {
      const word = sprites.judge[this.judgeKind];
      const rise = this.theme.reducedMotion ? 0 : Math.round(Math.min(1, age / 140) * 10 * dpr);
      ink.globalAlpha = age < 260 ? 1 : 1 - (age - 260) / 160;
      ink.drawImage(word, ringX * f - (word.width >> 1), lane.y * f - (word.height >> 3) - rise);
      ink.globalAlpha = 1;
    }
    if (now - this.rollAt < 700 && this.rollCount > 0) {
      const x = (ringX + (layout.big >> 1)) * f;
      const y = Math.max(0, lane.y * f - sprites.bubble.height - 4 * dpr);
      ink.drawImage(sprites.bubble, x, y);
      const right = x + Math.round(sprites.bubble.width * 0.68);
      this.drawNumber(sprites.combo, this.rollCount, right, y + 10 * dpr, 1);
    }
    if (this.bubble && now - this.bubbleAt < 1_500) {
      const y = Math.max(36 * dpr, layout.mascot.y * f - this.bubble.height);
      ink.drawImage(this.bubble, layout.mascot.x * f + 4 * dpr, y);
    }
    const since = now - this.recordAt;
    if (this.record && since < RECORD_MS) {
      const { width, height } = this.record;
      const still = this.theme.reducedMotion;
      // jumps out of the score, settles, and fades
      const size = still
        ? 1
        : since < 110
          ? 0.4 + (since / 110) * 0.9
          : since < 240
            ? 1.3 - ((since - 110) / 130) * 0.3
            : 1;
      ink.globalAlpha = Math.min(1, (RECORD_MS - since) / 300);
      ink.drawImage(
        this.record,
        layout.inkWidth - CORNER * dpr - width / 2 - (width * size) / 2,
        32 * dpr + (height * (1 - size)) / 2,
        width * size,
        height * size,
      );
      ink.globalAlpha = 1;
    }
    if (this.toast && now - this.toastAt < 900) {
      const x = (lane.x + lane.w) * f - this.toast.width;
      ink.drawImage(this.toast, x, (lane.y + lane.h) * f + 24 * dpr);
    }
  }

  private drawUnder(layout: Layout, sprites: Sprites, now: number, beat: number): void {
    const { context } = this;
    const { under, k } = layout;
    if (under.h < 24 * k) return;
    const still = this.theme.reducedMotion;
    const slide = still ? 0 : Math.round(((now / 40) % 64) * k);
    const tall = under.h - Math.round(18 * k);
    context.drawImage(sprites.drift, slide, 0, under.w, tall, under.x, under.y, under.w, tall);
    if (sprites.dancers.length === 0) return;
    // dancers join as the gauge fills
    const count = 1 + Math.floor(this.play!.gauge / 20);
    const moves = this.theme.sheets.dancer ?? { frames: 2, beats: 2, ms: 0 };
    const dance = still ? 0 : frameAt(moves, beat);
    const hop = still ? 0 : Math.round(Math.abs(Math.sin(beat * Math.PI)) * 6 * k);
    for (let i = 0; i < count; i += 1) {
      const set = sprites.dancers[i % sprites.dancers.length]!;
      const sprite = set[(dance + i) % set.length]!;
      // fill from the middle outwards
      const offset = (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2);
      const x = under.x + Math.round(under.w / 2 + offset * under.w * 0.15) - (sprite.width >> 1);
      context.drawImage(sprite, x, under.y + under.h - Math.round(16 * k) - sprite.height - hop);
    }
  }

  private pose(now: number, beat: number): PoseName {
    const still = this.theme.reducedMotion;
    const spin = now - this.jumpAt;
    if (!still && spin >= 0 && spin < SPIN_MS && this.scene === "play") {
      const step = Math.floor((spin / SPIN_MS) * 6);
      return step === 0 ? "stretch" : (`spin${step as 1 | 2 | 3 | 4 | 5}` satisfies PoseName);
    }
    const half = !still && (Math.floor(beat) & 1) === 1;
    if (this.scene === "results" || this.verdict) {
      if (this.verdict ? this.verdict === "fail" : !this.cleared) return "fail";
      return half ? "clearB" : "clearA";
    }
    if (now - this.hitAt < 130) return this.hitKind === "don" ? "hitLeft" : "hitRight";
    if (now - this.missAt < 900) return !still && Math.floor(now / 300) % 2 === 0 ? "sadB" : "sadA";
    if (this.gogo) return half ? "cheerB" : "cheerA";
    if (this.scene === "menu" && now - this.talkAt < 1_300) {
      return !still && Math.floor(now / 140) % 2 === 0 ? "idle" : "talk";
    }
    if (still) return "idle";
    const phase = beat - Math.floor(beat);
    if (((beat % 8) + 8) % 8 > 5 && ((beat % 8) + 8) % 8 < 5.25) return "blink";
    return phase < 0.18 ? "squash" : phase < 0.62 ? "idle" : "stretch";
  }

  /** What the mascot is doing, and the time its sheet runs on. */
  private act(now: number, beat: number): readonly [SheetName, number] {
    const { sheets } = this.theme;
    const spin = now - this.jumpAt;
    if (this.scene === "play" && spin >= 0 && spin < (sheets.jump?.ms ?? 0)) return ["jump", spin];
    if (this.verdict) return [this.verdict === "fail" ? "fail" : "clear", beat];
    if (this.scene === "results") return [this.cleared ? "clear" : "fail", beat];
    const hit = this.hitKind === "don" ? "hit-red" : "hit-blue";
    const struck = now - this.hitAt;
    if (struck >= 0 && struck < (sheets[hit]?.ms ?? 0)) return [hit, struck];
    if (now - this.missAt < 900) return ["miss", beat];
    if ((this.play?.combo ?? 0) >= (sheets.combo?.from ?? Infinity)) return ["combo", beat];
    if (this.scene === "menu" && now - this.talkAt < 1_300) return ["talk", beat];
    return ["idle", beat];
  }

  /** The mascot's picture now: the user's sheet, else their `idle`, else the built-in pose. */
  private look(sprites: Sprites, now: number, beat: number): HTMLCanvasElement {
    const { sheets, reducedMotion } = this.theme;
    const [wanted, time] = this.act(now, beat);
    const name = sheets[wanted] ? wanted : "idle";
    const sheet = sheets[name];
    if (!sheet) return sprites.mascot(this.pose(now, beat));
    return sprites.own(name, reducedMotion ? 0 : frameAt(sheet, name === wanted ? time : beat));
  }

  private lift(now: number, beat: number): number {
    if (this.theme.reducedMotion) return 0;
    // sheets bring their own motion; a single picture still hops
    if ((this.theme.sheets.idle?.frames ?? 1) > 1) return 0;
    const height = this.layout!.mascot.h;
    const spin = now - this.jumpAt;
    if (spin >= 0 && spin < SPIN_MS)
      return Math.round(-Math.sin((Math.PI * spin) / SPIN_MS) * height * 0.24);
    if (now - this.missAt < 900 && this.scene === "play") return 0;
    const phase = beat - Math.floor(beat);
    return Math.round(-Math.abs(Math.sin(Math.PI * phase)) * height * 0.04);
  }

  private drawMascot(layout: Layout, sprites: Sprites, now: number, beat: number): void {
    const sprite = this.look(sprites, now, beat);
    this.context.drawImage(sprite, layout.mascot.x, layout.mascot.y + this.lift(now, beat));
  }

  /** Menus and results: only the mascot moves, so only its corner is drawn again. */
  private drawMascotOnly(layout: Layout, sprites: Sprites, now: number): void {
    const beat = this.sound.menuBeat(now) ?? (now / 1000) * 2;
    const entering = this.theme.reducedMotion ? 1 : Math.min(1, (now - this.introAt) / 800);
    const eased = 1 - (1 - entering) ** 3;
    const x = Math.round(layout.mascot.x - (1 - eased) * (layout.mascot.w + layout.mascot.x));
    const bounce = Math.round(
      Math.abs(Math.sin(entering * Math.PI * 3)) * (1 - entering) * 60 * layout.k,
    );
    const picture = this.look(sprites, now, beat);
    const y = layout.mascot.y + this.lift(now, beat) - bounce;
    if (picture === this.shown && this.drawn === `${x}:${y}`) return;
    this.shown = picture;
    this.drawn = `${x}:${y}`;
    this.context.clearRect(0, 0, layout.width, layout.height);
    this.ink.clearRect(0, 0, layout.inkWidth, layout.inkHeight);
    this.context.drawImage(picture, x, y);
  }

  destroy(): void {
    this.dead = true;
    this.sleep();
    this.sprites = null;
    this.backdrop = null;
    this.layout = null;
    this.play = null;
    this.chart = null;
    this.canvas.width = 0;
    this.overlay.width = 0;
  }
}
