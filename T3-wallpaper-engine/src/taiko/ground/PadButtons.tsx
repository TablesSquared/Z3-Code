/** What the touchpad does besides playing: the choices both games' setups share. */
import { T, useGT } from "gt-react";
import { useState } from "react";

import { Button } from "../../../../components/ui/button";
import {
  onLinux,
  openTrackpadSettings,
  readGesturesOff,
  readQuiet,
  saveGesturesOff,
  saveQuiet,
  usesHelper,
} from "./trackpad";

// [cheesecake] lets the logged-in user read touchpads only; the input group would open the keyboard too
const ALLOW = `echo 'SUBSYSTEM=="input", KERNEL=="event*", ENV{ID_INPUT_TOUCHPAD}=="1", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/70-zenith-trackpad.rules && sudo udevadm control --reload && sudo udevadm trigger --subsystem-match=input`;

/** Linux keeps the touchpad to itself until a rule says otherwise. */
export function PadDenied() {
  const gt = useGT();
  const [copied, setCopied] = useState(false);
  return (
    <>
      <small role="alert">
        <T>
          Your touchpad is there, but T3 Code may not read it yet. Run this once in a terminal, then
          open the game again. It gives the logged-in user the touchpad only, not the keyboard.
        </T>
      </small>
      <code className="select-all break-all text-xs">{ALLOW}</code>
      <div>
        <Button
          size="xs"
          variant="outline"
          onClick={() => void navigator.clipboard.writeText(ALLOW).then(() => setCopied(true))}
        >
          {copied ? gt`Copied` : gt`Copy command`}
        </Button>
      </div>
    </>
  );
}

/** `held`: the app itself can hold back Windows' gestures, with no setting to change. */
export function PadButtons({ held }: { held: boolean }) {
  const gt = useGT();
  const [quiet, setQuiet] = useState(readQuiet);
  const [off, setOff] = useState(readGesturesOff);
  // [cheesecake] there the helper holds the whole pad, so no gesture setting or settings page
  const linux = usesHelper() && onLinux();
  return (
    <>
      <small>
        {linux ? (
          quiet ? (
            <T>
              During songs the pad only plays: no pointer, clicks or gestures. The keyboard works as
              usual.
            </T>
          ) : (
            <T>Three or more fingers can still switch apps, which pauses the song.</T>
          )
        ) : quiet && (held || off) ? (
          held ? (
            <T>
              During songs the pad only plays. If Windows still switches apps, set its 3 and 4
              finger gestures to "Nothing".
            </T>
          ) : (
            <T>
              During songs the pad only plays. Windows' 3 and 4 finger gestures are switched off for
              the song and come back after it.
            </T>
          )
        ) : (
          <T>Three or more fingers can still open Search or switch apps, which pauses the song.</T>
        )}
      </small>
      <div className="flex flex-wrap gap-2">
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
        {quiet && !held && !linux && usesHelper() && (
          <Button
            size="xs"
            variant={off ? "default" : "outline"}
            aria-pressed={off}
            title={gt`Changes Windows' touchpad setting while a song runs`}
            onClick={() => {
              saveGesturesOff(!off);
              setOff(!off);
            }}
          >
            {off ? gt`Windows gestures: off in songs` : gt`Windows gestures: on`}
          </Button>
        )}
        {!linux && (
          <Button size="xs" variant="outline" onClick={openTrackpadSettings}>
            <T>Windows settings</T>
          </Button>
        )}
      </div>
    </>
  );
}
