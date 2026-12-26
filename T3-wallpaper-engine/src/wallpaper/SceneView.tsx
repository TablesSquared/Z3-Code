import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "../../../hooks/useStableCallback";
import { cn } from "../../../lib/utils";
import { mountScene, type RunningScene, type Scene, type SoundRequest } from "./engine/runtime";
import { mountSandbox } from "./engine/sandbox";
import { isFromFolder } from "./folderFormat";
import { useFolders } from "./folderWallpapers";
import { canvasFor, isPond, useWallpaper, type Renderer, type SceneId } from "./looks";
import type { SceneSound } from "./sceneSound";

/** Names the user's scene that is starting. Still there at the next start: it froze the window. */
const STARTING_KEY = "t3code:wallpaper:starting";

const startingScene = {
  set: (id: SceneId) => window.localStorage.setItem(STARTING_KEY, id),
  clear: () => window.localStorage.removeItem(STARTING_KEY),
};
// [cheesecake] a window that can still say goodbye is not frozen, only closed early
window.addEventListener("pagehide", startingScene.clear);
/** Read once: later, the name can also be of a scene that starts in the preview right now. */
let frozenScene = window.localStorage.getItem(STARTING_KEY);

// [cheesecake] loaded only when a pond is shown
const loadSceneSound = () => import("./sceneSound");
const loadKoi = () => import("./engine/koi");
const BUILT_IN: Readonly<Record<string, () => Promise<Scene>>> = {
  snow: async () => (await import("./engine/snow")).snow,
  hole: async () => (await import("./engine/blackHole")).blackHole,
  koi: async () => (await loadKoi()).koiPond,
  koi2: async () => (await import("./engine/lilyPond")).lilyPond,
  stray: async () => (await loadKoi()).strayKoi,
};

export type SceneSink = (scene: RunningScene) => () => void;

interface SceneViewProps {
  sceneId: SceneId;
  dark: boolean;
  accent: string;
  /** The look's dim, so a bright scene does not hide the text over it. */
  dim?: number;
  /** How many koi were asked for. */
  koi?: number;
  /** Its sound files may be heard; the settings' preview stays silent. */
  loud?: boolean;
  /** Gets the running scene and returns what to do when it stops. */
  onRunning?: SceneSink;
}

/** Draws a scene over its container. `stray` is the pond with only the koi of `/koi`. */
export function SceneView(props: SceneViewProps) {
  const renderer = useWallpaper((state) => state.renderer);
  // a canvas keeps the renderer it started with, so another one needs a new canvas
  return <MountedScene key={renderer} renderer={renderer} {...props} />;
}

function MountedScene({
  renderer,
  sceneId,
  dark,
  accent,
  dim = 0,
  koi = 0,
  loud = false,
  onRunning,
}: SceneViewProps & { readonly renderer: Renderer }) {
  const fps = useWallpaper((state) => state.fps);
  const code = useWallpaper((state) => state.scenes.find(({ id }) => id === sceneId)?.code);
  const images = useFolders((state) => state.images[sceneId]);
  const waits = isFromFolder(sceneId) && images === undefined;
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [running, setRunning] = useState<RunningScene | null>(null);
  const spawned = useRef(0);
  const isClear = sceneId === "koi" || sceneId === "stray";

  const colors = useStableCallback(() => ({
    dark,
    accent,
    fps,
    canvas: canvasFor(renderer),
    still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  }));
  const register = useStableCallback((scene: RunningScene) => onRunning?.(scene));

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a scene is a running program outside React
  useEffect(() => {
    let left = false;
    let scene: RunningScene | null = null;
    let unregister: (() => void) | undefined;
    let sound: Promise<SceneSound> | undefined;
    let resting = false;
    const onSound = (request: SoundRequest) => {
      sound ??= loadSceneSound().then(({ openSceneSound }) => {
        const opened = openSceneSound(sceneId, (level, at) => scene?.hear(level, at));
        opened.pause(resting);
        return opened;
      });
      void sound.then((open) => !left && open.ask(request)).catch(() => {});
    };
    const problem = (sceneProblem: string | null) => useWallpaper.setState({ sceneProblem });
    const run = (next: RunningScene) => {
      scene = next;
      spawned.current = 0;
      unregister = register(next);
      setRunning(next);
    };
    const load = BUILT_IN[sceneId];
    if (load !== undefined) {
      void load()
        .then((create) => {
          if (left || canvas.current === null) return;
          const mounted = mountScene(canvas.current, create, { ...colors(), onError: problem });
          run({ ...mounted, canDive: isPond(sceneId) || sceneId === "stray" });
        })
        .catch((error: unknown) => problem(String(error)));
    } else if (code !== undefined && frame.current !== null && !waits) {
      if (frozenScene === sceneId) {
        problem("frozen");
        return;
      }
      startingScene.set(sceneId);
      problem(null);
      const sandbox = mountSandbox(frame.current, code, {
        ...colors(),
        ...(loud ? { onSound } : {}),
        ...(images === undefined ? {} : { images }),
        onReady: startingScene.clear,
        onError: (message) => {
          startingScene.clear();
          void sound?.then((open) => open.close());
          problem(message);
        },
      });
      run({
        ...sandbox,
        isHeard: () => sound !== undefined,
        pause: (paused) => {
          resting = paused;
          sandbox.pause(paused);
          void sound?.then((open) => open.pause(paused));
        },
      });
    }
    return () => {
      left = true;
      unregister?.();
      if (scene !== null && load === undefined) startingScene.clear();
      scene?.stop();
      void sound?.then((open) => open.close());
      setRunning(null);
    };
  }, [sceneId, code, images, waits, loud, colors, register]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the running scene about new colors
  useEffect(() => running?.recolor(dark, accent), [running, dark, accent]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the running scene about a new rate
  useEffect(() => running?.setFps(fps), [running, fps]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands each asked-for koi to the running pond once
  useEffect(() => {
    if (running === null) return;
    for (; spawned.current < koi; spawned.current += 1) running.command("spawn");
    spawned.current = koi;
  }, [running, koi]);

  const className = cn(
    "pointer-events-none absolute inset-0 size-full border-0",
    isClear && (dark ? "mix-blend-lighten" : "mix-blend-darken"),
  );
  const style = { opacity: 1 - dim };
  return BUILT_IN[sceneId] === undefined ? (
    <iframe
      ref={frame}
      sandbox="allow-scripts"
      title={sceneId}
      aria-hidden
      tabIndex={-1}
      className={className}
      // A frame whose color scheme differs from its page's gets a solid background.
      style={{ ...style, colorScheme: "light" }}
    />
  ) : (
    <canvas ref={canvas} aria-hidden className={className} style={style} />
  );
}

/** Lets a scene that froze the window try again. */
export function retryScene(id: SceneId): void {
  startingScene.clear();
  frozenScene = null;
  const { scenes } = useWallpaper.getState();
  // [cheesecake] a new code string restarts the scene
  useWallpaper.setState({
    sceneProblem: null,
    scenes: scenes.map((scene) =>
      scene.id === id ? { ...scene, code: `${scene.code.trimEnd()}\n` } : scene,
    ),
  });
}
