/** What the touchpad does besides playing: the choices both games' setups share. */
import { T, useGT } from "gt-react";
import { useState } from "react";

import { Button } from "../../../../components/ui/button";
import {
  openTrackpadSettings,
  readGesturesOff,
  readQuiet,
  saveGesturesOff,
  saveQuiet,
  usesHelper,
} from "./trackpad";

/** `held`: the app itself can hold back Windows' gestures, with no setting to change. */
export function PadButtons({ held }: { held: boolean }) {
  const gt = useGT();
  const [quiet, setQuiet] = useState(readQuiet);
  const [off, setOff] = useState(readGesturesOff);
  return (
    <>
      <small>
        {quiet && (held || off) ? (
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
        {quiet && !held && usesHelper() && (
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
        <Button size="xs" variant="outline" onClick={openTrackpadSettings}>
          <T>Windows settings</T>
        </Button>
      </div>
    </>
  );
}
