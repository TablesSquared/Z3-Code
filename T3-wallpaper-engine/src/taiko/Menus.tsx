/** The menus beside the mascot: the song wheel, the difficulties, loading, problems and results. */
import { T, useGT } from "gt-react";
import { useLayoutEffect, useRef, type ReactNode, type Ref, type WheelEvent } from "react";

import { Button } from "../../../components/ui/button";
import { INK } from "./art";
import { asciiSprite, cellOf, pixelSprite } from "./ascii";
import { Box } from "./Box";
import { Cover } from "./Cover";
import { activeFilters, levelOf, NO_FILTER, starsOf, useSongFilter } from "./filter";
import { FilterControl, useLevelNames } from "./FilterControl";
import type { Summary } from "./judge";
import type { Difficulty, SongProblem, SongSet } from "./songs";
import { useSaves, type Save, type Saves } from "./saves";
import type { SongGame, TaikoStyle } from "./store";

const WHEEL_ROWS = 9;

/** Steps with the scroll wheel, one per notch. Resting the pointer on a row moves nothing. */
function useWheelSteps(onStep: (step: number) => void) {
  const turned = useRef(0);
  return (event: WheelEvent) => {
    turned.current += event.deltaY;
    if (Math.abs(turned.current) < 40) return;
    onStep(Math.sign(turned.current));
    turned.current = 0;
  };
}

