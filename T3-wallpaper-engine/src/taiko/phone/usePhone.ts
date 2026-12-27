/** A phone as the pad. Its server runs only while it is switched on and the game is open. */
import type { DesktopTrackpad, DesktopTrackpadTouch } from "@t3tools/contracts/ipc";
import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "../../../../hooks/useStableCallback";
import type { FolderTarget } from "../../wallpaper/folderWallpapers";
import type { ToPhone } from "./protocol";

type Watcher = (touches: readonly DesktopTrackpadTouch[], at: number) => void;

export interface Phone {
  readonly on: boolean;
  readonly setOn: (on: boolean) => void;
  /** What the phone opens; `null` until the server runs. */
  readonly url: string | null;
  readonly problem: string | null;
  /** The connected phone's touch area. */
  readonly pad: DesktopTrackpad | null;
  readonly send: (message: ToPhone) => void;
  readonly watch: (onTouches: Watcher) => () => void;
  /** The phone asked for a pause. */
  readonly watchPause: (onPause: () => void) => () => void;
}

// [cheesecake] outside the hook: the React Compiler cannot lower import()
const loadHelper = () => import("./phoneHelper");

export function usePhone(target: FolderTarget | null): Phone {
  const [on, setOn] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pad, setPad] = useState<DesktopTrackpad | null>(null);
  const watchers = useRef(new Set<Watcher>());
  const link = useRef<((message: ToPhone) => void) | null>(null);
  const pausers = useRef(new Set<() => void>());

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the server and its socket live outside React, only while this is switched on
  useEffect(() => {
    if (!on || target === null) return undefined;
    let live = true;
    let close = () => {};
    const fail = (text: string) => {
      if (!live) return;
      setProblem(text);
      setOn(false);
    };
    void loadHelper()
      .then(({ startPhone }) =>
        startPhone(target, {
          touches: (touches, at) => {
            for (const watcher of watchers.current) watcher(touches, at);
          },
          size: (next) => {
            if (live) setPad(next);
          },
          pause: () => {
            if (live) for (const onPause of pausers.current) onPause();
          },
          lost: () => fail("The phone server stopped."),
        }),
      )
      .then(
        (made) => {
          if (!live) return made.close();
          close = made.close;
          link.current = made.send;
          setUrl(made.url);
          return undefined;
        },
        (error: unknown) => fail(error instanceof Error ? error.message : String(error)),
      );
    return () => {
      live = false;
      link.current = null;
      close();
      setUrl(null);
      setPad(null);
    };
  }, [on, target]);

  const send = useStableCallback((message: ToPhone) => link.current?.(message));
  const watch = useStableCallback((onTouches: Watcher) => {
    watchers.current.add(onTouches);
    return () => void watchers.current.delete(onTouches);
  });
  const watchPause = useStableCallback((onPause: () => void) => {
    pausers.current.add(onPause);
    return () => void pausers.current.delete(onPause);
  });
  const turn = (next: boolean) => {
    if (next) setProblem(null);
    setOn(next);
  };
  return { on, setOn: turn, url, problem, pad, send, watch, watchPause };
}
