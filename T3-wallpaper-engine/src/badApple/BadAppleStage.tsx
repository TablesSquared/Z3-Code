/**
 * /bad-apple: Bad Apple!! as text. The film and its song come from osu.direct when the command
 * is used and stay in memory only. It borrows the look and the place of the drum game's stage.
 */
import "../taiko/taiko.css";

import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";

import { Button } from "../../../components/ui/button";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { useTheme } from "../../../hooks/useTheme";
import { observeResize } from "../../../lib/observeResize";
import { VolumeControl } from "../../../sound/VolumeControl";
import { downloadSet, openFilmSet, type Film } from "../taiko/songs";
import { setTaikoPlaying } from "../taiko/store";
import { useQuietPanels } from "../taiko/useQuietPanels";
import { GlassPane } from "../wallpaper/GlassPane";
import { FilmStyleControl } from "./FilmStyleControl";
import { CHAPTERS, type Session } from "./letters";
import { PastChats } from "./PastChats";
import { FilmPlayer } from "./player";
import { closeFilm, useFilmStore } from "./store";

/** Song sets that carry the film; the next one is tried when one is gone. */
const SOURCES = [2536501, 2483636] as const;
const RESIZE_REST_MS = 130;
const SHRINK_MS = 400;
/** Height by width of the film. */
const SHAPE = 3 / 4;

// [cheesecake] about 9 MB, kept so opening it again is instant
let kept: Film | null = null;

async function loadFilm(
  signal: AbortSignal,
  progress: (done: number | null) => void,
): Promise<Film> {
  if (kept) return kept;
  let problem: unknown;
  for (const id of SOURCES) {
    try {
      kept = await openFilmSet(await downloadSet(id, signal, progress));
      return kept;
    } catch (error) {
      if (signal.aborted) throw error;
      problem = error;
    }
  }
  throw problem;
}

type Screen =
  | { readonly name: "loading"; readonly done: number | null }
  | { readonly name: "problem" }
  | { readonly name: "film"; readonly film: Film };

