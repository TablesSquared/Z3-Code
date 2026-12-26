import "./wallpaper.css";

import { useAtomValue } from "@effect/atom-react";
import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "../../../hooks/useStableCallback";
import { useTheme } from "../../../hooks/useTheme";
import { isEditableFocused } from "../../../lib/editableFocus";
import { cn } from "../../../lib/utils";
import { useEnvironment } from "../../../state/environments";
import { primaryEnvironmentIdAtom } from "../../../state/primaryEnvironment";
import { usePreparedConnection } from "../../../state/session";
import { DIVE_SECONDS } from "./engine/dive";
import type { RunningScene } from "./engine/runtime";
import { FeedMenu, type Food } from "./FeedMenu";
import { scanFolders, useFolders } from "./folderWallpapers";
import { LookPicture, LookShade, useLookImage } from "./LookPicture";
import { calmTransitions } from "../../../lib/calmTransitions";
import { DEFAULT_ACCENT, isPond, paneOf, readableOn, useWallpaper, type Look } from "./looks";
import { scanMods } from "../../store";
import { useTaikoStore } from "../taiko/store";
import { isOpenSpace } from "./openSpace";
import { SceneView, type SceneSink } from "./SceneView";

function Layer({
  look,
  dark,
  koi,
  leaving,
  onRunning,
  onSettled,
}: {
  look: Look;
  dark: boolean;
  koi: number;
  leaving: boolean;
  onRunning: SceneSink;
  onSettled: () => void;
}) {
  const image = useLookImage(look);
  // The look before this one stays until the picture is here.
  if (image === undefined) return null;
  return (
    <div
      data-look-layer={leaving ? "leaving" : "entering"}
      className="absolute inset-0"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onSettled();
      }}
    >
      <LookPicture look={look} image={image} dark={dark} />
      {look.scene === undefined ? null : (
        <SceneView
          key={look.scene}
          sceneId={look.scene}
          dark={dark}
          accent={look.accent ?? DEFAULT_ACCENT}
          dim={look.dim}
          koi={isPond(look.scene) ? koi : 0}
          loud={!leaving}
          onRunning={onRunning}
        />
      )}
      <LookShade look={look} dark={dark} />
    </div>
  );
}

const ACCENT_REST_MS = 120;

/** Nobody looks at the wallpaper, so nothing needs to move. */
const isAway = () => document.hidden || !document.hasFocus() || useTaikoStore.getState().playing;

/** Without input for this long, the picture stands still until the next. */
const IDLE_MS = 60_000;

const SCAN_REST_MS = 3000;

/** Reads the wallpapers folder when T3 Code connects, and again when the user comes back to it. */
function useFolderSync(): void {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const root = useEnvironment(environmentId)?.serverConfig?.scratchWorkspaceRoot;
  const connection = usePreparedConnection(environmentId);
  const httpBaseUrl = connection._tag === "Some" ? connection.value.httpBaseUrl : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the folder is on disk, and nothing tells when it changes
  useEffect(() => {
    if (environmentId === null || !root || httpBaseUrl === null) return;
    useFolders.setState({ target: { environmentId, root, httpBaseUrl } });
    let last = 0;
    const scan = () => {
      if (Date.now() - last < SCAN_REST_MS) return;
      last = Date.now();
      void scanFolders().catch(() => {});
      void scanMods().catch(() => {});
    };
    scan();
    window.addEventListener("focus", scan);
    return () => {
      window.removeEventListener("focus", scan);
      useFolders.setState({ target: null });
    };
  }, [environmentId, root, httpBaseUrl]);
}

