/** The menus beside the mascot: the song wheel, the difficulties, loading, problems and results. */
import { T, useGT } from "gt-react";
import { useLayoutEffect, useRef, type ReactNode, type Ref, type WheelEvent } from "react";

import { Button } from "../../../components/ui/button";
import { isMacPlatform } from "../../../lib/utils";
import { INK } from "./art";
import { asciiSprite, cellOf, pixelSprite } from "./ascii";
import { Box } from "./Box";
import { Cover } from "./Cover";
import { activeFilters, levelOf, NO_FILTER, starsOf, useSongFilter } from "./filter";
import { FilterControl, useLevelNames } from "./FilterControl";
import type { Summary } from "./judge";
import type { Difficulty, SongProblem, SongSet } from "./songs";
import { Reel, type Roll } from "./Reel";
import { useSaves, type Save, type Saves } from "./saves";
import { TABS, useShelves, type SongTab } from "./shelf";
import type { SongGame, TaikoStyle } from "./store";
import { Looking, Spinner, Writing } from "./Waiting";

export const WHEEL_ROWS = 9;

/** The first song shown: the highlight sits mid-wheel, except near the ends so the wheel stays full. */
export const wheelStart = (highlight: number, count: number) =>
  Math.max(0, Math.min(highlight - 4, count - WHEEL_ROWS));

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
      offline: gt`No song site answers: osu.direct and catboy.best are both out of reach. Check the connection, or try again later.`,
      busy: gt`Too many requests. Wait a few seconds, then try again.`,
      broken: gt`That song could not be read. Try another one.`,
      large: gt`That song is too large. The limit is 60 MB and 15 minutes.`,
      server: gt`The song sites have a problem right now. Try again in a minute.`,
      missing: gt`This song is listed, but no site has its file. Pick another one.`,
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