export default function BadAppleStage({
  threadRef,
  composerHeight,
  onClosed,
}: {
  threadRef: ScopedThreadRef;
  composerHeight: number;
  onClosed: () => void;
}) {
  const gt = useGT();
  const light = useTheme().resolvedTheme === "light";
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const style = useFilmStore((state) => state.style);
  const [screen, setScreen] = useState<Screen>({ name: "loading", done: null });
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"playing" | "paused" | "ended">("playing");
  const [sessions, setSessions] = useState<readonly Session[]>([]);
  const [shown, setShown] = useState<Session | null>(null);
  /** What the stage needs above the message box for a picture as wide as that box. */
  const [height, setHeight] = useState<number | null>(null);
  const root = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<FilmPlayer | null>(null);
  const closing = useRef(false);
  useQuietPanels(threadRef, true);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- downloads the film, again after "Try again"
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let shown = -1;
    loadFilm(signal, (done) => {
      const percent = done === null ? -1 : Math.round(done * 100);
      if (signal.aborted || percent === shown) return;
      shown = percent;
      setScreen({ name: "loading", done });
    }).then(
      (film) => {
        if (!signal.aborted) setScreen({ name: "film", film });
      },
      () => {
        if (!signal.aborted) setScreen({ name: "problem" });
      },
    );
    return () => controller.abort();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- another attempt is what asks for it again
  }, [attempt]);

  const look = () => ({ style, light, color: getComputedStyle(view.current!).color });
  const start = useEffectEvent((film: Film) => {
    const made = new FilmPlayer(film, canvas.current!, look(), {
      ended: () => setState("ended"),
      broken: () => setScreen({ name: "problem" }),
      session: setShown,
    });
    made.setSessions(sessions);
    player.current = made;
    return made;
  });
  const film = screen.name === "film" ? screen.film : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- owns the film's elements, its sound and the resize watch while it is on
  useLayoutEffect(() => {
    if (!film) return;
    const element = view.current!;
    const made = start(film);
    void made.play().catch(() => setState("paused"));
    let timer: number | undefined;
    const fit = () =>
      made.resize(element.clientWidth, element.clientHeight, window.devicePixelRatio || 1);
    fit();
    const stop = observeResize(element, () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(fit, RESIZE_REST_MS);
    });
    return () => {
      stop();
      window.clearTimeout(timer);
      made.destroy();
      player.current = null;
    };
  }, [film]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the height follows from the measured width, which CSS cannot carry over
  useLayoutEffect(() => {
    const element = view.current!;
    return observeResize(element, () => {
      const around = root.current!.clientHeight - composerHeight - element.clientHeight;
      if (around > 0) setHeight(Math.ceil(element.clientWidth * SHAPE + around));
    });
  }, [composerHeight]);

  const applyLook = useEffectEvent(() => player.current?.setLook(look()));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the player draws outside React and must hear of a new style or theme
  useLayoutEffect(() => {
    applyLook();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- read inside the effect event
  }, [style, light]);

  const playing = film !== null && state === "playing";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the wallpaper, outside this tree, rests while the film runs
  useEffect(() => {
    setTaikoPlaying(playing);
    return () => setTaikoPlaying(false);
  }, [playing]);

  const pause = () => {
    if (!playing) return;
    player.current?.pause();
    setState("paused");
  };
  const goOn = () => {
    root.current?.focus({ preventScroll: true });
    setState("playing");
    void player.current?.play().catch(() => setState("paused"));
  };
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    player.current?.pause();
    if (root.current) root.current.dataset.closing = "";
    const done = () => {
      closeFilm();
      onClosed();
    };
    if (reducedMotion) done();
    else window.setTimeout(done, SHRINK_MS);
  };

  const onHidden = useEffectEvent(() => {
    if (document.hidden) pause();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes the keyboard when it opens, stops the film when the window is hidden, and closes with its thread
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    const hidden = () => onHidden();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      closeFilm();
    };
  }, []);

  return (
    <section
      ref={root}
      tabIndex={-1}
      // keeps the app from sending typed keys to the message box
      role="application"
      aria-label={gt`Bad Apple film`}
      data-taiko-stage
      style={
        {
          "--taiko-composer": `${composerHeight}px`,
          ...(height === null
            ? {}
            : { "--taiko-height": `min(96%, ${composerHeight + height}px)` }),
        } as CSSProperties
      }
      onKeyDown={(event) => {
        const onButton = event.target instanceof Element && event.target.closest("button, input");
        if (event.key === "Escape") close();
        else if (event.key === " " && film && !onButton) {
          if (playing) pause();
          else goOn();
        } else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {style === "chats" || sessions.length > 0 ? (
        <PastChats
          most={CHAPTERS.length}
          onSessions={(next) => {
            setSessions(next);
            player.current?.setSessions(next);
          }}
        />
      ) : null}
      <div data-taiko-panel>
        <GlassPane part="box" />
        <div data-taiko-corner className="static! justify-end p-1">
          {style === "chats" && shown !== null ? (
            <p className="mr-auto min-w-0 truncate self-center ps-2 text-muted-foreground">
              {shown.title} · {new Date(shown.at).toLocaleDateString()}
            </p>
          ) : null}
          <FilmStyleControl />
          <VolumeControl />
          <Button size="icon-sm" variant="ghost" aria-label={gt`Close the film`} onClick={close}>
            <XIcon aria-hidden />
          </Button>
        </div>
        <div data-taiko-view ref={view} className="mb-2">
          <canvas ref={canvas} className="size-full" aria-hidden />
          {screen.name === "loading" ? (
            <p role="status" className="absolute inset-0 grid place-items-center">
              {screen.done === null
                ? gt`Loading...`
                : gt`Loading ${{ percent: Math.round(screen.done * 100) }}%`}
            </p>
          ) : screen.name === "problem" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
              <p role="alert">
                <T>The film could not be loaded from osu.direct.</T>
              </p>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  kept = null;
                  setState("playing");
                  setScreen({ name: "loading", done: null });
                  setAttempt((count) => count + 1);
                }}
              >
                <T>Try again</T>
              </Button>
            </div>
          ) : state === "playing" ? null : (
            <button type="button" data-taiko-paused onClick={goOn}>
              {state === "ended" ? <T>Play again</T> : <T>Paused, click to go on</T>}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
