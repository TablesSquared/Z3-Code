/** Lines the keyboard up with the floor: which rows you play on, and the keys at its two ends. */
import { T, useGT } from "gt-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "../../../../components/ui/button";
import { Box } from "../Box";
import { isPlayKey, isRange, layoutKeys, nameOf, rowOf, ROW_NAMES, type KeyRange } from "./keys";
import { CELLS } from "./spread";

const percent = (cells: number) => `${(cells / CELLS) * 100}%`;

export function KeySetup({
  saved,
  choice,
  onDone,
  onCancel,
}: {
  saved: KeyRange | null;
  /** Keyboard or trackpad, where there is a choice. */
  choice: ReactNode;
  onDone: (range: KeyRange) => void;
  onCancel: () => void;
}) {
  const gt = useGT();
  const frame = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(saved?.left ?? null);
  const [right, setRight] = useState(saved?.right ?? null);
  const [rows, setRows] = useState<readonly number[] | null>(saved?.rows ?? null);
  const [tooClose, setTooClose] = useState(false);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set());

  const pressed = [left, right].flatMap((code) => (code === null ? [] : [rowOf(code)]));
  // until rows are picked, they are the ones the two keys lie on
  const chosen = rows ?? (pressed.length > 0 ? [...new Set(pressed)] : [2]);
  const range = left !== null && right !== null ? { left, right, rows: chosen } : null;
  const keys = range === null ? [] : layoutKeys(range);

  const again = () => {
    setLeft(null);
    setRight(null);
    setTooClose(false);
  };
  const pickRow = (row: number) => {
    const next = chosen.includes(row) ? chosen.filter((each) => each !== row) : [...chosen, row];
    if (next.length > 0) setRows(next);
  };
  const take = (code: string) => {
    if (range !== null) return;
    // a key on a row that is off turns the row on
    if (rows !== null && !rows.includes(rowOf(code))) setRows([...rows, rowOf(code)]);
    if (left === null) return setLeft(code);
    const swapped = isRange({ left: code, right: left });
    setTooClose(!swapped && !isRange({ left, right: code }));
    if (swapped) {
      setLeft(code);
      setRight(left);
    } else if (isRange({ left, right: code })) setRight(code);
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const active = document.activeElement;
    const stage = frame.current?.closest("[data-taiko-stage]");
    if (!active || !stage?.contains(active)) return;
    const { code } = event;
    if (event.type === "keyup") {
      setDown((held) => new Set([...held].filter((each) => each !== code)));
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey || code === "Tab") return;
    // Enter and Space press the button that has the focus
    if (active.tagName === "BUTTON" && (code === "Enter" || code === "Space")) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (code === "Escape") onCancel();
    else if (code === "Backspace") again();
    else if (code === "Enter" || code === "NumpadEnter") {
      if (range !== null) onDone(range);
    } else if (isPlayKey(code)) {
      setDown((held) => new Set([...held, code]));
      take(code);
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window listeners: every key belongs to the setup while it is open
  useEffect(() => {
    const key = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
    };
  }, []);

  return (
    <div
      ref={frame}
      data-taiko-paused
      data-taiko-setup
      role="dialog"
      aria-label={gt`Set your keys`}
    >
      <Box>
        {choice}
        <p aria-live="polite">
          {left === null
            ? gt`Press the key furthest LEFT you want to play with`
            : right === null
              ? gt`Now press the key furthest RIGHT`
              : gt`Try it: every key lights up its part of the floor`}
        </p>
        <div
          role="group"
          aria-label={gt`Keyboard rows`}
          className="flex flex-wrap items-center gap-1"
        >
          <span className="pe-1">
            <T>Rows</T>
          </span>
          {ROW_NAMES.map((name, row) => (
            <Button
              key={name}
              size="xs"
              variant={chosen.includes(row) ? "default" : "outline"}
              aria-pressed={chosen.includes(row)}
              // keeps the focus, so the keys go on working
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pickRow(row)}
            >
              {name}
            </Button>
          ))}
        </div>
        <div data-taiko-strip aria-hidden>
          {(range === null ? [0] : [...new Set(keys.map((key) => key.row))]).map((row) => (
            <div key={row}>
              {keys
                .filter((key) => key.row === row)
                .map((key) => (
                  <span
                    key={key.code}
                    data-down={down.has(key.code) || undefined}
                    style={{ left: percent(key.left), width: percent(key.width) }}
                  >
                    {nameOf(key.code)}
                  </span>
                ))}
              {range === null && left !== null && (
                <span data-down style={{ left: 0, width: percent(1.6) }}>
                  {nameOf(left)}
                </span>
              )}
            </div>
          ))}
        </div>
        <small>
          {tooClose ? (
            <span role="alert">
              <T>Those two are too close. Pick one further away.</T>
            </span>
          ) : range === null ? (
            <T>The keys between the two are spread over the whole floor. More keys aim better.</T>
          ) : (
            gt`${{ count: keys.length }} keys. Notes can be wider than one key: any key under a note hits it.`
          )}
        </small>
        <div className="flex gap-2 pt-1">
          <Button size="xs" disabled={range === null} onClick={() => range && onDone(range)}>
            <T>Play with these (Enter)</T>
          </Button>
          <Button
            size="xs"
            variant="outline"
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={again}
          >
            <T>Set again (Backspace)</T>
          </Button>
          <Button size="xs" variant="outline" onClick={onCancel}>
            <T>Back (Esc)</T>
          </Button>
        </div>
      </Box>
    </div>
  );
}
