import type { DesktopTrackpad, DesktopTrackpadTouch } from "@t3tools/contracts/ipc";
import { T, useGT } from "gt-react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { Button } from "../../../../components/ui/button";
import { Box } from "../Box";
import { PadButtons } from "../ground/PadButtons";
import type { Outcome } from "../ground/TrackpadSetup";
import { LATE, LATE_STEP, LEAST, MOST } from "./calibrate";
import { kindAt, type DrumFit } from "./drum";
import "./drum.css";

function Slide({
  label,
  shown,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  shown: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const filled = (value - min) / (max - min);
  return (
    <label className="grid grid-cols-[4rem_minmax(0,1fr)_7rem] items-center gap-2">
      {label}
      <input
        type="range"
        className="settings-slider min-w-0"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={shown}
        style={
          {
            "--settings-slider-progress": `${filled * 100}%`,
            "--settings-slider-fill-offset": `${0.5 - filled}rem`,
          } as CSSProperties
        }
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
      <span className="text-right tabular-nums">{shown}</span>
    </label>
  );
}

export function DrumSetup({
  pad,
  fit,
  usual,
  outcome,
  endsSong,
  choice,
  onTry,
  onFit,
  onDone,
  onCancel,
  phone,
  watch,
}: {
  pad: DesktopTrackpad;
  fit: DrumFit;
  usual: DrumFit;
  outcome: Outcome | null;
  endsSong: boolean;
  choice: ReactNode;
  onTry: () => void;
  onFit: (fit: DrumFit) => void;
  onDone: () => void;
  onCancel: () => void;
  phone: boolean;
  watch: (
    onTouches: (touches: readonly DesktopTrackpadTouch[]) => void,
    onProblem: () => void,
  ) => () => void;
}) {
  const gt = useGT();
  const frame = useRef<HTMLDivElement>(null);
  const [touches, setTouches] = useState<readonly DesktopTrackpadTouch[]>([]);
  const [broken, setBroken] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads live fingers while setup is open
  useEffect(() => watch(setTouches, () => setBroken(true)), [watch]);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const active = document.activeElement;
    const stage = frame.current?.closest("[data-taiko-stage]");
    if (!active || !stage?.contains(active)) return;
    const enter = event.code === "Enter" || event.code === "NumpadEnter";
    if (event.code !== "Escape" && (!enter || active.tagName === "BUTTON")) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (enter) onDone();
    else onCancel();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window listener handles setup shortcuts
  useEffect(() => {
    const key = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  const face = ((fit.r * pad.height) / pad.width) * 200;
  const timing = (late: number) => {
    const ms = Math.abs(late);
    return late === 0 ? gt`on time` : late < 0 ? gt`${{ ms }} ms early` : gt`${{ ms }} ms late`;
  };
  const tried = outcome !== null && typeof outcome === "object" ? outcome : null;
  const measured = tried?.late ?? null;
  const said = tried
    ? gt`You hit ${{ hits: tried.hits }} of ${{ total: tried.of }}.`
    : phone
      ? gt`The slider sizes the drum on the phone screen.`
      : gt`Tap the half circle for red, around it for blue. The slider changes its size.`;
  return (
    <div
      ref={frame}
      data-taiko-paused
      data-taiko-setup
      data-drum-setup
      role="dialog"
      aria-label={gt`Set up the drum`}
    >
      <Box>
        {choice}
        <div data-drum-row>
          <div
            data-drum-pad
            style={{ aspectRatio: `${pad.width} / ${pad.height}` }}
            aria-label={gt`Drum zones`}
          >
            <div
              data-drum-face
              style={{ left: `${fit.x * 100}%`, top: `${fit.y * 100}%`, width: `${face}%` }}
            />
            {touches.map(([id, x, y]) => (
              <span
                key={id}
                data-finger={kindAt(x, y, fit, pad)}
                style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
              />
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p aria-live="polite">
              {said}
              {measured !== null && Math.abs(measured - fit.late) > 10 && (
                <> {gt`Your taps are ${{ timing: timing(measured) }}: set Timing to that.`}</>
              )}
            </p>
            {broken ? (
              <small role="alert">
                <T>The touchpad could not be read. Try again after starting the app.</T>
              </small>
            ) : (
              <small>
                <T>Left and right hand both work. A big note takes two fingers at once.</T>
              </small>
            )}
            {endsSong && (
              <small>
                <T>A test run ends the paused song.</T>
              </small>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-1 pt-1">
          <Slide
            label={gt`Size`}
            shown={`${Math.round(fit.r * 100)}%`}
            min={LEAST * 100}
            max={MOST * 100}
            step={1}
            value={Math.round(fit.r * 100)}
            onChange={(size) => onFit({ ...fit, r: size / 100 })}
          />
          <Slide
            label={gt({ context: "how early or late the player taps" })`Timing`}
            shown={timing(fit.late)}
            min={-LATE}
            max={LATE}
            step={LATE_STEP}
            value={fit.late}
            onChange={(late) => onFit({ ...fit, late })}
          />
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button size="xs" disabled={broken} onClick={onDone}>
            <T>Play (Enter)</T>
          </Button>
          <Button size="xs" variant="outline" disabled={broken} onClick={onTry}>
            <T>Test run</T>
          </Button>
          {(fit.r !== usual.r || fit.late !== usual.late) && (
            <Button size="xs" variant="outline" onClick={() => onFit(usual)}>
              <T>Reset</T>
            </Button>
          )}
        </div>
        {!phone && <PadButtons held={pad.quiet === true} />}
      </Box>
    </div>
  );
}