export function Bubble({ children }: { children: ReactNode }) {
  return (
    <p data-taiko-bubble role="status">
      <span aria-hidden>{"<( "}</span>
      {children}
      <span aria-hidden>{" )"}</span>
    </p>
  );
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const stars = (value: number) => "*".repeat(starsOf(value));

export function useProblemText() {
  const gt = useGT();
  return (problem: SongProblem) =>
    ({
      offline: gt`Cannot reach osu.direct. Check the connection.`,
      busy: gt`Too many requests. Wait a few seconds, then try again.`,
      broken: gt`That song could not be read. Try another one.`,
      large: gt`That song is too large. The limit is 60 MB and 15 minutes.`,
      server: gt`osu.direct has a problem right now. Try again in a minute.`,
      missing: gt`osu.direct lists this song but could not get its file. Pick another one.`,
    })[problem];
}

/** Gold for a full combo, silver for a clear, a dash for a track that was only played. */
function Crown({ saves }: { saves: readonly Save[] }) {
  const gt = useGT();
  if (saves.length === 0) return <span />;
  const kind = saves.some(({ fullCombo }) => fullCombo)
    ? "full"
    : saves.some(({ cleared }) => cleared)
      ? "clear"
      : "played";
  const names = { full: gt`Full combo`, clear: gt`Cleared`, played: gt`Played, not cleared` };
  return (
    <span data-taiko-crown={kind} role="img" aria-label={names[kind]}>
      {kind === "played" ? " - " : "\\W/"}
    </span>
  );
}

const savesOf = (set: SongSet, saves: Saves): readonly Save[] =>
  set.difficulties.flatMap(({ id }) => saves[id] ?? []);

function Progress({ set }: { set: SongSet }) {
  const gt = useGT();
  const done = useSaves((state) => savesOf(set, state.saves).filter((save) => save.cleared).length);
  const best = useSaves((state) =>
    Math.max(0, ...savesOf(set, state.saves).map((save) => save.score)),
  );
  if (best === 0) return <span />;
  return (
    <span>
      {gt`Cleared ${{ done }} of ${{ all: set.difficulties.length }} · best ${{ score: best }}`}
    </span>
  );
}

export function SongWheel({
  inputRef,
  query,
  sets,
  checked,
  problem,
  highlight,
  onQuery,
  onStep,
  onChoose,
  onRetry,
}: {
  inputRef: Ref<HTMLInputElement>;
  query: string;
  sets: ReadonlyArray<SongSet> | null;
  /** How many songs were looked through so far, while more are coming. */
  checked: number | null;
  problem: SongProblem | null;
  highlight: number;
  onQuery: (query: string) => void;
  onStep: (step: number) => void;
  onChoose: (set: SongSet) => void;
  onRetry: () => void;
}) {
  const gt = useGT();
  const problemText = useProblemText();
  const turn = useWheelSteps(onStep);
  const saves = useSaves((state) => state.saves);
  const filtered = useSongFilter((filter) => activeFilters(filter) > 0);
  const easiest = useSongFilter((filter) => filter.order === "easiest");
  // the highlight sits mid-wheel, except near the ends so the wheel stays full
  const start = Math.max(0, Math.min(highlight - 4, (sets?.length ?? 0) - WHEEL_ROWS));
  return (
    <>
      <div className="flex items-center gap-2">
        <span aria-hidden>{">"}</span>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded
          aria-controls="taiko-songs"
          aria-activedescendant={sets?.[highlight] ? `taiko-song-${sets[highlight].id}` : undefined}
          aria-label={gt`Song name`}
          placeholder={gt`Type a song name`}
          autoComplete="off"
          spellCheck={false}
          maxLength={100}
          value={query}
          onChange={(event) => onQuery(event.currentTarget.value)}
          data-taiko-search
        />
        <FilterControl />
      </div>
      {problem !== null ? (
        <Box className="m-auto">
          <p role="alert">{problemText(problem)}</p>
          <Button size="xs" variant="outline" onClick={onRetry}>
            <T>Try again</T>
          </Button>
        </Box>
      ) : sets === null || sets.length === 0 ? (
        <div role="status" className="m-auto flex flex-col items-center gap-2">
          {sets === null ? (
            <T>Looking...</T>
          ) : checked !== null ? (
            gt`Looking... ${{ count: checked }} songs checked`
          ) : filtered ? (
            <>
              <T>No song fits the filters.</T>
              <Button
                size="xs"
                variant="outline"
                onClick={() => useSongFilter.setState({ ...NO_FILTER })}
              >
                <T>Clear all</T>
              </Button>
            </>
          ) : (
            <T>No song found. Try other words.</T>
          )}
        </div>
      ) : (
        <div data-taiko-songs>
          <Cover url={sets[highlight]?.cover ?? null} />
          <div
            id="taiko-songs"
            role="listbox"
            aria-label={gt`Songs`}
            data-taiko-wheel
            onWheel={turn}
          >
            {sets.slice(start, start + WHEEL_ROWS).map((set, row) => {
              const index = start + row;
              const shown = set.difficulties.at(easiest ? 0 : -1)!;
              return (
                <div
                  key={set.id}
                  id={`taiko-song-${set.id}`}
                  role="option"
                  aria-selected={index === highlight}
                  data-taiko-song
                  // keeps the search field focused
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => onChoose(set)}
                >
                  <span aria-hidden>{index === highlight ? "=>" : "  "}</span>
                  <span className="min-w-0 truncate">
                    <b>{set.title}</b>
                    <small> / {set.artist}</small>
                  </span>
                  <span>
                    {set.ranked ? null : (
                      <small>
                        <T>unranked</T>{" "}
                      </small>
                    )}
                    <span data-tone={levelOf(shown.stars)}>{stars(shown.stars)}</span>
                  </span>
                  <Crown saves={savesOf(set, saves)} />
                  <span>{clock(shown.seconds)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p data-taiko-credit>
        {sets?.[highlight] ? <Progress set={sets[highlight]} /> : <span />}
        <span>
          {sets?.[highlight] ? gt`chart by ${{ name: sets[highlight].mapper }} · osu!` : "osu!"}
        </span>
      </p>
    </>
  );
}

export interface PauseChoice {
  readonly label: string;
  readonly act: () => void;
}

export function PauseMenu({
  choices,
  highlight,
  onHighlight,
}: {
  choices: readonly PauseChoice[];
  highlight: number;
  onHighlight: (index: number) => void;
}) {
  const gt = useGT();
  return (
    <div data-taiko-paused role="menu" aria-label={gt`Paused`}>
      <Box>
        <p>
          <T>Paused</T>
        </p>
        {choices.map(({ label, act }, index) => (
          <button
            key={label}
            type="button"
            role="menuitem"
            data-taiko-choice
            data-chosen={index === highlight || undefined}
            onPointerMove={() => onHighlight(index)}
            onFocus={() => onHighlight(index)}
            onClick={act}
          >
            <span aria-hidden>{index === highlight ? "> " : "  "}</span>
            {label}
          </button>
        ))}
      </Box>
    </div>
  );
}

export function Levels({
  set,
  highlight,
  onHighlight,
  onStep,
  onChoose,
  onBack,
}: {
  set: SongSet;
  highlight: number;
  onHighlight: (index: number) => void;
  onStep: (step: number) => void;
  onChoose: (index: number) => void;
  onBack: () => void;
}) {
  const gt = useGT();
  const turn = useWheelSteps(onStep);
  const saves = useSaves((state) => state.saves);
  const names = useLevelNames();
  return (
    <>
      <p className="truncate">
        <b>{set.title}</b>
        <small> / {set.artist}</small>
      </p>
      <div role="group" aria-label={gt`Difficulty`} data-taiko-levels onWheel={turn}>
        {set.difficulties.map((difficulty, index) =>
          Math.abs(index - highlight) > 3 ? null : (
            <LevelCard
              key={difficulty.id}
              difficulty={difficulty}
              name={names[levelOf(difficulty.stars)]}
              save={saves[difficulty.id]}
              chosen={index === highlight}
              onHighlight={() => onHighlight(index)}
              onChoose={() => onChoose(index)}
            />
          ),
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button size="xs" variant="ghost" onClick={onBack}>
          <T>Back to songs</T>
        </Button>
        <p data-taiko-credit>{gt`chart by ${{ name: set.mapper }} · osu!`}</p>
      </div>
    </>
  );
}

function LevelCard({
  difficulty,
  name,
  save,
  chosen,
  onHighlight,
  onChoose,
}: {
  difficulty: Difficulty;
  name: string;
  save: Save | undefined;
  chosen: boolean;
  onHighlight: () => void;
  onChoose: () => void;
}) {
  const gt = useGT();
  return (
    <button
      type="button"
      data-taiko-level
      data-tone={levelOf(difficulty.stars)}
      data-chosen={chosen || undefined}
      aria-current={chosen}
      onFocus={onHighlight}
      onClick={onChoose}
    >
      <Box>
        <b>{name}</b>
        <span className="truncate">{difficulty.version}</span>
        <span aria-label={gt`${{ count: difficulty.stars.toFixed(1) }} stars`}>
          {stars(difficulty.stars)}
        </span>
        <small>
          {difficulty.stars.toFixed(1)} · {clock(difficulty.seconds)}
        </small>
        <small>
          {save === undefined ? (
            " "
          ) : (
            <>
              <Crown saves={[save]} /> {save.score}
            </>
          )}
        </small>
      </Box>
    </button>
  );
}

export function Loading({ done }: { done: number | null }) {
  const gt = useGT();
  const filled = done === null ? 0 : Math.round(done * 28);
  return (
    <div className="m-auto text-center">
      <p>
        <T>Getting the song</T>
      </p>
      <div
        role="progressbar"
        aria-label={gt`Download`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={done === null ? undefined : Math.round(done * 100)}
        className="whitespace-pre"
      >
        {`[${"#".repeat(filled)}${".".repeat(28 - filled)}]`}
      </div>
      <p>{done === null ? "..." : done >= 1 ? <T>Unpacking</T> : `${Math.round(done * 100)}%`}</p>
    </div>
  );
}

/** The rank as one huge letter, drawn the way the rest of the game is. */
function RankArt({ rank, style, light }: { rank: string; style: TaikoStyle; light: boolean }) {
  const gt = useGT();
  const canvas = useRef<HTMLCanvasElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- draws into the canvas element
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const dpr = window.devicePixelRatio || 1;
    const paint = (c: CanvasRenderingContext2D) => {
      c.font = "900 112px Arial, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineWidth = 10;
      c.strokeStyle = INK;
      c.strokeText(rank, 50, 56);
      c.fillStyle = rank === "S" || rank === "A" ? "#ffd23f" : "#8fd8f0";
      c.fillText(rank, 50, 56);
    };
    const art =
      style === "blocks"
        ? pixelSprite(36, 40, 100, 110, paint, light ? undefined : "#fff0c0")
        : asciiSprite(96 * dpr, 106 * dpr, cellOf(6 * dpr), 100, 110, paint, {
            light,
            rim: "#fff0c0",
          });
    element.width = art.width;
    element.height = art.height;
    element.getContext("2d")!.drawImage(art, 0, 0);
  }, [rank, style, light]);
  return <canvas ref={canvas} role="img" aria-label={gt`Rank ${{ rank }}`} data-taiko-rank />;
}

export function Results({
  game,
  summary,
  best,
  isNew,
  style,
  light,
  onAgain,
  onBack,
}: {
  game: SongGame;
  summary: Summary;
  best: number;
  isNew: boolean;
  style: TaikoStyle;
  light: boolean;
  onAgain: () => void;
  onBack: () => void;
}) {
  const gt = useGT();
  return (
    <div className="m-auto flex flex-col items-center gap-1">
      <p data-taiko-verdict data-cleared={summary.cleared || undefined}>
        {summary.fullCombo ? (
          <T>== FULL COMBO! ==</T>
        ) : summary.cleared ? (
          <T>== CLEAR! ==</T>
        ) : (
          <T>-- not cleared --</T>
        )}
      </p>
      <div className="flex items-center gap-4">
        <RankArt rank={summary.rank} style={style} light={light} />
        <Box>
          <dl data-taiko-tally>
            <dt>
              <T>GOOD</T>
            </dt>
            <dd>{summary.good}</dd>
            <dt>
              <T>OK</T>
            </dt>
            <dd>{summary.ok}</dd>
            <dt>
              <T>BAD</T>
            </dt>
            <dd>{summary.bad}</dd>
            <dt>
              <T>Best combo</T>
            </dt>
            <dd>{summary.maxCombo}</dd>
            <dt>{game === "taiko" ? <T>Drum roll</T> : <T>Air</T>}</dt>
            <dd>{summary.rolls}</dd>
            <dt>
              <T>Score</T>
            </dt>
            <dd data-taiko-score>{summary.score}</dd>
          </dl>
        </Box>
      </div>
      <p>{isNew ? <T>* NEW BEST *</T> : gt`Best ${{ score: best }}`}</p>
      <div className="flex gap-2">
        <Button size="xs" variant="outline" onClick={onAgain}>
          <T>Play again (Enter)</T>
        </Button>
        <Button size="xs" variant="ghost" onClick={onBack}>
          <T>Back (Esc)</T>
        </Button>
      </div>
    </div>
  );
}
