/**
 * The hidden drum game's stage. Everything of the game hangs off this lazy chunk: closing it stops
 * the sound, the frame loop and the downloads, and lets go of the song.
 */
import "./taiko.css";

import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { DesktopTrackpad, DesktopTrackpadTouch } from "@t3tools/contracts/ipc";
import { T, useGT } from "gt-react";
import { XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";

import { Button } from "../../../components/ui/button";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { useStableCallback } from "../../../hooks/useStableCallback";
import { useTheme } from "../../../hooks/useTheme";
import { observeResize } from "../../../lib/observeResize";
import { setVolume, useSound } from "../../../sound/mixer";
import { VolumeControl } from "../../../sound/VolumeControl";
import { useFolders } from "../wallpaper/folderWallpapers";
import { GlassPane } from "../wallpaper/GlassPane";
import { canvasFor, useWallpaper } from "../wallpaper/looks";
import { parseChart, type NoteKind } from "./chart";
import { endEvil, evilHit, startEvil } from "./evil";
import { Engine } from "./engine";
import { activeFilters, fittingLevel, useSongFilter } from "./filter";
import { parseGround } from "./ground/chart";
import { GroundEngine } from "./ground/engine";
import { layoutKeys, readRange, saveRange, USUAL_RANGE, type KeyRange } from "./ground/keys";
import { KeySetup } from "./ground/KeySetup";
import { type Fit, fitTo, practiceBeats, practiceChart, USUAL_FIT } from "./ground/calibrate";
import { drumBeats, drumPractice, lateness } from "./drum/calibrate";
import { type DrumFit, PHONE_DRUM, USUAL_DRUM } from "./drum/drum";
import { DrumSetup } from "./drum/DrumSetup";
import { PadDenied } from "./ground/PadButtons";
import { InputChoice, type Outcome, TrackpadSetup } from "./ground/TrackpadSetup";
import {
  mayHaveTrackpad,
  openTrackpad,
  PHONE_FIT,
  readDrum,
  readSavedFit,
  readQuiet,
  readTrackpadOn,
  saveDrum,
  saveFit,
  saveTrackpadOn,
  watchTrackpad,
} from "./ground/trackpad";
import type { HitResult, Summary } from "./judge";
import { PhoneControl } from "./phone/PhoneControl";
import { usePhone } from "./phone/usePhone";
import { Box } from "./Box";
import {
  Bubble,
  Levels,
  Loading,
  PauseMenu,
  Results,
  SongWheel,
  useProblemText,
  WHEEL_ROWS,
  wheelStart,
} from "./Menus";
import type { Roll } from "./Reel";
import { keyName, readPrefs, RESERVED_KEYS, savePrefs } from "./prefs";
import type { Labels, Theme } from "./scene";
import { loadSaves, savePlay, useSaves } from "./saves";
import { dress, scanMascots, useMascots } from "./mascots";
import { scanSheets, useSheets } from "./sheets";
import {
  arrange,
  clearSongCache,
  downloadSet,
  openSet,
  hasMore,
  isMissing,
  moreSongs,
  searchSongs,
  wordsOf,
  isSongError,
  SongError,
  type SongProblem,
  type SongList,
  type SongSet,
} from "./songs";
import { readSounds } from "./kit";
import {
  loadShelves,
  rememberPlayed,
  shelfList,
  TABS,
  toggleFavourite,
  useShelves,
  type SongTab,
} from "./shelf";
import { TaikoSound } from "./sound";
import { closeTaiko, setTaikoPlaying, useTaikoStore, type SongGame } from "./store";
import { TaikoEvilControl, TaikoStyleControl, TaikoWidthControl } from "./TaikoSettings";
import { useQuietPanels } from "./useQuietPanels";

const SEARCH_REST_MS = 350;
const MORE_FROM_END = 40;
/** With a filter most of a page is hidden, so fewer spare songs are kept, at a gentler pace. */
const MORE_FROM_END_FILTERED = 12;
const MORE_FILTERED_MS = 350;
const MOST_SONGS = 3_000;
const MORE_RETRY_MS = 4_000;
const PREVIEW_REST_MS = 500;
const RESIZE_REST_MS = 130;
const SHRINK_MS = 400;
const KEY_LIT_MS = 110;
/** Rows that roll by on the way to a random song. */
const ROLL_ROWS = 24;

/** The highlighted song of each tab. */
const TOP: Readonly<Record<SongTab, number>> = { all: 0, recent: 0, favourites: 0 };

/** Ctrl+D, or Command+D on a Mac: the bookmark key, so the search field can keep the letters. */
const isFavouriteKey = ({ code, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent) =>
  code === "KeyD" && ctrlKey !== metaKey && !altKey && !shiftKey;

type Screen =
  | { readonly name: "songs" }
  | { readonly name: "levels"; readonly set: SongSet }
  | { readonly name: "loading"; readonly set: SongSet; readonly done: number | null }
  | { readonly name: "problem"; readonly set: SongSet; readonly problem: SongProblem }
  | { readonly name: "play"; readonly set: SongSet }
  | {
      readonly name: "results";
      readonly set: SongSet;
      readonly summary: Summary;
      readonly best: number;
      readonly isNew: boolean;
    };

type Search = SongList | { readonly problem: SongProblem } | null;

interface Kept {
  sound: TaikoSound | null;
  engine: Engine | null;
  abort: AbortController | null;
  /** The last download, so another difficulty or a replay needs no second one. */
  zip: { readonly id: number; readonly bytes: Uint8Array } | null;
  song: { readonly id: number; readonly begin: (best: number) => void } | null;
  /** The lane game, and what runs the song: it, or the drum game's engine. */
  ground: GroundEngine | null;
  player: Pick<Engine, "pause" | "resume" | "showVolume"> | null;
}

const problemOf = (error: unknown): SongProblem => (isSongError(error) ? error.problem : "broken");

export default function TaikoStage({
  threadRef,
  game,
  away,
  onClosed,
}: {
  threadRef: ScopedThreadRef;
  game: SongGame;
  /** Another chat is on screen. */
  away: boolean;
  onClosed: () => void;
}) {
  const gt = useGT();
  const problemText = useProblemText();
  const light = useTheme().resolvedTheme === "light";
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const style = useTaikoStore((state) => state.style);
  const filter = useSongFilter();
  const { order } = filter;
  const saves = useSaves((state) => state.saves);
  const wide = useTaikoStore((state) => state.wide);
  const evil = useTaikoStore((state) => state.evil);
  const folderTarget = useFolders((state) => state.target);
  const folderSheets = useSheets();
  const picked = useMascots((state) => state.sheets);
  const sheets = dress(game, folderSheets, picked);
  const [screen, setScreen] = useState<Screen>({ name: "songs" });
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<Search>(null);
  const [attempt, setAttempt] = useState(0);
  const shelf = useShelves((state) => state[game]);
  const [tab, setTab] = useState<SongTab>("all");
  const [places, setPlaces] = useState(TOP);
  const setHighlight = (at: number) => setPlaces((from) => ({ ...from, [tab]: at }));
  /** The song under the pointer, until a key or the wheel moves the list. */
  const [pointed, setPointed] = useState<SongSet | null>(null);
  /** The list is rolling to the highlighted song. */
  const [roll, setRoll] = useState<Roll<SongSet> | null>(null);
  const [level, setLevel] = useState(0);
  const [paused, setPaused] = useState(false);
  const [pauseAt, setPauseAt] = useState(0);
  const [prefs, setPrefs] = useState(readPrefs);
  const [rebinding, setRebinding] = useState<NoteKind | null>(null);
  const [range, setRange] = useState(readRange);
  /** The key setup of the lane game is open; `next` runs once the keys are set. */
  const [setup, setSetup] = useState<{ readonly next: (() => void) | null } | null>(null);
  /** The touchpad, where its fingers can be read. */
  const [pad, setPad] = useState<DesktopTrackpad | null>(null);
  /** It was looked for, and there is none. */
  const [padless, setPadless] = useState(false);
  /** There is one, but the account may not read it. */
  const [padDenied, setPadDenied] = useState(false);
  const [padWanted, setPadWanted] = useState(() => readTrackpadOn(game));
  const padOn = pad !== null && padWanted;
  const phone = usePhone(folderTarget);
  const byPhone = phone.pad !== null;
  /** What the fingers play on: a connected phone goes before the touchpad. */
  const device = phone.pad ?? (padOn ? pad : null);
  const [fits, setFits] = useState(() => ({ pad: readSavedFit(), phone: readSavedFit(true) }));
  const [drums, setDrums] = useState(() => ({ pad: readDrum(false), phone: readDrum(true) }));
  const fit = byPhone ? fits.phone : fits.pad;
  const drum = byPhone ? drums.phone : drums.pad;
  /** The practice chart runs: to measure the player, or to try the fit. */
  const [practice, setPractice] = useState<"measure" | "try" | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [menuLeft, setMenuLeft] = useState(220);

  const root = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLCanvasElement>(null);
  const lettering = useRef<HTMLCanvasElement>(null);
  const floor = useRef<HTMLCanvasElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const caps = useRef<Record<NoteKind, HTMLButtonElement | null>>({ don: null, ka: null });
  const kept = useRef<Kept>({
    sound: null,
    engine: null,
    abort: null,
    zip: null,
    song: null,
    ground: null,
    player: null,
  });
  const closing = useRef(false);

  const labels: Labels = {
    good: gt`GOOD`,
    ok: gt`OK`,
    bad: gt`BAD`,
    don: gt({ context: "drum sound under a small red note" })`Don`,
    ka: gt({ context: "drum sound under a small blue note" })`Ka`,
    bigDon: gt({ context: "drum sound under a large red note" })`DON`,
    bigKa: gt({ context: "drum sound under a large blue note" })`KA`,
    clear: gt({ context: "mark on the gauge where the song counts as cleared" })`CLEAR`,
    roll: gt`Roll!`,
    ready: gt`Get ready...`,
    combo: (count) => gt`${{ count }} combo!`,
    mapper: (name) => gt`chart by ${{ name }} · osu!`,
    record: gt`NEW RECORD!`,
    verdict: {
      full: gt`FULL CLEAR!`,
      clear: gt`CLEARED!`,
      fail: gt`NOT CLEARED`,
    },
    volume: (percent) => gt`Volume ${{ percent }}%`,
  };

  useQuietPanels(threadRef, !away);

  const [shownFilter, setShownFilter] = useState(filter);
  if (shownFilter !== filter) {
    setShownFilter(filter);
    setPlaces(TOP);
    setRoll(null);
  }

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the save file when the game opens
  useEffect(() => {
    loadSaves(folderTarget);
    loadShelves(folderTarget);
  }, [folderTarget]);

  const finished = useStableCallback((summary: Summary) => {
    const { engine, sound, song } = kept.current;
    if (!engine || !sound || !song || screen.name !== "play") return;
    const before = useSaves.getState().saves[song.id]?.score ?? 0;
    const isNew = summary.score > before;
    const difficulty = screen.set.difficulties.find(({ id }) => id === song.id);
    if (difficulty) savePlay(folderTarget, screen.set, difficulty, summary);
    engine.results(summary.cleared);
    sound.jingle(summary.cleared);
    setScreen({
      name: "results",
      set: screen.set,
      summary,
      best: Math.max(before, summary.score),
      isNew,
    });
    root.current?.focus();
  });
  const heard = useStableCallback((result: HitResult) => {
    if (practice === null) evilHit(result);
    // the first run of the lanes only measures, so its misses mean nothing
    if (game === "chunithm" && practice === "measure") return;
    if (byPhone && (result === "good" || result === "ok" || result === "bad")) {
      phone.send({ t: "hit", result });
    }
  });
  const speedText = useStableCallback((speed: number) => gt`Note speed ${{ speed }}`);
  const light_ = useStableCallback((kind: NoteKind) => {
    const cap = caps.current[kind];
    if (!cap) return;
    cap.dataset.lit = "";
    window.setTimeout(() => delete cap.dataset.lit, KEY_LIT_MS);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- owns the audio context, the frame loop and the resize watch for as long as the stage is up
  useLayoutEffect(() => {
    const element = view.current!;
    const sound = new TaikoSound();
    const engine = new Engine(
      art.current!,
      lettering.current!,
      sound,
      { finished, laidOut: setMenuLeft, pressed: light_, hit: heard },
      labels,
      { light, reducedMotion, style, sheets },
      canvasFor(useWallpaper.getState().renderer),
    );
    const ground = floor.current
      ? new GroundEngine(
          floor.current,
          sound,
          { finished, hit: heard, speed: speedText },
          labels,
          { light, reducedMotion, style, sheets },
          layoutKeys(readRange() ?? USUAL_RANGE),
          canvasFor(useWallpaper.getState().renderer),
        )
      : null;
    const store = kept.current;
    store.sound = sound;
    store.engine = engine;
    store.ground = ground;
    store.player = ground ?? engine;
    engine.menu();
    let timer: number | undefined;
    // wait for the stage to stop growing, so the art is made once
    const stop = observeResize(element, () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const { clientWidth, clientHeight } = element;
        const dpr = window.devicePixelRatio || 1;
        engine.resize(clientWidth, clientHeight, dpr);
        ground?.resize(clientWidth, clientHeight, dpr);
      }, RESIZE_REST_MS);
    });
    return () => {
      stop();
      window.clearTimeout(timer);
      store.abort?.abort();
      ground?.stop();
      engine.destroy();
      sound.close();
      store.ground = store.player = null;
      store.sound = store.engine = store.abort = store.zip = store.song = null;
      clearSongCache();
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the look is applied by the effect below; the engine must outlive every render
  }, [finished, heard, light_, speedText]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the sprites and sounds are on disk, and nothing tells when they change
  useEffect(() => {
    if (folderTarget === null) return;
    let newest = 0;
    const scan = () => {
      newest += 1;
      const turn = newest;
      void scanSheets(game === "chunithm").catch(() => {});
      void scanMascots(folderTarget).catch(() => {});
      void readSounds(folderTarget).then(
        (files) => (turn === newest ? kept.current.sound?.useOwn(files) : undefined),
        () => {},
      );
    };
    scan();
    window.addEventListener("focus", scan);
    return () => window.removeEventListener("focus", scan);
  }, [folderTarget, game]);

  const padSought = padWanted || setup !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the touchpad is read by a program outside the page, kept only while it is wanted
  useEffect(() => {
    if (!padSought) return undefined;
    const letGo = openTrackpad(folderTarget, (found, denied) => {
      setPad(found);
      setPadless(found === null);
      setPadDenied(denied === true);
    });
    return () => {
      letGo();
      setPad(null);
    };
  }, [padSought, folderTarget]);

  const applyLook = useEffectEvent((look: Theme) => {
    kept.current.engine?.setLook(look, labels);
    kept.current.ground?.setLook(look, labels);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the canvas art is redrawn when the theme, motion setting or style changes
  useLayoutEffect(() => {
    applyLook({ light, reducedMotion, style, sheets });
  }, [light, reducedMotion, style, sheets]);

  const playing = practice !== null || (screen.name === "play" && !paused);
  const playedPad = playing ? device : null;
  const watchSetup = useStableCallback(
    (onTouches: (touches: readonly DesktopTrackpadTouch[]) => void, onProblem: () => void) =>
      byPhone ? phone.watch(onTouches) : watchTrackpad(onTouches, onProblem),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the touchpad, outside React, only while a song runs
  useEffect(() => {
    const box = view.current;
    if (playedPad === null || !box) return undefined;
    // measured without the old fit, so it cannot lead the hand
    const store = kept.current;
    store.ground?.setFit(practice === "measure" ? null : fit);
    if (!store.ground) store.engine?.setDrum(drum);
    const play = (touches: readonly DesktopTrackpadTouch[], at: number) =>
      (store.ground ?? store.engine)?.pads(touches, playedPad, at);
    const letGo = () => {
      store.ground?.setFit(null);
      store.engine?.setDrum(null);
    };
    if (byPhone) {
      const stop = phone.watch(play);
      return () => {
        stop();
        letGo();
      };
    }
    const { left, top, width, height } = box.getBoundingClientRect();
    // [cheesecake] two fingers scroll and pinch; the chat must stay where it is
    const still = (event: WheelEvent) => event.preventDefault();
    box.addEventListener("wheel", still, { passive: false });
    const stop = watchTrackpad(
      (touches) => play(touches, performance.now()),
      () => setPad(null),
      { x: left + width / 2, y: top + height / 2 },
      readQuiet(),
    );
    return () => {
      box.removeEventListener("wheel", still);
      stop();
      letGo();
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the phone's watch never changes
  }, [playedPad, byPhone, fit, drum, practice]);
  const title = "set" in screen ? screen.set.title : "";
  const { send, url: phoneUrl } = phone;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the phone, outside this page, what to show
  useEffect(() => {
    if (phoneUrl === null) return;
    send({
      t: "state",
      game,
      playing: playing || setup !== null || screen.name === "play",
      paused: paused && screen.name === "play",
      title,
      light,
      drum: drums.phone,
    });
  }, [phoneUrl, send, game, playing, setup, paused, screen.name, title, light, drums.phone]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the wallpaper, outside this tree, rests while a song runs
  useEffect(() => {
    // a paused game in another chat must not wake it
    if (!playing) return undefined;
    setTaikoPlaying(true);
    return () => setTaikoPlaying(false);
  }, [playing]);

  const holding = evil && !away && screen.name !== "results";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- replies are held back while the game is open, and all of them show with the results
  useEffect(() => {
    if (!holding) return undefined;
    startEvil();
    return endEvil;
  }, [holding]);

  const picking = screen.name === "songs";
  const searching = picking && tab === "all";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches the song list for what is typed, after a rest
  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        searchSongs(game, query, order, controller.signal).then(setSearch, (error: unknown) => {
          if (!controller.signal.aborted) setSearch({ problem: problemOf(error) });
        });
      },
      query === "" ? 0 : SEARCH_REST_MS,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- a new attempt searches again
  }, [game, query, order, searching, attempt]);

  const list =
    tab !== "all"
      ? shelfList(shelf, tab, game, query, order)
      : search !== null && "sets" in search
        ? search
        : null;
  const narrow = (from: SongList) =>
    arrange(from, order).filter((set) => fittingLevel(set, filter, saves) >= 0);
  const sets = list ? narrow(list) : null;
  const highlight = Math.min(places[tab], Math.max(0, (sets?.length ?? 1) - 1));
  const filtered = activeFilters(filter) > 0;
  /** More songs may land above the highlight, which stays on its song. */
  const grow = useStableCallback((next: SongList) => {
    const id = sets?.[highlight]?.id;
    const at = narrow(next).findIndex((set) => set.id === id);
    setSearch(next);
    if (at >= 0) setHighlight(at);
  });
  const more =
    searching &&
    !away &&
    list !== null &&
    sets !== null &&
    hasMore(list) &&
    list.sets.length < MOST_SONGS &&
    highlight >= sets.length - (filtered ? MORE_FROM_END_FILTERED : MORE_FROM_END)
      ? list
      : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches the next songs as the highlight nears the end of the list
  useEffect(() => {
    if (more === null) return;
    const controller = new AbortController();
    let timer = window.setTimeout(
      () =>
        moreSongs(more, controller.signal).then(
          (next) => {
            if (!controller.signal.aborted) grow(next);
          },
          () => {
            // the songs already here stay; a new object asks again
            if (controller.signal.aborted) return;
            timer = window.setTimeout(() => setSearch({ ...more }), MORE_RETRY_MS);
          },
        ),
      filtered ? MORE_FILTERED_MS : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [more, filtered, grow]);
  const preview = picking && !away && roll === null ? (sets?.[highlight]?.preview ?? null) : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- plays the highlighted song's preview in an audio element
  useEffect(() => {
    if (preview === null) return;
    let audio: HTMLAudioElement | null = null;
    let stopListening = () => {};
    const store = kept.current;
    const timer = window.setTimeout(() => {
      const element = new Audio(preview);
      audio = element;
      const loudness = () => {
        const { volume, muted } = useSound.getState();
        element.volume = muted ? 0 : volume * volume * 0.7;
      };
      loudness();
      stopListening = useSound.subscribe(loudness);
      element.play().then(
        () => store.sound?.duck(true),
        () => {},
      );
    }, PREVIEW_REST_MS);
    return () => {
      window.clearTimeout(timer);
      stopListening();
      if (!audio) return;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      store.sound?.duck(false);
    };
  }, [preview]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves keyboard focus to what the new screen is driven by
  useLayoutEffect(() => {
    if (screen.name === "songs") searchInput.current?.focus({ preventScroll: true });
    else root.current?.focus({ preventScroll: true });
  }, [screen.name]);

  const say = () => kept.current.engine?.talk();

  const chooseSet = (set: SongSet) => {
    kept.current.sound?.blip("choose");
    say();
    setLevel(Math.max(0, fittingLevel(set, filter, saves)));
    setScreen({ name: "levels", set });
  };

  const load = async (set: SongSet, index: number) => {
    const difficulty = set.difficulties[index];
    const store = kept.current;
    const { sound, engine } = store;
    if (!difficulty || !sound || !engine) return;
    if (store.ground && readRange() === null && range === null && device === null) {
      setLevel(index);
      return setSetup({ next: () => void load(set, index) });
    }
    sound.blip("choose");
    say();
    store.abort?.abort();
    const controller = new AbortController();
    store.abort = controller;
    const { signal } = controller;
    setLevel(index);
    setScreen({ name: "loading", set, done: 0 });
    try {
      let song = store.song;
      if (song?.id !== difficulty.id) {
        let zip = store.zip;
        if (zip?.id !== set.id) {
          let shown = 0;
          const bytes = await downloadSet(set.id, signal, (done) => {
            const percent = Math.round((done ?? 0) * 100);
            if (percent === shown || signal.aborted) return;
            shown = percent;
            setScreen({ name: "loading", set, done });
          });
          zip = store.zip = { id: set.id, bytes };
        }
        setScreen({ name: "loading", set, done: 1 });
        const decode = async (audio: ArrayBuffer) => {
          const buffer = await sound.decode(audio).catch(() => {
            throw new SongError({ problem: "broken" });
          });
          if (buffer.duration > 16 * 60) throw new SongError({ problem: "large" });
          return buffer;
        };
        const { id } = difficulty;
        const { ground } = store;
        if (ground) {
          const { chart, audio } = await openSet(zip.bytes, difficulty, parseGround);
          const buffer = await decode(audio);
          song = { id, begin: (best) => ground.start(chart, buffer, best) };
        } else {
          const { chart, audio } = await openSet(zip.bytes, difficulty, parseChart);
          const buffer = await decode(audio);
          song = { id, begin: (best) => engine.start(chart, buffer, best) };
        }
      }
      if (signal.aborted) return;
      store.song = song;
      setPaused(false);
      setScreen({ name: "play", set });
      root.current?.focus({ preventScroll: true });
      if (store.ground) engine.rest();
      rememberPlayed(folderTarget, game, set);
      song.begin(useSaves.getState().saves[song.id]?.score ?? 0);
      // [cheesecake] the window was left while the song loaded, so no blur is coming to pause it
      const page = root.current?.ownerDocument;
      if (page && (page.hidden || !page.hasFocus() || !root.current?.isConnected)) {
        store.player?.pause();
        setPauseAt(0);
        setPaused(true);
      }
    } catch (error) {
      if (signal.aborted) return;
      setSearch((from) =>
        from !== null && "sets" in from && isMissing(set.id)
          ? { ...from, sets: from.sets.filter(({ id }) => id !== set.id) }
          : from,
      );
      setScreen({ name: "problem", set, problem: problemOf(error) });
    }
  };

  const pickInput = (trackpad: boolean) => {
    saveTrackpadOn(trackpad, game);
    setPadWanted(trackpad);
  };

  const leaveSetup = () => {
    setRebinding(null);
    setSetup(null);
    setOutcome(null);
    root.current?.focus({ preventScroll: true });
  };

  const deviceName = byPhone ? "phone" : "pad";
  const keepFit = (next: Fit) => {
    // the lanes are drawn on the phone, so they stay where they are
    const kept = byPhone ? { ...next, left: PHONE_FIT.left, right: PHONE_FIT.right } : next;
    saveFit(kept, byPhone);
    setFits((from) => ({ ...from, [deviceName]: kept }));
  };
  const keepDrum = (next: DrumFit) => {
    saveDrum(next, byPhone);
    setDrums((from) => ({ ...from, [deviceName]: next }));
  };

  const endPractice = (next: Outcome | null) => {
    kept.current.ground?.stop();
    kept.current.sound?.stopSong();
    kept.current.engine?.menu();
    setPractice(null);
    setOutcome(next);
    root.current?.focus({ preventScroll: true });
  };
  const practised = useStableCallback(endPractice);

  const startPractice = (run: "measure" | "try") => {
    const { abort, engine, ground, sound } = kept.current;
    if (!engine || !sound || device === null) return;
    abort?.abort();
    root.current?.focus({ preventScroll: true });
    // it takes the floor from a song that is paused behind the setup
    if (screen.name !== "songs") setScreen({ name: "levels", set: screen.set });
    setPaused(false);
    setPractice(run);
    const title = run === "measure" ? gt`Calibration` : gt`Test run`;
    if (!ground) {
      const beats = drumPractice(title);
      engine.start(beats, sound.beats(drumBeats(beats)), 0, {
        done: ({ good, ok, bad }, taps) =>
          practised({ hits: good + ok, of: good + ok + bad, late: lateness(beats, taps) }),
      });
      return;
    }
    engine.rest();
    const chart = practiceChart(title);
    ground.start(chart, sound.beats(practiceBeats(chart)), 0, {
      blind: run === "measure",
      done: ({ good, ok, bad }, samples, traces) => {
        if (run === "try") return practised({ hits: good + ok, of: good + ok + bad });
        const found = fitTo(chart, samples, traces);
        if (found !== null) keepFit(found);
        practised(found === null ? "unclear" : "fitted");
      },
    });
  };

  const setKeys = (next: KeyRange) => {
    saveRange(next);
    setRange(next);
    kept.current.ground?.setKeys(layoutKeys(next));
    leaveSetup();
    setup?.next?.();
  };

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const { abort, engine, ground, sound } = kept.current;
    abort?.abort();
    ground?.stop();
    engine?.destroy();
    sound?.close();
    if (root.current) root.current.dataset.closing = "";
    const done = () => {
      closeTaiko(threadRef, game);
      onClosed();
    };
    if (reducedMotion) done();
    else window.setTimeout(done, SHRINK_MS);
  };

  const back = () => {
    const { engine, ground, sound, abort } = kept.current;
    if (screen.name === "songs") return close();
    sound?.blip("back");
    say();
    abort?.abort();
    ground?.stop();
    if (screen.name === "play" || screen.name === "results") engine?.menu();
    setPaused(false);
    const toSongs = screen.name === "levels" || isMissing(screen.set.id);
    setScreen(toSongs ? { name: "songs" } : { name: "levels", set: screen.set });
  };

  const pause = () => {
    if (practice !== null) return endPractice(null);
    if (screen.name !== "play") return;
    kept.current.player?.pause();
    if (!paused) setPauseAt(0);
    setPaused(true);
  };

  const visited = useEffectEvent((here: boolean) => {
    if (closing.current) return;
    if (!here) pause();
    kept.current.engine?.hide(!here);
    if (here)
      (screen.name === "songs" ? searchInput : root).current?.focus({ preventScroll: true });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the sound and the frame loop stop while another chat is on screen
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- a song pauses the moment another chat covers it
    visited(!away);
    return () => visited(false);
  }, [away]);

  const goOn = () => {
    setPaused(false);
    root.current?.focus({ preventScroll: true });
    kept.current.player?.resume();
  };

  const pauseChoices = [
    { label: gt`Resume`, act: goOn },
    { label: gt`Retry`, act: () => screen.name === "play" && void load(screen.set, level) },
    { label: gt`Change difficulty`, act: () => back() },
    { label: gt`Leave the game`, act: close },
  ];
  /** Escape: the pause menu during a song, one step back anywhere else. */
  const escape = () => {
    if (screen.name !== "play") back();
    else if (paused) goOn();
    else if (!kept.current.engine?.skipFinale()) pause();
  };

  const pickTab = (next: SongTab) => {
    if (next === tab) return;
    kept.current.sound?.blip("move");
    setPointed(null);
    setRoll(null);
    setTab(next);
  };

  const tick = useStableCallback(() => kept.current.sound?.blip("move"));
  const landed = useStableCallback(() => {
    setRoll(null);
    kept.current.sound?.blip("choose");
    say();
  });
  const random =
    sets === null || sets.length < 2
      ? null
      : () => {
          const other = Math.floor(Math.random() * (sets.length - 1));
          const next = other >= highlight ? other + 1 : other;
          const from = wheelStart(highlight, sets.length);
          setPointed(null);
          setHighlight(next);
          if (reducedMotion) return landed();
          setRoll({
            passing: [
              ...sets.slice(from, from + WHEEL_ROWS),
              ...Array.from(
                { length: ROLL_ROWS },
                () => sets[Math.floor(Math.random() * sets.length)]!,
              ),
            ],
          });
        };

  const favour = () => {
    if (roll) return;
    const set = pointed ?? sets?.[highlight];
    if (!set) return;
    kept.current.sound?.blip("choose");
    toggleFavourite(folderTarget, game, set);
    if (tab === "favourites") setPointed(null);
  };

  const move = (step: number) => {
    setPointed(null);
    setRoll(null);
    const count =
      screen.name === "songs"
        ? (sets?.length ?? 0)
        : screen.name === "levels"
          ? screen.set.difficulties.length
          : 0;
    const at = screen.name === "songs" ? highlight : level;
    const next = Math.min(count - 1, Math.max(0, at + step));
    if (count === 0 || next === at) return;
    kept.current.sound?.blip("move");
    if (screen.name === "songs") setHighlight(next);
    else setLevel(next);
  };

  const confirm = () => {
    if (roll) return landed();
    if (screen.name === "songs") {
      // [cheesecake] until the search is answered, the list still shows the words before
      const set = list?.words === wordsOf(query) ? sets?.[highlight] : undefined;
      if (set) chooseSet(set);
    } else if (screen.name === "levels") void load(screen.set, level);
    else if (screen.name === "results" || screen.name === "problem") void load(screen.set, level);
  };

  const bind = (kind: NoteKind, code: string) => {
    const other = kind === "don" ? "ka" : "don";
    // taking the other key's place swaps the two, so they never match
    const next = { ...prefs, [kind]: code, ...(prefs[other] === code && { [other]: prefs[kind] }) };
    setPrefs(next);
    savePrefs(next);
  };

  const holdsFocus = (target: EventTarget | null) =>
    target instanceof Element &&
    (root.current?.contains(target) === true ||
      target.closest('[data-slot="popover-popup"]') !== null);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const active = root.current?.ownerDocument.activeElement;
    const inside = active != null && root.current?.contains(active) === true;
    if (inside && rebinding !== null) {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat || ["Control", "Alt", "Meta", "Shift"].includes(event.key)) return;
      if (event.code !== "Escape") {
        if (RESERVED_KEYS.has(event.code)) return;
        bind(rebinding, event.code);
      }
      setRebinding(null);
      return;
    }
    // the other setups listen for themselves
    if (setup !== null && practice === null) {
      if (!inside || game !== "taiko" || device !== null) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const enter = event.code === "Enter" || event.code === "NumpadEnter";
      const kind = event.code === prefs.don ? "don" : event.code === prefs.ka ? "ka" : null;
      if (event.code !== "Escape" && !enter && kind === null) return;
      if (enter && active.tagName === "BUTTON") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (kind === null) return leaveSetup();
      light_(kind);
      kept.current.sound?.hit(kind);
      return;
    }
    if (closing.current || !active || !root.current?.contains(active)) return;
    const { code } = event;
    if (picking && isFavouriteKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) favour();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // Escape elsewhere stops the running agent, so every key the game uses stops here
    const take = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (practice !== null) {
      take();
      if (code === "Escape" && !event.repeat) endPractice(null);
      return;
    }
    if (code === "Escape") {
      take();
      if (!event.repeat) escape();
      return;
    }
    const typing = active === searchInput.current;
    const onButton = active.tagName === "BUTTON";
    const drum: NoteKind | null = code === prefs.don ? "don" : code === prefs.ka ? "ka" : null;
    const enter = code === "Enter" || code === "NumpadEnter";
    if (screen.name === "play") {
      const { ground } = kept.current;
      if (!paused && ground?.key(code, true, event.repeat, event.timeStamp)) return take();
      if (!paused && ground && (code === "ArrowLeft" || code === "ArrowRight")) {
        take();
        return ground.changeSpeed(code === "ArrowRight" ? 1 : -1);
      }
      if (enter && kept.current.engine?.skipFinale()) return take();
      if (paused) {
        const last = pauseChoices.length - 1;
        const up = code === "ArrowUp" || (drum === "don" && !ground);
        if (up || code === "ArrowDown" || (drum === "ka" && !ground)) {
          take();
          setPauseAt((at) => (up ? (at === 0 ? last : at - 1) : at === last ? 0 : at + 1));
        } else if (code === "Space" || enter) {
          take();
          if (!event.repeat) pauseChoices[pauseAt]!.act();
        }
      } else if (drum !== null && !ground) {
        take();
        if (!event.repeat) kept.current.engine?.press(drum, event.timeStamp);
      } else if (code === "ArrowUp" || code === "ArrowDown") {
        take();
        setVolume(useSound.getState().volume + (code === "ArrowUp" ? 0.05 : -0.05));
        kept.current.player?.showVolume(Math.round(useSound.getState().volume * 100));
      }
      return;
    }
    if (enter) {
      if (onButton) return;
      take();
      if (!event.repeat) confirm();
      return;
    }
    // with words in the search field these two move its cursor
    if (picking && query === "" && !event.shiftKey) {
      const side = code === "ArrowLeft" ? -1 : code === "ArrowRight" ? 1 : 0;
      if (side !== 0) {
        take();
        const next = TABS[TABS.indexOf(tab) + side];
        if (next !== undefined) pickTab(next);
        return;
      }
    }
    const [less, more] =
      screen.name === "levels" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    let step = code === less ? -1 : code === more ? 1 : 0;
    if (drum !== null && !typing) {
      step = drum === "don" ? -1 : 1;
      kept.current.engine?.press(drum, event.timeStamp);
    }
    if (step === 0) return;
    take();
    move(step);
  });

  const onKeyUp = useEffectEvent((event: KeyboardEvent) => {
    kept.current.ground?.key(event.code, false, false, event.timeStamp);
  });
  const onAway = useEffectEvent(() => pause());
  const { watchPause } = phone;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the pause button is on the phone
  useEffect(() => watchPause(() => onAway()), [watchPause]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window listeners: the keys while the stage has focus, and pausing when the window goes away
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => onKey(event);
    const away = () => onAway();
    const hidden = () => {
      if (document.hidden) onAway();
    };
    const keyup = (event: KeyboardEvent) => onKeyUp(event);
    window.addEventListener("keydown", keydown, true);
    window.addEventListener("keyup", keyup, true);
    window.addEventListener("blur", away);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keydown", keydown, true);
      window.removeEventListener("keyup", keyup, true);
      window.removeEventListener("blur", away);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);

  const speech =
    screen.name === "songs"
      ? gt`Pick a song!`
      : screen.name === "levels"
        ? gt`How hard?`
        : screen.name === "loading"
          ? gt`Getting it ready...`
          : screen.name === "problem"
            ? gt`Oh no...`
            : screen.name === "results"
              ? screen.summary.cleared
                ? gt`You did it!`
                : gt`So close! Once more?`
              : null;

  const cap = (kind: NoteKind) => {
    const name = keyName(prefs[kind]);
    const shown = rebinding === kind ? "?" : name;
    const room = Math.max(5, shown.length + 2);
    const line = "-".repeat(room);
    const middle = shown.padStart(Math.ceil((room + shown.length) / 2)).padEnd(room);
    return (
      <button
        type="button"
        ref={(element) => {
          caps.current[kind] = element;
        }}
        data-taiko-cap={kind}
        aria-label={
          kind === "don"
            ? gt`Red key: ${{ name }}. Press to change it.`
            : gt`Blue key: ${{ name }}. Press to change it.`
        }
        onClick={() => {
          setRebinding(kind);
          root.current?.focus({ preventScroll: true });
        }}
      >
        <span aria-hidden>{`.${line}.\n|${middle}|\n'${line}'`}</span>
        <small>
          {rebinding === kind ? <T>press a key</T> : kind === "don" ? <T>RED</T> : <T>BLUE</T>}
        </small>
      </button>
    );
  };

  return (
    <section
      ref={root}
      tabIndex={-1}
      // keeps the app from sending typed keys to the message box
      role="application"
      aria-label={game === "taiko" ? gt`Taiko drum game` : gt`Chunithm lane game`}
      data-taiko-stage
      data-wide={wide || undefined}
      onBlur={(event) => {
        if (!holdsFocus(event.relatedTarget)) pause();
      }}
    >
      <div data-taiko-panel>
        <GlassPane part="box" />
        <div
          data-taiko-view
          ref={view}
          style={{ cursor: padOn && !byPhone && playing ? "none" : undefined }}
        >
          <canvas ref={art} data-taiko-art aria-hidden />
          <canvas ref={lettering} aria-hidden />
          {game === "chunithm" && (
            <canvas
              ref={floor}
              data-taiko-floor
              aria-hidden
              hidden={screen.name !== "play" && practice === null}
              style={{ cursor: padOn && playing ? "none" : undefined }}
              onContextMenu={(event) => {
                if (padOn) event.preventDefault();
              }}
              onPointerDown={(event) => {
                // keeps the keys working
                event.preventDefault();
                // [cheesecake] taps on the pad arrive as clicks as well
                if (padOn && event.pointerType === "mouse") return;
                event.currentTarget.setPointerCapture(event.pointerId);
                const { offsetX, offsetY, timeStamp } = event.nativeEvent;
                kept.current.ground?.touch(event.pointerId, offsetX, offsetY, timeStamp);
              }}
              onPointerMove={({ pointerId, nativeEvent }) =>
                kept.current.ground?.drag(
                  pointerId,
                  nativeEvent.offsetX,
                  nativeEvent.offsetY,
                  nativeEvent.timeStamp,
                )
              }
              onPointerUp={(event) => kept.current.ground?.lift(event.pointerId, event.timeStamp)}
              onPointerCancel={(event) =>
                kept.current.ground?.lift(event.pointerId, event.timeStamp)
              }
            />
          )}
          {practice !== null ? null : setup !== null ? (
            game === "taiko" ? (
              device === null ? (
                <div
                  data-taiko-paused
                  data-taiko-setup
                  role="dialog"
                  aria-label={gt`Set up the drum`}
                >
                  <Box>
                    {mayHaveTrackpad(folderTarget) && (
                      <InputChoice trackpad={padWanted} onPick={pickInput} />
                    )}
                    <p>
                      {!padWanted ? (
                        <T>Try your two keys, or pick one below to change it.</T>
                      ) : padDenied ? null : padless ? (
                        <T>No touchpad was found. Play with the keys, or with a phone.</T>
                      ) : (
                        <T>Looking for the touchpad...</T>
                      )}
                    </p>
                    {padDenied && <PadDenied />}
                    {!padWanted && (
                      <div data-taiko-caps>
                        {cap("don")}
                        {cap("ka")}
                      </div>
                    )}
                    <div>
                      <Button size="xs" onClick={leaveSetup}>
                        <T>Done (Enter)</T>
                      </Button>
                    </div>
                  </Box>
                </div>
              ) : (
                <DrumSetup
                  pad={device}
                  phone={byPhone}
                  watch={watchSetup}
                  fit={drum}
                  outcome={outcome}
                  endsSong={screen.name === "play"}
                  usual={byPhone ? PHONE_DRUM : USUAL_DRUM}
                  onTry={() => startPractice("try")}
                  onFit={(next) => {
                    keepDrum(next);
                    setOutcome(null);
                  }}
                  choice={byPhone ? null : <InputChoice trackpad onPick={pickInput} />}
                  onDone={leaveSetup}
                  onCancel={leaveSetup}
                />
              )
            ) : device !== null ? (
              <TrackpadSetup
                pad={device}
                phone={byPhone}
                watch={watchSetup}
                fit={fit}
                outcome={outcome}
                endsSong={screen.name === "play"}
                onPractice={startPractice}
                onReset={
                  fit === (byPhone ? PHONE_FIT : USUAL_FIT)
                    ? null
                    : () => {
                        keepFit(byPhone ? PHONE_FIT : USUAL_FIT);
                        setOutcome(null);
                      }
                }
                choice={byPhone ? null : <InputChoice trackpad onPick={pickInput} />}
                onDone={() => {
                  leaveSetup();
                  setup.next?.();
                }}
                onCancel={leaveSetup}
              />
            ) : (
              <KeySetup
                saved={range}
                choice={
                  pad ? (
                    <InputChoice trackpad={false} onPick={pickInput} />
                  ) : padDenied ? (
                    <PadDenied />
                  ) : null
                }
                onDone={setKeys}
                onCancel={leaveSetup}
              />
            )
          ) : screen.name === "play" ? (
            paused ? (
              <PauseMenu choices={pauseChoices} highlight={pauseAt} onHighlight={setPauseAt} />
            ) : null
          ) : (
            <div data-taiko-menu style={{ left: menuLeft }}>
              {speech === null ? null : <Bubble>{speech}</Bubble>}
              {screen.name === "songs" ? (
                <SongWheel
                  inputRef={searchInput}
                  game={game}
                  tab={tab}
                  onTab={(next) => {
                    pickTab(next);
                    searchInput.current?.focus({ preventScroll: true });
                  }}
                  onPoint={setPointed}
                  query={query}
                  sets={sets}
                  looking={
                    list !== null &&
                    (list.words !== wordsOf(query) || (list.words === "" && list.order !== order))
                  }
                  checked={more === null ? null : more.sets.length}
                  problem={
                    tab === "all" && search !== null && "problem" in search ? search.problem : null
                  }
                  highlight={highlight}
                  roll={roll}
                  onRandom={random}
                  onTick={tick}
                  onLanded={landed}
                  onQuery={(next) => {
                    setRoll(null);
                    setQuery(next);
                    setPointed(null);
                    setPlaces(TOP);
                  }}
                  onStep={move}
                  onChoose={chooseSet}
                  onRetry={() => {
                    setSearch(null);
                    setAttempt((count) => count + 1);
                  }}
                />
              ) : screen.name === "levels" ? (
                <Levels
                  set={screen.set}
                  highlight={level}
                  onHighlight={setLevel}
                  onStep={move}
                  onChoose={(index) => void load(screen.set, index)}
                  onBack={back}
                />
              ) : screen.name === "loading" ? (
                <Loading game={game} done={screen.done} />
              ) : screen.name === "problem" ? (
                <Box className="m-auto">
                  <p role="alert">{problemText(screen.problem)}</p>
                  <div className="flex gap-2">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => void load(screen.set, level)}
                    >
                      <T>Try again</T>
                    </Button>
                    <Button size="xs" variant="ghost" onClick={back}>
                      <T>Back (Esc)</T>
                    </Button>
                  </div>
                </Box>
              ) : (
                <Results
                  game={game}
                  summary={screen.summary}
                  best={screen.best}
                  isNew={screen.isNew}
                  style={style}
                  light={light}
                  onAgain={() => void load(screen.set, level)}
                  onBack={back}
                />
              )}
            </div>
          )}
        </div>
        <div data-taiko-corner>
          {folderTarget !== null && <PhoneControl phone={phone} />}
          <TaikoEvilControl />
          <TaikoStyleControl />
          <TaikoWidthControl />
          <VolumeControl />
          <Button size="icon-sm" variant="ghost" aria-label={gt`Close the game`} onClick={close}>
            <XIcon aria-hidden />
          </Button>
        </div>
        <div data-taiko-keys>
          {game === "taiko" ? (
            <>
              {device !== null && playing ? (
                <span>
                  {practice === "measure" && !byPhone ? (
                    <T>
                      On each beat: red is the half circle at the bottom of the pad, blue around it.
                    </T>
                  ) : (
                    <T>Red: tap the half circle at the bottom. Blue: tap around it.</T>
                  )}
                </span>
              ) : (
                <span>{gt`Red: ${{ red: keyName(prefs.don) }}. Blue: ${{ blue: keyName(prefs.ka) }}.`}</span>
              )}
            </>
          ) : (
            <>
              <span>
                {practice === null && byPhone ? (
                  <T>
                    Green arrows: flick up. Red: flick down. Note speed: left and right on the
                    keyboard.
                  </T>
                ) : practice === null ? (
                  <T>
                    Green arrows: Space, or swipe up. Red: Space, or swipe down. Note speed: left
                    and right.
                  </T>
                ) : (
                  <T>
                    Tap each bar on the beat, follow the trail with one finger, then flick: forward
                    at green arrows, back at red ones.
                  </T>
                )}
              </span>
            </>
          )}
          <Button
            size="xs"
            variant="outline"
            disabled={setup !== null}
            onClick={() => {
              pause();
              root.current?.focus({ preventScroll: true });
              setSetup({ next: null });
            }}
          >
            {byPhone ? (
              <T>Set phone</T>
            ) : (padless && !padDenied) || !mayHaveTrackpad(folderTarget) ? (
              <T>Set keys</T>
            ) : (
              <T>Set keys or trackpad</T>
            )}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={
              practice !== null ? () => endPractice(null) : setup === null ? escape : leaveSetup
            }
          >
            {screen.name === "play" && setup === null ? <T>Esc pause</T> : <T>Esc back</T>}
          </Button>
        </div>
      </div>
    </section>
  );
}
