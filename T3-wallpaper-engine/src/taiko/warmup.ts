/** The moment before a song: everything is handed to the graphics card, and the frames settle. */
const LEAST_MS = 500;
const MOST_MS = 3_000;
const STEADY_FRAMES = 24;
/** A frame this much longer than the shortest one is a stutter. */
const STUTTER = 1.8;
const SLACK_MS = 4;

export class Warmup {
  private readonly from = performance.now();
  private last = 0;
  private shortest = Infinity;
  private steady = 0;

  /** Asked once a frame: may the song start? */
  ready(now: number, soundRuns: boolean): boolean {
    const gap = now - this.last;
    if (this.last > 0 && gap > 0) {
      this.shortest = Math.min(this.shortest, gap);
      this.steady = gap > this.shortest * STUTTER + SLACK_MS ? 0 : this.steady + 1;
    }
    this.last = now;
    const waited = now - this.from;
    if (waited > MOST_MS) return true;
    return soundRuns && waited > LEAST_MS && this.steady >= STEADY_FRAMES;
  }
}

/** Draws every picture once, too small to see: the first real draw of a big one costs a frame. */
export function handOver(context: CanvasRenderingContext2D, pictures: unknown): void {
  if (pictures instanceof HTMLCanvasElement) {
    if (pictures.width > 0 && pictures.height > 0) context.drawImage(pictures, 0, 0, 1, 1);
  } else if (typeof pictures === "object" && pictures !== null) {
    for (const each of Object.values(pictures)) handOver(context, each);
  }
}
