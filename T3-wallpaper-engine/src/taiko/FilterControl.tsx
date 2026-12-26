import { T, useGT } from "gt-react";
import { ListFilterIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../../../components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../../components/ui/popover";
import {
  activeFilters,
  LENGTHS,
  LEVELS,
  MOST_STARS,
  NO_FILTER,
  ORDERS,
  RESULTS,
  useSongFilter,
  type LengthFilter,
  type Level,
  type ResultFilter,
  type SongOrder,
} from "./filter";

export function useLevelNames(): Readonly<Record<Level, string>> {
  const gt = useGT();
  return {
    easy: gt`Easy`,
    normal: gt`Normal`,
    hard: gt`Hard`,
    oni: gt({ context: "hardest drum game difficulty" })`Oni`,
  };
}

const STARS = Array.from({ length: MOST_STARS }, (_, i) => i + 1);

const toggled = <Value,>(list: readonly Value[], value: Value): readonly Value[] =>
  list.includes(value) ? list.filter((each) => each !== value) : [...list, value];

function Choice({
  chosen,
  onChoose,
  children,
}: {
  chosen: boolean;
  onChoose: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      size="xs"
      variant={chosen ? "default" : "outline"}
      aria-pressed={chosen}
      onClick={onChoose}
    >
      {children}
    </Button>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={name} className="flex items-start gap-2">
      <span className="w-16 shrink-0 pt-1 text-xs text-muted-foreground">{name}</span>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}

/** The button beside the search field, with every way to narrow the song list behind it. */
export function FilterControl() {
  const gt = useGT();
  const filter = useSongFilter();
  const levels = useLevelNames();
  const active = activeFilters(filter);
  const orders: Record<SongOrder, string> = {
    popular: gt`Popular`,
    easiest: gt`Easiest first`,
    hardest: gt`Hardest first`,
  };
  const results: Record<ResultFilter, string> = {
    any: gt`Any`,
    unplayed: gt`Not played`,
    uncleared: gt`Not cleared`,
    cleared: gt`Cleared`,
    full: gt`Full combo`,
  };
  const lengths: Record<LengthFilter, string> = {
    any: gt`Any`,
    short: gt`Under 1:30`,
    medium: gt`1:30 to 3:00`,
    long: gt`Over 3:00`,
  };
  const set = useSongFilter.setState;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button size="xs" variant={active > 0 ? "outline" : "ghost"}>
            <ListFilterIcon aria-hidden />
            {active > 0 ? gt`Filter (${{ count: active }})` : gt`Filter`}
          </Button>
        }
      />
      <PopoverPopup
        side="bottom"
        align="end"
        padding="compact"
        // the arrow keys and Enter go on in the song list
        finalFocus={() => document.querySelector<HTMLElement>("[data-taiko-search]") ?? true}
      >
        <div className="flex w-80 max-w-full flex-col gap-3">
          <Row name={gt`Difficulty`}>
            {LEVELS.map((level) => (
              <Choice
                key={level}
                chosen={filter.levels.includes(level)}
                onChoose={() => set({ levels: toggled(filter.levels, level) })}
              >
                {levels[level]}
              </Choice>
            ))}
          </Row>
          <Row name={gt`Stars`}>
            {STARS.map((stars) => (
              <Choice
                key={stars}
                chosen={filter.stars.includes(stars)}
                onChoose={() => set({ stars: toggled(filter.stars, stars) })}
              >
                {stars === MOST_STARS ? `${stars}+` : stars}
              </Choice>
            ))}
          </Row>
          <Row name={gt`Result`}>
            {RESULTS.map((result) => (
              <Choice
                key={result}
                chosen={filter.result === result}
                onChoose={() => set({ result })}
              >
                {results[result]}
              </Choice>
            ))}
          </Row>
          <Row name={gt`Length`}>
            {LENGTHS.map((length) => (
              <Choice
                key={length}
                chosen={filter.length === length}
                onChoose={() => set({ length })}
              >
                {lengths[length]}
              </Choice>
            ))}
          </Row>
          <Row name={gt`Charts`}>
            <Choice chosen={!filter.ranked} onChoose={() => set({ ranked: false })}>
              <T>All</T>
            </Choice>
            <Choice chosen={filter.ranked} onChoose={() => set({ ranked: true })}>
              <T>Ranked only</T>
            </Choice>
          </Row>
          <Row name={gt`Order`}>
            {ORDERS.map((order) => (
              <Choice key={order} chosen={filter.order === order} onChoose={() => set({ order })}>
                {orders[order]}
              </Choice>
            ))}
          </Row>
          <Button
            size="xs"
            variant="ghost"
            disabled={active === 0 && filter.order === NO_FILTER.order}
            onClick={() => set(NO_FILTER)}
          >
            <T>Clear all</T>
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
