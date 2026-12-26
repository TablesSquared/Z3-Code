/**
 * /sidekick: a character on top of the message box who explains what the session did so far, and
 * then each new reply, with a small diagram when there is something to draw. The chat itself goes
 * on as always.
 */
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { ArrowRightIcon, RotateCcwIcon, UsersIcon, XIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button } from "../../../components/ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
  MenuTrigger,
} from "../../../components/ui/menu";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { useStableCallback } from "../../../hooks/useStableCallback";
import { useTheme } from "../../../hooks/useTheme";
import { VolumeControl } from "../../../sound/VolumeControl";
import { cn } from "../../../lib/utils";
import { useQuietThreadShell, useQuietThreadVisibleTurnItems } from "../../../state/entities";
import { useFolders } from "../wallpaper/folderWallpapers";
import { GlassPane } from "../wallpaper/GlassPane";
import { askModel, readConversation } from "./brain";
import { BUILT_IN, openCharacterFolder, scanCharacters, useCharacters } from "./characters";
import { Portrait } from "./portrait";
import { buildPrompt, exchangesOf, parseLine, type Line } from "./script";
import { closeSidekick, saveSidekick, useSidekickStore } from "./store";
import { downloadVoices, Voice, voiceInstall } from "./voice";

const PAST_EXCHANGES = 3;
/** The last words of a reply can arrive just after the run is marked as done. */
const SETTLE_MS = 500;
const LETTER_MS = 38;
const STEP_MS = 1100;
const BLINK_MS = 140;
const POLL_MS = 1500;
const LONG_WAIT_MS = 10_000;

type Install = Awaited<ReturnType<typeof voiceInstall>>;
type State =
  | { readonly name: "waiting" }
  | { readonly name: "thinking" }
  | { readonly name: "saying"; readonly line: Line }
  | { readonly name: "problem"; readonly text: string };

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The words appear at about the pace they are spoken. Screen readers get the whole line at once. */
function Typed({ text, still }: { text: string; still: boolean }) {
  const [count, setCount] = useState(still ? text.length : 0);
  const done = count >= text.length;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer types the letters and ends with the last one
  useEffect(() => {
    if (done) return undefined;
    const timer = setInterval(() => setCount((before) => before + 1), LETTER_MS);
    return () => clearInterval(timer);
  }, [done]);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {text.slice(0, count)}
        <span className="opacity-0">{text.slice(count)}</span>
      </span>
    </>
  );
}

