import { useGT } from "gt-react";
import { Volume1Icon, Volume2Icon, VolumeXIcon } from "lucide-react";
import type { CSSProperties } from "react";

import { Button } from "../components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { setVolume, toggleMuted, useSound } from "./mixer";

/** In the sidebar, only while something plays sound. */
export function WallpaperVolume() {
  const plays = useSound((state) => state.open > 0);
  return plays ? <VolumeControl /> : null;
}

/** A speaker button that opens the volume slider for everything that plays sound. */
export function VolumeControl() {
  const gt = useGT();
  const { volume, muted } = useSound();
  const shown = muted ? 0 : volume;
  const Icon = shown === 0 ? VolumeXIcon : shown < 0.5 ? Volume1Icon : Volume2Icon;
  const percent = Math.round(shown * 100);
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button size="icon-sm" variant="ghost" aria-label={gt`Volume, ${{ percent }}%`}>
            <Icon aria-hidden />
          </Button>
        }
      />
      <PopoverPopup side="bottom" align="end" padding="compact">
        <div className="flex w-52 items-center gap-2">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-pressed={muted}
            aria-label={muted ? gt`Turn the sound on` : gt`Turn the sound off`}
            onClick={toggleMuted}
          >
            <Icon aria-hidden />
          </Button>
          <input
            type="range"
            aria-label={gt`Volume`}
            className="settings-slider min-w-0 flex-1"
            min={0}
            max={1}
            step={0.01}
            value={shown}
            style={
              {
                "--settings-slider-progress": `${shown * 100}%`,
                "--settings-slider-fill-offset": `${0.5 - shown}rem`,
              } as CSSProperties
            }
            onChange={(event) => setVolume(Number(event.currentTarget.value))}
          />
          <span className="w-8 text-right text-xs text-muted-foreground tabular-nums">
            {percent}%
          </span>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