function Tabs({
  tab,
  onTab,
  onRandom,
}: {
  tab: SongTab;
  onTab: (tab: SongTab) => void;
  onRandom: (() => void) | null;
}) {
  const gt = useGT();
  const names = {
    all: gt({ context: "tab with every song" })`All songs`,
    recent: gt({ context: "tab with the songs played last" })`Recent`,
    favourites: gt`Favourites`,
  };
  const key = isMacPlatform(navigator.platform) ? "⌘D" : "Ctrl+D";
  return (
    <div data-taiko-tabs>
      <div role="group" aria-label={gt`Song lists`}>
        {TABS.map((each) => (
          <button
            key={each}
            type="button"
            tabIndex={-1}
            aria-pressed={each === tab}
            // keeps the search field focused
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => onTab(each)}
          >
            <span aria-hidden>{each === tab ? "[" : " "}</span>
            {names[each]}
            <span aria-hidden>{each === tab ? "]" : " "}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        tabIndex={-1}
        data-taiko-random
        disabled={onRandom === null}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => onRandom?.()}
      >
        <span aria-hidden>[?] </span>
        <T>Random song</T>
      </button>
      <small>{gt`${{ key }} favourite`}</small>
    </div>
  );
}

function SongRow({
  set,
  chosen = false,
  lands = false,
  favourite,
  easiest,
  saves,
  onPoint,
  onChoose,
}: {
  set: SongSet;
  chosen?: boolean;
  /** Rolls to the mark, so it has the height of a chosen row. */
  lands?: boolean;
  favourite: boolean;
  easiest: boolean;
  saves: Saves;
  onPoint?: (set: SongSet) => void;
  /** Left out for a row that only rolls by. */
  onChoose?: (set: SongSet) => void;
}) {
  const gt = useGT();
  const level = set.difficulties.at(easiest ? 0 : -1)!;
  return (
    <div
      {...(onChoose && { id: `taiko-song-${set.id}`, role: "option", "aria-selected": chosen })}
      data-taiko-song
      data-lands={lands || undefined}
      // keeps the search field focused
      onPointerDown={(event) => event.preventDefault()}
      onPointerMove={() => onPoint?.(set)}
      onClick={() => onChoose?.(set)}
    >
      <span aria-hidden>{chosen ? "=>" : "  "}</span>
      <span className="min-w-0 truncate">
        <b>{set.title}</b>
        <small> / {set.artist}</small>
      </span>
      {favourite ? (
        <span data-taiko-heart role="img" aria-label={gt`Favourite`}>
          {"<3"}
        </span>
      ) : (
        <span />
      )}
      <span>
        {set.ranked ? null : (
          <small>
            <T>unranked</T>{" "}
          </small>
        )}
        <span data-tone={levelOf(level.stars)}>{stars(level.stars)}</span>
      </span>
      <Crown saves={savesOf(set, saves)} />
      <span>{clock(level.seconds)}</span>
    </div>
  );
}

export function SongWheel({
  inputRef,
  game,
  tab,
  onTab,
  onPoint,
  query,
  sets,
  looking,
  checked,
  problem,
  highlight,
  roll,
  onRandom,
  onTick,
  onLanded,
  onQuery,
  onStep,
  onChoose,
  onRetry,
}: {
  inputRef: Ref<HTMLInputElement>;
  game: SongGame;
  tab: SongTab;
  onTab: (tab: SongTab) => void;
  /** The pointer moved onto a song, or off the list. */
  onPoint: (set: SongSet | null) => void;
  query: string;
  sets: ReadonlyArray<SongSet> | null;
  /** The songs shown are still those of the words before. */
  looking: boolean;
  /** How many songs were looked through so far, while more are coming. */
  checked: number | null;
  problem: SongProblem | null;
  highlight: number;
  /** The list is rolling to the highlighted song. */
  roll: Roll<SongSet> | null;
  /** Null while there is nothing to choose between. */
  onRandom: (() => void) | null;
  onTick: () => void;
  onLanded: () => void;
  onQuery: (query: string) => void;
  onStep: (step: number) => void;
  onChoose: (set: SongSet) => void;
  onRetry: () => void;
}) {
  const gt = useGT();
  const problemText = useProblemText();
  const turn = useWheelSteps(onStep);
  const saves = useSaves((state) => state.saves);
  const shelf = useShelves((state) => state[game]);
  const filtered = useSongFilter((filter) => activeFilters(filter) > 0);
  const easiest = useSongFilter((filter) => filter.order === "easiest");
  const start = wheelStart(highlight, sets?.length ?? 0);
  const shown = sets?.slice(start, start + WHEEL_ROWS) ?? [];
  return (
    <>
      <div className="flex items-center gap-2">
        {looking ? <Spinner /> : <span aria-hidden>{">"}</span>}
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
      <Tabs tab={tab} onTab={onTab} onRandom={onRandom} />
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
            <Looking words={gt`Looking for songs`} />
          ) : checked !== null ? (
            <>
              <Looking words={gt`Looking for songs`} />
              <small>{gt`${{ count: checked }} songs checked`}</small>
            </>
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
          ) : query.trim() !== "" || tab === "all" ? (
            <T>No song found. Try other words.</T>
          ) : tab === "recent" ? (
            <T>Songs you play show up here.</T>
          ) : (
            gt`No favourites yet. Mark a song in the list with ${{ key: isMacPlatform(navigator.platform) ? "⌘D" : "Ctrl+D" }}.`
          )}
        </div>
      ) : (
        <div data-taiko-songs>
          <Cover url={sets[highlight]?.cover ?? null} secret={roll !== null} />
          <div
            id="taiko-songs"
            role="listbox"
            aria-label={gt`Songs`}
            data-taiko-wheel
            data-rolling={roll !== null || undefined}
            onWheel={turn}
            onPointerLeave={() => onPoint(null)}
          >
            <div data-taiko-rows>
              {shown.map((set, row) => (
                <SongRow
                  key={set.id}
                  set={set}
                  chosen={start + row === highlight}
                  favourite={shelf[set.id]?.favourite === true}
                  easiest={easiest}
                  saves={saves}
                  onPoint={onPoint}
                  onChoose={onChoose}
                />
              ))}
              {roll && (
                <Reel
                  rows={roll.passing.length}
                  mark={highlight - start}
                  onTick={onTick}
                  onLanded={onLanded}
                >
                  {[...roll.passing, ...shown].map((set, at) => (
                    <SongRow
                      // the same song may roll by twice, and the rows never change places
                      // oxlint-disable-next-line react/no-array-index-key
                      key={at}
                      set={set}
                      lands={at === roll.passing.length + highlight - start}
                      favourite={shelf[set.id]?.favourite === true}
                      easiest={easiest}
                      saves={saves}
                    />
                  ))}
                </Reel>
              )}
            </div>
          </div>
        </div>
      )}
      <p data-taiko-credit>
        {sets?.[highlight] && !roll ? <Progress set={sets[highlight]} /> : <span />}
        <span>
          {sets?.[highlight] && !roll
            ? gt`chart by ${{ name: sets[highlight].mapper }} · osu!`
            : "osu!"}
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

export function Loading({ game, done }: { game: SongGame; done: number | null }) {
  const gt = useGT();
  const filled = done === null ? 0 : Math.round(done * 28);
  return (
    <div className="m-auto flex flex-col items-center gap-1 text-center">
      <Writing
        game={game}
        words={done !== null && done >= 1 ? gt`Writing the chart` : gt`Getting the song`}
      />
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
      <p>{done === null ? "..." : `${Math.round(done * 100)}%`}</p>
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