/** The parts of what is explained, which come up one after the other as they are talked about. */
function Diagram({ steps, still }: { steps: readonly string[]; still: boolean }) {
  const [shown, setShown] = useState(still ? steps.length : 1);
  const done = shown >= steps.length;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer shows the parts and ends with the last one
  useEffect(() => {
    if (done) return undefined;
    const timer = setInterval(() => setShown((before) => before + 1), STEP_MS);
    return () => clearInterval(timer);
  }, [done]);
  return (
    <ol data-sidekick-diagram className="flex flex-wrap items-center gap-y-2 px-4 pt-1 pb-3">
      {steps.map((step, at) => (
        <li
          key={step}
          className={cn(
            "flex min-w-0 items-center transition-[opacity,translate] duration-300",
            at >= shown && "translate-y-1 opacity-0",
          )}
        >
          {at === 0 ? null : (
            <ArrowRightIcon aria-hidden className="mx-1.5 size-4 shrink-0 text-muted-foreground" />
          )}
          <span
            className={cn(
              "rounded-lg border px-2.5 py-1 font-medium transition-colors duration-300",
              at === shown - 1 && !done
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-muted/70",
            )}
          >
            {step}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** A model that is not in memory yet takes a while, so the wait is explained. */
function Thinking() {
  const [long, setLong] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer, stopped with the wait
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), LONG_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  return long ? (
    <T>Waking up the local model. The first time takes a minute or two.</T>
  ) : (
    <T>Thinking...</T>
  );
}

export default function SidekickWindow({
  threadRef,
  onClosed,
}: {
  threadRef: ScopedThreadRef;
  onClosed: () => void;
}) {
  const gt = useGT();
  const { environmentId } = threadRef;
  const light = useTheme().resolvedTheme === "light";
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const { characterId, voice, japanese, rvc } = useSidekickStore();
  const characters = useCharacters((state) => state.list);
  const character = characters.find(({ id }) => id === characterId) ?? BUILT_IN[0]!;
  const folderTarget = useFolders((state) => state.target);
  const loaded = useQuietThreadVisibleTurnItems(threadRef).length > 0;
  const run = useQuietThreadShell(threadRef)?.latestRun ?? null;
  const finishedRun = run !== null && run.completedAt !== null ? run.runId : null;

  const [state, setState] = useState<State>({ name: "waiting" });
  const [turn, setTurn] = useState(0);
  const [install, setInstall] = useState<Install>(null);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const kept = useRef<{
    portrait: Portrait | null;
    voice: Voice | null;
    work: AbortController | null;
    explained: string | null;
    mouth: number;
    blink: boolean;
  }>({
    portrait: null,
    voice: null,
    work: null,
    explained: null,
    mouth: 0,
    blink: false,
  });

  const paint = useStableCallback(() => {
    const { portrait, mouth, blink } = kept.current;
    const mood =
      state.name === "saying" ? state.line.mood : state.name === "problem" ? "worried" : "calm";
    portrait?.draw(
      character,
      { mood, mouth, blink, thinking: state.name === "thinking" },
      light,
      Math.min(2, Math.max(1, window.devicePixelRatio || 1)),
    );
  });
  const open = useStableCallback((level: number) => {
    kept.current.mouth = level;
    paint();
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the portrait is a canvas; this draws it when the face, look or theme changes
  useLayoutEffect(() => {
    kept.current.portrait ??= new Portrait(canvas.current!);
    paint();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- paint reads these itself; they say when to draw
  }, [state, character, light, paint]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- owns the sound output, the blink timer and the unfinished work for as long as the window is open
  useEffect(() => {
    const store = kept.current;
    let timer: ReturnType<typeof setTimeout>;
    const blink = (shut: boolean) => {
      timer = setTimeout(
        () => {
          store.blink = !document.hidden && !shut;
          paint();
          blink(store.blink);
        },
        shut ? BLINK_MS : 2500 + Math.random() * 3500,
      );
    };
    if (!reducedMotion) blink(false);
    return () => {
      clearTimeout(timer);
      store.blink = false;
    };
  }, [paint, reducedMotion]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops the voice and the question to the model when the window closes
  useEffect(() => {
    const store = kept.current;
    return () => {
      store.work?.abort(new Error("closed"));
      store.voice?.close();
      store.work = store.voice = null;
      store.explained = null;
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the characters are on disk, and nothing tells when they change
  useEffect(() => {
    if (folderTarget === null) return undefined;
    const scan = () => void scanCharacters(folderTarget).catch(() => {});
    scan();
    window.addEventListener("focus", scan);
    return () => window.removeEventListener("focus", scan);
  }, [folderTarget]);

  const downloading = install?.state === "downloading" || install?.state === "verifying";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the server does not announce its download, so its progress is asked for while it runs
  useEffect(() => {
    let live = true;
    const ask = () =>
      void voiceInstall(environmentId).then(
        (next) => {
          if (live) setInstall(next);
        },
        () => {},
      );
    ask();
    const timer = downloading ? setInterval(ask, POLL_MS) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [environmentId, downloading]);

  const begin = () => {
    kept.current.work?.abort(new Error("replaced"));
    const work = new AbortController();
    kept.current.work = work;
    return work.signal;
  };

  const say = async (line: Line, signal: AbortSignal) => {
    setState({ name: "saying", line });
    setTurn((before) => before + 1);
    // both can have changed while the character was thinking
    const { voice: aloud, japanese: inJapanese, rvc: useRvc } = useSidekickStore.getState();
    if (!aloud) return;
    const ai = (await voiceInstall(environmentId).catch(() => null))?.state === "installed";
    if (signal.aborted) return;
    kept.current.voice ??= new Voice();
    try {
      await kept.current.voice.speak(
        environmentId,
        character,
        line,
        folderTarget,
        inJapanese,
        ai,
        useRvc,
        signal,
        open,
      );
      setVoiceProblem(null);
    } catch (error) {
      if (!signal.aborted) setVoiceProblem(messageOf(error));
    }
  };

  const explain = useStableCallback(async (most: number) => {
    const signal = begin();
    // only for the next reply: another character would copy the words
    const last = most === 1 && state.name === "saying" ? state.line.text : "";
    setState({ name: "thinking" });
    try {
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      if (signal.aborted) return;
      const exchanges = exchangesOf(readConversation(threadRef)).slice(-most);
      if (exchanges.length === 0) return setState({ name: "waiting" });
      if (folderTarget === null) {
        return setState({ name: "problem", text: gt`T3 Code is not connected.` });
      }
      const answer = await askModel(
        folderTarget,
        buildPrompt(character, exchanges, last, voice && japanese),
        signal,
      );
      const line = parseLine(answer, voice && japanese);
      if (signal.aborted) return;
      if (line === null) {
        return setState({ name: "problem", text: gt`The character had nothing to say.` });
      }
      await say(line, signal);
    } catch (error) {
      if (!signal.aborted) setState({ name: "problem", text: messageOf(error) });
    }
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a finished run is what the character reacts to; the first time it covers the past replies too
  useEffect(() => {
    const store = kept.current;
    if (!loaded || finishedRun === null || store.explained === finishedRun) return;
    const first = store.explained === null;
    store.explained = finishedRun;
    void explain(first ? PAST_EXCHANGES : 1);
  }, [loaded, finishedRun, explain]);

  const close = () => {
    closeSidekick();
    onClosed();
  };
  const again = () => {
    if (state.name === "saying") void say(state.line, begin());
    else void explain(PAST_EXCHANGES);
  };
  /** After the choice that was just made has arrived here. */
  const explainSoon = () => setTimeout(() => void explain(PAST_EXCHANGES));
  const choose = (id: string) => {
    if (id === character.id) return;
    saveSidekick({ characterId: id });
    explainSoon();
  };
  const getVoices = () => {
    setVoiceProblem(null);
    setInstall((before) => before && { ...before, state: "downloading" });
    downloadVoices(environmentId).catch((error: unknown) => setVoiceProblem(messageOf(error)));
  };

  const downloaded =
    install?.downloaded === undefined || install.size === 0
      ? 0
      : Math.round((install.downloaded / install.size) * 100);

  const steps = state.name === "saying" ? state.line.steps : [];

  return (
    <section
      aria-label={gt`${{ name: character.name }} explains`}
      data-sidekick
      className="relative mb-2 flex items-end gap-1 text-popover-foreground text-sm sm:gap-2"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.contains(event.target as Element))
          return;
        event.stopPropagation();
        close();
      }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={character.name}
        className="-mb-2 h-24 w-auto shrink-0 object-contain object-bottom sm:h-36"
      />
      <div className="relative isolate min-w-0 flex-1 overflow-hidden rounded-2xl border border-border bg-popover shadow-lg">
        <GlassPane part="box" />
        <header className="flex items-center gap-0.5 p-1 pb-0 ps-4">
          <span className="min-w-0 flex-1 truncate font-medium">{character.name}</span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={gt`Say it again`}
            disabled={state.name === "thinking" || !loaded}
            onClick={again}
          >
            <RotateCcwIcon aria-hidden />
          </Button>
          <Menu>
            <MenuTrigger
              render={
                <Button size="icon-sm" variant="ghost" aria-label={gt`Character and voice`}>
                  <UsersIcon aria-hidden />
                </Button>
              }
            />
            <MenuPopup align="end">
              <MenuRadioGroup value={character.id} onValueChange={choose}>
                {characters.map(({ id, name }) => (
                  <MenuRadioItem key={id} value={id} closeOnClick>
                    <span className="flex items-center justify-between gap-3">
                      {name}
                      <MenuRadioItemIndicator />
                    </span>
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
              <MenuSeparator />
              <MenuCheckboxItem
                checked={voice}
                onCheckedChange={(on) => {
                  saveSidekick({ voice: on });
                  if (!on) begin();
                }}
              >
                <T>Speak out loud</T>
              </MenuCheckboxItem>
              <MenuCheckboxItem
                checked={japanese}
                disabled={!voice}
                onCheckedChange={(on) => {
                  saveSidekick({ japanese: on });
                  explainSoon();
                }}
              >
                <T>Japanese voice (VOICEVOX)</T>
              </MenuCheckboxItem>
              <MenuCheckboxItem
                checked={rvc}
                disabled={!voice || japanese}
                onCheckedChange={(on) => {
                  saveSidekick({ rvc: on });
                  explainSoon();
                }}
              >
                <T>RVC voice conversion</T>
              </MenuCheckboxItem>
              {folderTarget === null ? null : (
                <MenuItem
                  onClick={() =>
                    void openCharacterFolder(folderTarget, character).catch((error: unknown) =>
                      setState({ name: "problem", text: messageOf(error) }),
                    )
                  }
                >
                  {character.id.startsWith("folder:") ? (
                    <T>Open character folder</T>
                  ) : (
                    <T>Open characters folder</T>
                  )}
                </MenuItem>
              )}
            </MenuPopup>
          </Menu>
          <VolumeControl />
          <Button size="icon-sm" variant="ghost" aria-label={gt`Close`} onClick={close}>
            <XIcon aria-hidden />
          </Button>
        </header>
        {steps.length === 0 ? null : <Diagram key={turn} steps={steps} still={reducedMotion} />}
        <div className="max-h-32 min-h-14 overflow-y-auto px-4 pb-3 text-base leading-snug">
          <p role={state.name === "problem" ? "alert" : "status"}>
            {state.name === "waiting" ? (
              <T>Send a message and I'll explain the reply.</T>
            ) : state.name === "thinking" ? (
              <Thinking />
            ) : state.name === "problem" ? (
              state.text
            ) : (
              <Typed key={turn} text={state.line.text} still={reducedMotion} />
            )}
          </p>
        </div>
        {voice && japanese ? (
          <p className="px-4 pb-2 text-muted-foreground text-xs">
            {/* oxlint-disable-next-line t3code/no-untranslated-copy -- the credit its makers ask for, word for word */}
            {`VOICEVOX:${character.voicevox.name}`}
          </p>
        ) : null}
        {voiceProblem === null ? null : (
          <p role="alert" className="px-4 pb-2 text-destructive text-xs">
            {voiceProblem}
          </p>
        )}
        {!voice || japanese || install === null || install.state === "installed" ? null : (
          <div className="px-4 pb-3">
            <Button size="xs" variant="outline" disabled={downloading} onClick={getVoices}>
              {downloading
                ? gt`Getting AI voices ${{ percent: downloaded }}%`
                : gt`Get AI voices (${{ size: Math.round(install.size / 1e6) }} MB)`}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
