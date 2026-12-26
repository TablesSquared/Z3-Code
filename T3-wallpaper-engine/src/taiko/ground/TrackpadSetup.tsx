/** Shows where each finger on the touchpad lands on the floor, before the song starts. */
import type { DesktopTrackpad, DesktopTrackpadTouch } from "@t3tools/contracts/ipc";
import { T, useGT } from "gt-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "../../../../components/ui/button";
import { Box } from "../Box";
import type { Fit } from "./calibrate";
import { CELLS } from "./spread";
import { cellOf, readQuiet, saveQuiet, watchTrackpad } from "./trackpad";

const percent = (cells: number) => `${(cells / CELLS) * 100}%`;

/** How the last practice run went. */
export type Outcome = "fitted" | "unclear" | { readonly hits: number; readonly of: number };

/** Which of the two the floor is played with. */
export function InputChoice({
  trackpad,
  onPick,
}: {
  trackpad: boolean;
  onPick: (trackpad: boolean) => void;
}) {
  const gt = useGT();
  return (
    <div role="group" aria-label={gt`Play with`} className="flex flex-wrap items-center gap-1">
      <span className="pe-1">
        <T>Play with</T>
      </span>
      {[false, true].map((each) => (
        <Button
          key={String(each)}
          size="xs"
          variant={trackpad === each ? "default" : "outline"}
          aria-pressed={trackpad === each}
          // keeps the focus, so the keys go on working
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(each)}
        >
          {each ? gt`Trackpad (experimental)` : gt`Keyboard`}
        </Button>
      ))}
    </div>
  );
}

export function TrackpadSetup({
  pad,
  fit,
  outcome,
  endsSong,
  choice,
  onPractice,
  onReset,
  onDone,
  onCancel,
}: {
  pad: DesktopTrackpad;
  fit: Fit;
  outcome: Outcome | null;
  /** A song is paused behind the setup, and practising ends it. */
  endsSong: boolean;
  choice: ReactNode;
  onPractice: (run: "measure" | "try") => void;
  /** `null` while there is no fit to forget. */
  onReset: (() => void) | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const gt = useGT();
  const frame = useRef<HTMLDivElement>(null);
  const [touches, setTouches] = useState<readonly DesktopTrackpadTouch[]>([]);
  const [broken, setBroken] = useState(false);
  const [quiet, setQuiet] = useState(readQuiet);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the touchpad, outside React, while the setup is open
  useEffect(() => watchTrackpad(setTouches, () => setBroken(true)), []);

  const used = Math.round((Math.min(1, fit.right) - Math.max(0, fit.left)) * 100);
  const late = Math.abs(fit.late);
  const said =
    outcome === null
      ? onReset === null
        ? gt`Calibrate first: tap along, follow a trail, and the pad fits your hand.`
        : gt`Fitted to your hand. Try it: put your fingers down and slide.`
      : outcome === "unclear"
        ? gt`Too little to go by. Tap every bar, then follow the trail.`
        : outcome === "fitted"
          ? fit.late < 0
            ? gt`Fitted to you: you use ${{ used }}% of the pad and tap ${{ late }} ms early.`
            : gt`Fitted to you: you use ${{ used }}% of the pad and tap ${{ late }} ms late.`
          : gt`You hit ${{ hits: outcome.hits }} of ${{ total: outcome.of }}. Calibrate again if it feels off.`;

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const active = document.activeElement;
    const stage = frame.current?.closest("[data-taiko-stage]");
    if (!active || !stage?.contains(active)) return;
    const { code } = event;
    const enter = code === "Enter" || code === "NumpadEnter";
    if (code !== "Escape" && (!enter || active.tagName === "BUTTON")) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (enter) onDone();
    else onCancel();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window listener: Enter and Escape belong to the setup while it is open
  useEffect(() => {
    const key = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  return (
    <div
      ref={frame}
      data-taiko-paused
      data-taiko-setup
      role="dialog"
      aria-label={gt`Set up the trackpad`}
    >
      <Box>
        {choice}
        <p aria-live="polite">{said}</p>
        <div data-taiko-strip aria-hidden>
          <div>
            {touches.map(([id, x]) => (
              <span
                key={id}
                data-down
                style={{
                  left: percent(cellOf(x, fit) - fit.finger / 2),
                  width: percent(fit.finger),
                }}
              />
            ))}
          </div>
        </div>
        {broken ? (
          <small role="alert">
            <T>The trackpad could not be read. Play with the keyboard, or start the app again.</T>
          </small>
        ) : (
          <small>
            {gt`${{ count: pad.contacts }} fingers at once. Green arrows: flick a finger forward, or Space.`}{" "}
            {pad.quiet && quiet ? (
              <T>
                During songs the pad only plays. If Windows still switches apps, set its 3 and 4
                finger gestures to "Nothing".
              </T>
            ) : (
              <T>Windows' 3 and 4 finger gestures interrupt songs: set them to "Nothing".</T>
            )}
          </small>
        )}
        {endsSong && (
          <small>
            <T>Calibrating or a test run ends the paused song.</T>
          </small>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button size="xs" disabled={broken} onClick={onDone}>
            <T>Play (Enter)</T>
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={broken}
            onClick={() => onPractice("measure")}
          >
            <T>Calibrate</T>
          </Button>
          <Button size="xs" variant="outline" disabled={broken} onClick={() => onPractice("try")}>
            <T>Test run</T>
          </Button>
          {onReset !== null && (
            <Button size="xs" variant="outline" onClick={onReset}>
              <T>Reset fit</T>
            </Button>
          )}
          <Button
            size="xs"
            variant={quiet ? "default" : "outline"}
            aria-pressed={quiet}
            onClick={() => {
              saveQuiet(!quiet);
              setQuiet(!quiet);
            }}
          >
            {quiet ? gt`Only play: on` : gt`Only play: off`}
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => void window.desktopBridge?.openTrackpadSettings?.()}
          >
            <T>Gestures</T>
          </Button>
        </div>
      </Box>
    </div>
  );
}
