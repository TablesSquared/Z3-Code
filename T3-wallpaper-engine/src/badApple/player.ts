/**
 * Plays the film into a canvas as text. The sound leads and the picture follows it. Only rows that
 * changed are drawn again, once for each new picture of the film.
 */
import { openMixer, type Mixer } from "../../../sound/mixer";
import { MONO } from "../taiko/ascii";
import type { Film } from "../taiko/songs";
import {
  brightness,
  chapterAt,
  CHAPTERS,
  isSceneCut,
  rowText,
  sessionAt,
  type Grid,
  type Session,
} from "./letters";
import type { FilmStyle } from "./store";

/** Letter height in CSS pixels: fine for pixels, readable for messages. */
const LETTER = { pixels: 5, chats: 9 } as const;
const ROW_HEIGHT = 1.1;
/** Seconds the picture may be off before it jumps instead of catching up. */
const MOST_DRIFT = 0.4;
/** The oldest messages are drawn this faint. */
const OLDEST_ALPHA = 0.55;

export interface Look {
  readonly style: FilmStyle;
  readonly light: boolean;
  readonly color: string;
}

export class FilmPlayer {
  private readonly mixer: Mixer = openMixer();
  private readonly video = document.createElement("video");
  private readonly sound: HTMLMediaElement;
  private readonly urls: string[] = [];
  private readonly out: CanvasRenderingContext2D;
  private readonly small: CanvasRenderingContext2D;
  private grid: Grid = { columns: 0, rows: 0 };
  private cells = new Uint8Array(0);
  private drawn: string[] = [];
  private letterWidth = 1;
  private rowHeight = 1;
  private left = 0;
  private top = 0;
  private from = 0;
  private words = "";
  private sessions: readonly Session[] = [];
  private shown: Session | null = null;
  private size = { width: 0, height: 0, scale: 1 };
  private closed = false;

  constructor(
    film: Film,
    private readonly canvas: HTMLCanvasElement,
    private look: Look,
    private readonly hooks: {
      readonly ended: () => void;
      readonly broken: () => void;
      readonly session: (session: Session) => void;
    },
  ) {
    this.out = canvas.getContext("2d")!;
    this.small = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const url = (blob: Blob) => {
      const made = URL.createObjectURL(blob);
      this.urls.push(made);
      return made;
    };
    this.video.playsInline = true;
    this.video.src = url(film.video);
    this.video.addEventListener("error", hooks.broken);
    this.video.addEventListener("loadedmetadata", () => this.layOut());
    if (film.audio) {
      this.video.muted = true;
      this.sound = document.createElement("audio");
      this.sound.src = url(film.audio);
      this.sound.addEventListener("error", hooks.broken);
    } else this.sound = this.video;
    this.sound.addEventListener("ended", hooks.ended);
    this.mixer.context.createMediaElementSource(this.sound).connect(this.mixer.music);
    this.video.requestVideoFrameCallback(this.frame);
  }

  async play(): Promise<void> {
    if (this.sound.ended) this.sound.currentTime = this.video.currentTime = 0;
    await this.mixer.context.resume();
    await Promise.all([this.sound.play(), this.video.play()]);
  }

  pause(): void {
    this.sound.pause();
    this.video.pause();
  }

  setLook(look: Look): void {
    this.look = look;
    this.layOut();
  }

  setSessions(sessions: readonly Session[]): void {
    this.sessions = sessions;
    this.turnPage();
    if (this.look.style === "chats") this.draw();
  }

  /** Goes on to the conversation of the film's chapter, each older and fainter than the last. */
  private turnPage(): void {
    const chapter = chapterAt(this.sound.currentTime);
    const next = this.sessions[sessionAt(chapter, this.sessions.length)];
    if (!next || next === this.shown) return;
    this.shown = next;
    this.words = next.words;
    this.from = 0;
    this.drawn.fill("");
    this.hooks.session(next);
  }

  resize(width: number, height: number, scale: number): void {
    this.size = { width, height, scale };
    this.layOut();
  }

  destroy(): void {
    this.closed = true;
    this.pause();
    for (const media of new Set([this.video, this.sound])) {
      media.removeAttribute("src");
      media.load();
    }
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.mixer.close();
  }

  private layOut(): void {
    const { width, height, scale } = this.size;
    const { videoWidth, videoHeight } = this.video;
    if (width === 0 || height === 0 || videoWidth === 0) return;
    this.canvas.width = Math.round(width * scale);
    this.canvas.height = Math.round(height * scale);
    const letter = Math.max(5, Math.round(LETTER[this.look.style] * scale));
    this.out.font = `${this.look.style === "pixels" ? "bold " : ""}${letter}px ${MONO}`;
    this.out.textBaseline = "middle";
    this.out.fillStyle = this.look.color;
    this.letterWidth = this.out.measureText("M".repeat(50)).width / 50;
    this.rowHeight = Math.round(letter * ROW_HEIGHT);
    const fit = Math.min(this.canvas.width / videoWidth, this.canvas.height / videoHeight);
    this.grid = {
      columns: Math.max(1, Math.floor((videoWidth * fit) / this.letterWidth)),
      rows: Math.max(1, Math.floor((videoHeight * fit) / this.rowHeight)),
    };
    this.left = Math.round((this.canvas.width - this.grid.columns * this.letterWidth) / 2);
    this.top = Math.round((this.canvas.height - this.grid.rows * this.rowHeight) / 2);
    this.small.canvas.width = this.grid.columns;
    this.small.canvas.height = this.grid.rows;
    this.cells = new Uint8Array(this.grid.columns * this.grid.rows);
    this.drawn = Array.from({ length: this.grid.rows }, () => "");
    this.draw();
  }

  private readonly frame = (_now: number, { mediaTime }: { readonly mediaTime: number }): void => {
    if (this.closed) return;
    this.video.requestVideoFrameCallback(this.frame);
    if (this.sound !== this.video && !this.sound.paused) {
      const behind = this.sound.currentTime - mediaTime;
      if (Math.abs(behind) > MOST_DRIFT) this.video.currentTime = this.sound.currentTime;
      else this.video.playbackRate = 1 + behind * 0.5;
    }
    this.turnPage();
    this.draw();
  };

  private draw(): void {
    const { columns, rows } = this.grid;
    if (columns === 0 || this.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    this.small.drawImage(this.video, 0, 0, columns, rows);
    const { data } = this.small.getImageData(0, 0, columns, rows);
    const flipped = brightness(data, this.look.light, this.cells);
    // [cheesecake] each new scene shows the next page of messages
    if (isSceneCut(flipped)) this.from += this.cells.length;
    const chats = this.look.style === "chats";
    if (chats && this.words === "") return;
    const age = chapterAt(this.sound.currentTime) / (CHAPTERS.length - 1);
    this.out.globalAlpha = chats ? 1 - age * (1 - OLDEST_ALPHA) : 1;
    for (let row = 0; row < rows; row++) {
      const line = rowText(row, this.cells, this.grid, this.look.style, this.words, this.from);
      if (line === this.drawn[row]) continue;
      this.drawn[row] = line;
      const y = this.top + row * this.rowHeight;
      this.out.clearRect(0, y, this.canvas.width, this.rowHeight);
      this.out.fillText(line, this.left, y + this.rowHeight / 2);
    }
  }
}