/** Shows the chosen look behind the whole window, and morphs from one look to the next. */
export function WallpaperBackdrop() {
  const { looks, activeId, koi } = useWallpaper();
  useFolderSync();
  const dark = useTheme().resolvedTheme === "dark";
  const [layers, setLayers] = useState<{
    readonly shown: string | null;
    readonly old: string | null;
  }>({ shown: activeId, old: null });
  if (layers.shown !== activeId) setLayers({ shown: activeId, old: layers.shown });
  const active = looks.find(({ id }) => id === activeId) ?? null;
  const old = looks.find(({ id }) => id === layers.old && id !== activeId) ?? null;
  const hasLook = active !== null;
  const accent = active?.accent;
  const accentShown = useRef(false);
  const sidebarStyle = active === null ? undefined : paneOf(active, "sidebar").style;
  const rightStyle = active === null ? undefined : paneOf(active, "right").style;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the root element's attributes belong to no component
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-look", hasLook);
    for (const [part, style] of [
      ["data-look-sidebar", sidebarStyle],
      ["data-look-right", rightStyle],
    ] as const) {
      if (style === undefined) root.removeAttribute(part);
      else root.setAttribute(part, style);
    }
  }, [hasLook, sidebarStyle, rightStyle]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the root element's variables belong to no component
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      calmTransitions();
      root.toggleAttribute("data-look-accent", accent !== undefined);
      if (accent === undefined) return;
      root.style.setProperty("--look-accent", accent);
      root.style.setProperty("--look-accent-text", readableOn(accent));
    };
    if (!accentShown.current) {
      accentShown.current = true;
      apply();
      return;
    }
    // [cheesecake] this restyles the whole app, so it waits until the color picker rests
    const timer = window.setTimeout(apply, ACCENT_REST_MS);
    return () => window.clearTimeout(timer);
  }, [accent]);

  const running = useRef(new Set<RunningScene>());
  const onRunning = useStableCallback((scene: RunningScene) => {
    running.current.add(scene);
    scene.pause(isAway());
    return () => void running.current.delete(scene);
  });
  const feedKoi = useStableCallback((x: number, y: number, food: Food) => {
    for (const scene of running.current) {
      scene.feed(x, y, food === "clipboard" ? food : undefined);
    }
  });
  const feeds = active?.scene !== undefined && active.scene !== "snow";
  // [cheesecake] koi alone get the menu; the black hole and the user's own scenes keep the plain click
  const hasFeedMenu = isPond(active?.scene) || (koi > 0 && !feeds);
  const canFeed = useStableCallback(() => feeds && !hasFeedMenu);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the scenes lie under the page and hear the pointer through the window
  useEffect(() => {
    const scenes = running.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let last: { readonly x: number; readonly y: number } | null = null;
    let inputAt = performance.now();
    let idle = false;
    let timer = window.setTimeout(() => checkIdle(), IDLE_MS);
    const move = ({ clientX: x, clientY: y }: PointerEvent) => {
      // [cheesecake] a resting scene draws nothing, so what the pointer leaves in it would pile up
      if (isAway()) return;
      for (const scene of scenes) scene.move(x, y, x - (last?.x ?? x), y - (last?.y ?? y));
      last = { x, y };
    };
    // T3 Code sends what is typed anywhere to the message box, so a click gives the keys to the scene.
    let hasKeys = false;
    const press = (event: PointerEvent) => {
      const isOpen = isOpenSpace(event.target);
      hasKeys = isOpen;
      if (event.button !== 0 || !isOpen) return;
      for (const scene of scenes) scene.press(event.clientX, event.clientY);
    };
    const feed = (event: MouseEvent) => {
      if (event.defaultPrevented || still.matches || !canFeed() || !isOpenSpace(event.target))
        return;
      event.preventDefault();
      for (const scene of scenes) scene.feed(event.clientX, event.clientY);
    };
    const key = (event: KeyboardEvent) => {
      if (!hasKeys || event.ctrlKey || event.metaKey || event.altKey || isEditableFocused()) return;
      for (const scene of scenes) {
        if (!scene.keys().includes(event.code)) continue;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) scene.key(event.code, event.type === "keydown");
      }
    };
    let diving = 0;
    const rest = () => {
      const away = isAway();
      const dives = useWallpaper.getState().koiDive && !useTaikoStore.getState().playing;
      if (!away && !idle) {
        window.clearTimeout(diving);
        diving = 0;
      }
      for (const scene of scenes) {
        const stops = away || (idle && scene.isHeard?.() !== true);
        if (scene.canDive !== true || !dives || !stops) {
          if (!stops && scene.canDive === true) scene.command("surface");
          scene.pause(stops);
        } else if (document.hidden) {
          scene.command("under");
          scene.pause(true);
        } else if (diving === 0) scene.command("dive");
      }
      if (dives && (away || idle) && diving === 0) {
        // [cheesecake] an empty pond costs nothing, so it stops once the last koi is down
        diving = window.setTimeout(
          () => {
            for (const scene of scenes) if (scene.canDive === true) scene.pause(true);
          },
          DIVE_SECONDS * 1000 + 300,
        );
      }
    };
    const checkIdle = () => {
      const left = inputAt + IDLE_MS - performance.now();
      if (left > 0) {
        timer = window.setTimeout(checkIdle, left);
        return;
      }
      idle = true;
      rest();
    };
    const wake = () => {
      inputAt = performance.now();
      if (!idle) return;
      idle = false;
      timer = window.setTimeout(checkIdle, IDLE_MS);
      rest();
    };
    const unsubscribe = useTaikoStore.subscribe((state, old) => {
      if (state.playing !== old.playing) rest();
    });
    const inputs = ["pointermove", "pointerdown", "keydown", "wheel", "focus"] as const;
    for (const input of inputs) {
      window.addEventListener(input, wake, { capture: true, passive: true });
    }
    window.addEventListener("focus", rest);
    window.addEventListener("blur", rest);
    document.addEventListener("visibilitychange", rest);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", press, { passive: true });
    window.addEventListener("contextmenu", feed);
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
      window.clearTimeout(diving);
      for (const input of inputs) window.removeEventListener(input, wake, { capture: true });
      window.removeEventListener("focus", rest);
      window.removeEventListener("blur", rest);
      document.removeEventListener("visibilitychange", rest);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", press);
      window.removeEventListener("contextmenu", feed);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
    };
  }, [canFeed]);

  const stray =
    koi > 0 && !isPond(active?.scene) ? (
      <SceneView
        key="stray"
        sceneId="stray"
        dark={dark}
        accent={DEFAULT_ACCENT}
        dim={0.3}
        koi={koi}
        onRunning={onRunning}
      />
    ) : null;
  const settled = () => setLayers({ shown: activeId, old: null });
  return (
    <>
      {hasFeedMenu ? <FeedMenu onFeed={feedKoi} /> : null}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        {[old, active].map((look) =>
          look === null ? null : (
            <Layer
              key={look.id}
              look={look}
              dark={dark}
              koi={koi}
              leaving={look === old && active === null}
              onRunning={onRunning}
              onSettled={settled}
            />
          ),
        )}
        {active === null ? null : stray}
      </div>
      {/* Without a look the page is not clear, so the koi swims over it. */}
      {active === null && stray !== null ? (
        <div
          className={cn(
            "pointer-events-none fixed inset-0 z-60",
            dark ? "mix-blend-lighten" : "mix-blend-darken",
          )}
        >
          {stray}
        </div>
      ) : null}
    </>
  );
}
