/** Small moving scenes of characters for the waits. Each is a strip of ready frames moved by CSS. */
import type { SongGame } from "./store";

type Frames = readonly string[];

function Strip({ frames, beatMs }: { frames: Frames; beatMs: number }) {
  const lines = frames[0]!.split("\n").length;
  return (
    <span aria-hidden data-taiko-film style={{ height: `${lines}lh` }}>
      <span
        style={{
          animationDuration: `${frames.length * beatMs}ms`,
          animationTimingFunction: `steps(${frames.length})`,
        }}
      >
        {frames.join("\n")}
      </span>
    </span>
  );
}

const SPIN: Frames = ["|", "/", "-", "\\"];

export const Spinner = () => <Strip frames={SPIN} beatMs={110} />;

/** The words, with a wave running through their letters. */
function Wave({ words }: { words: string }) {
  return (
    <p data-taiko-wave>
      <span className="sr-only">{words}</span>
      <span aria-hidden>
        {[...`${words}...`].map((letter, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- letters repeat and never move
          <span key={index} style={{ animationDelay: `${index * 60}ms` }}>
            {letter}
          </span>
        ))}
      </span>
    </p>
  );
}

const WIDE = 31;
const LENS = 7;
const RECORDS = "  .d  o.  b'  d.  .o  'b  d'   ";

/** A lens going over a shelf of small notes; the ones under it are seen large. */
function lensFrames(): Frames {
  const last = WIDE - LENS;
  const there = Array.from({ length: last / 2 + 1 }, (_, index) => index * 2);
  return [...there, ...there.slice(1, -1).toReversed()].map((at) => {
    const seen = RECORDS.slice(at + 1, at + LENS - 1)
      .toUpperCase()
      .replaceAll(/[.']/g, "*");
    const put = (line: string, part: string) =>
      line.slice(0, at) + part + line.slice(at + part.length);
    const blank = " ".repeat(WIDE);
    return [
      put(blank, " .---. "),
      put(RECORDS, `(${seen.slice(0, LENS - 2)})`),
      put(blank, " '---\\ "),
      put(blank, "      \\").slice(0, WIDE),
    ].join("\n");
  });
}

const LANES = 6;
const DEEP = 6;
/** The lane of each step. */
const FALL = [0, 3, 1, 4, 2, 5, 3, 1, 5, 2, 4];

/** Bars coming down the lanes onto the line. */
const fallFrames = (): Frames =>
  FALL.map((_, step) => {
    const rows = Array.from({ length: DEEP }, (__, row) => {
      const lane = FALL[(step - row + FALL.length * 2) % FALL.length]!;
      const cells = Array.from({ length: LANES }, (___, at) => (at === lane ? "====" : "  . "));
      return `|${cells.join("")}|`;
    });
    const hit = FALL[(step - DEEP + FALL.length * 2) % FALL.length]!;
    const line = Array.from({ length: LANES }, (__, at) => (at === hit ? "\\**/" : "----"));
    return [...rows, `+${line.join("")}+`].join("\n");
  });

const ROLL = "(o)   (x)   (o)   (o)   (x)   (x)   ";

/** Notes rolling along the lane into the drum. */
const rollFrames = (): Frames =>
  Array.from({ length: ROLL.length }, (_, step) => {
    const lane = (ROLL + ROLL).slice(step, step + 28);
    const struck = "ox".includes(lane[1]!) && lane[0] === "(";
    return [
      `${struck ? " \\ | / " : " .---. "}.${"-".repeat(27)}`,
      `${struck ? "-( # )-" : " ( O ) "}${lane}`,
      `${struck ? " / | \\ " : " '---' "}'${"-".repeat(27)}`,
    ].join("\n");
  });

const LENS_FRAMES = lensFrames();
const CHART_FRAMES = { chunithm: fallFrames(), taiko: rollFrames() } as const satisfies Record<
  SongGame,
  Frames
>;

/** Looking for songs. */
export const Looking = ({ words }: { words: string }) => (
  <>
    <Strip frames={LENS_FRAMES} beatMs={90} />
    <Wave words={words} />
  </>
);

/** Fetching and reading a chart. */
export const Writing = ({ game, words }: { game: SongGame; words: string }) => (
  <>
    <Strip frames={CHART_FRAMES[game]} beatMs={game === "taiko" ? 60 : 130} />
    <Wave words={words} />
  </>
);
