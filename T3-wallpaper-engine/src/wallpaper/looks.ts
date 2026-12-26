import { create } from "zustand";

import { createImageLibrary } from "../../../lib/imageLibrary";
import { randomUUID } from "../../../lib/utils";
import { SCENE_TEMPLATE } from "./engine/sandbox";

export const WALLPAPER_STORAGE_KEY = "t3code:wallpaper:v1";
export const MAX_WALLPAPER_MB = 25;
/** The picture that came with the T3 Code theme. */
export const THEME_IMAGE = "theme";
export const DEFAULT_ACCENT = "#7896a3";

export const wallpaperImages = createImageLibrary(
  "t3code-wallpapers",
  MAX_WALLPAPER_MB * 1024 * 1024,
  3840,
);

/** The adjustable numbers of a look, with their limits and what a new look starts with. */
export const LOOK_RANGES = {
  /** Which part of the picture shows, in percent, as in CSS `object-position`. */
  x: { min: 0, max: 100, initial: 50 },
  y: { min: 0, max: 100, initial: 50 },
  zoom: { min: 1, max: 4, initial: 1 },
  /** How dark the picture and its scene are. */
  dim: { min: 0, max: 0.9, initial: 0.35 },
  /** How strong the fade behind the text in the middle is. */
  shade: { min: 0, max: 0.95, initial: 0.5 },
  /** How far the picture fades into the background color. */
  faint: { min: 0, max: 0.95, initial: 0 },
  blur: { min: 0, max: 40, initial: 0 },
  /** How solid the sidebar is, and with it every panel that has no settings of its own. */
  sidebar: { min: 0, max: 1, initial: 0.45 },
  /** The same for the panels on the right and for the message box, used with `ownPanels`. */
  right: { min: 0, max: 1, initial: 0.6 },
  box: { min: 0, max: 1, initial: 0.72 },
  /** How strongly the tone colors the picture. */
  strength: { min: 0, max: 1, initial: 0.4 },
} as const;
export type LookNumber = keyof typeof LOOK_RANGES;

/** What a panel does to the picture under it: tint, blur, clear glass, or frosted glass. */
export const PANE_STYLES = ["dark", "blur", "glass", "frost"] as const;
export type PaneStyle = (typeof PANE_STYLES)[number];

/** The panels a look can style: the sidebar, what opens on the right, and the message box. */
export const LOOK_PANES = ["sidebar", "right", "box"] as const;
export type LookPane = (typeof LOOK_PANES)[number];

/** Frames per second a scene can be told to keep; `null` lets it choose. */
export const SCENE_RATES = [10, 15, 24, 30, 45, 60, 120] as const;

/** `snow`, `koi`, `koi2`, `hole`, or the id of one of the user's scenes. */
export type SceneId = string;
export const BUILT_IN_SCENES = ["snow", "koi", "koi2", "hole"] as const;
/** The scenes with koi in them, where `/koi` adds one more. */
export const isPond = (scene: SceneId | undefined): boolean => scene === "koi" || scene === "koi2";

/** One saved style: a picture, its colors, and what moves in it. */
export interface Look extends Readonly<Record<LookNumber, number>> {
  readonly id: string;
  readonly name: string;
  /** An id in `wallpaperImages`, or `THEME_IMAGE`. */
  readonly image?: string | undefined;
  readonly tone: string;
  /** Buttons and links; without it the theme's own color stays. */
  readonly accent?: string | undefined;
  readonly scene?: SceneId | undefined;
  /** `dark` if not set. */
  readonly sidebarStyle?: PaneStyle | undefined;
  readonly rightStyle?: PaneStyle | undefined;
  readonly boxStyle?: PaneStyle | undefined;
  /** Every panel has its own settings; without it they all look like the sidebar. */
  readonly ownPanels?: true | undefined;
  /** `/command` in the message box shows this look. */
  readonly command?: string | undefined;
  /** The `wallpaper.json` text this look was read from, if it comes from the wallpapers folder. */
  readonly folder?: string | undefined;
}

export interface UserScene {
  readonly id: SceneId;
  readonly name: string;
  readonly code: string;
}

export interface Wallpaper {
  readonly looks: readonly Look[];
  readonly scenes: readonly UserScene[];
  /** `null` shows the theme as it is. */
  readonly activeId: string | null;
  /** Frames per second of every scene; `null` lets each scene choose. */
  readonly fps: number | null;
  readonly renderer: Renderer;
  /** Koi swim down out of sight while the user is away, instead of standing still. */
  readonly koiDive: boolean;
}

/** What draws the moving pictures: the browser's choice, the graphics card or the processor. */
export const RENDERERS = ["auto", "gpu", "cpu"] as const;
export type Renderer = (typeof RENDERERS)[number];

/** Canvas settings for a renderer. Browsers keep a canvas that is read often on the processor. */
export const canvasFor = (renderer: Renderer): CanvasRenderingContext2DSettings =>
  renderer === "auto" ? {} : { willReadFrequently: renderer === "cpu" };

/** How one panel of a look is drawn. */
export function paneOf(look: Look, part: LookPane): { style: PaneStyle; solid: number } {
  const from = look.ownPanels ? part : "sidebar";
  return { style: look[`${from}Style`] ?? "dark", solid: look[from] };
}

const LOOK_NUMBERS = Object.keys(LOOK_RANGES) as LookNumber[];
const initialNumbers = Object.fromEntries(
  LOOK_NUMBERS.map((key) => [key, LOOK_RANGES[key].initial]),
) as Record<LookNumber, number>;

export const STARTER_LOOKS: readonly Look[] = [
  { ...initialNumbers, id: "snow", name: "Let it snow", tone: "#5b6b7a", dim: 0, scene: "snow" },
  {
    ...initialNumbers,
    id: "koi",
    name: "Koi pond",
    tone: "#0f5a6b",
    accent: "#e8784f",
    dim: 0.3,
    scene: "koi",
  },
  {
    ...initialNumbers,
    id: "koi2",
    name: "Koi pond 2",
    tone: "#0c3b34",
    accent: "#63b06a",
    dim: 0.05,
    shade: 0.35,
    scene: "koi2",
    command: "koi2",
  },
  {
    ...initialNumbers,
    id: "hole",
    name: "Black hole",
    tone: "#2a1a12",
    accent: "#d98a3d",
    dim: 0.1,
    shade: 0.3,
    scene: "hole",
  },
  { ...initialNumbers, id: "dusk", name: "Dusk", image: THEME_IMAGE, tone: "#7a4fb8" },
  {
    ...initialNumbers,
    id: "ember",
    name: "Ember",
    image: THEME_IMAGE,
    tone: "#c2562d",
    accent: "#d97745",
  },
];

/** The starters from before `starters` was saved; newer ones are added once to a saved list. */
const FIRST_STARTERS = ["snow", "koi", "dusk", "ember"];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

export function clampNumber(key: LookNumber, value: number): number {
  const { min, max } = LOOK_RANGES[key];
  return Math.min(max, Math.max(min, value));
}

/** A wallpaper cannot take the name of a command that T3 Code has itself. */
const COMMAND =
  /^(?!(?:koi|taiko|chunithm|bad-apple|sidekick|model|side|btw|clear|fork)$)[a-z][a-z0-9-]{1,30}$/;

export function parseLook(value: unknown): Look | null {
  if (!isRecord(value) || !isText(value.id) || !isText(value.name)) return null;
  const numbers = Object.fromEntries(
    LOOK_NUMBERS.map((key) => {
      const saved = value[key];
      return [
        key,
        typeof saved === "number" && Number.isFinite(saved)
          ? clampNumber(key, saved)
          : LOOK_RANGES[key].initial,
      ];
    }),
  ) as Record<LookNumber, number>;
  const styles = Object.fromEntries(
    LOOK_PANES.flatMap((part) => {
      const style = PANE_STYLES.find((known) => known === value[`${part}Style`]);
      return style === undefined ? [] : [[`${part}Style`, style]];
    }),
  );
  return {
    ...numbers,
    id: value.id,
    name: value.name,
    tone: isColor(value.tone) ? value.tone : DEFAULT_ACCENT,
    ...(isText(value.image) ? { image: value.image } : {}),
    ...(isColor(value.accent) ? { accent: value.accent } : {}),
    ...(isText(value.scene) ? { scene: value.scene } : {}),
    ...styles,
    ...(value.ownPanels === true ? { ownPanels: true } : {}),
    ...(typeof value.command === "string" && COMMAND.test(value.command)
      ? { command: value.command }
      : {}),
    ...(typeof value.folder === "string" ? { folder: value.folder } : {}),
  };
}

/** Reads the saved wallpaper; what cannot be read is left out. */
export function parseWallpaper(raw: string | null): Wallpaper {
  let saved: unknown = null;
  try {
    saved = raw === null ? null : JSON.parse(raw);
  } catch {
    // Unreadable settings start over with the starter looks.
  }
  if (!isRecord(saved) || !Array.isArray(saved.looks)) {
    return {
      looks: STARTER_LOOKS,
      scenes: [],
      activeId: null,
      fps: null,
      renderer: "auto",
      koiDive: true,
    };
  }
  const kept = saved.looks.flatMap((look) => parseLook(look) ?? []);
  const offered: readonly unknown[] = Array.isArray(saved.starters)
    ? saved.starters
    : FIRST_STARTERS;
  const looks = [
    ...kept,
    ...STARTER_LOOKS.filter(
      ({ id }) => !offered.includes(id) && kept.every((look) => look.id !== id),
    ),
  ];
  const scenes = (Array.isArray(saved.scenes) ? saved.scenes : []).flatMap((scene) =>
    isRecord(scene) && isText(scene.id) && isText(scene.name) && typeof scene.code === "string"
      ? [{ id: scene.id, name: scene.name, code: scene.code }]
      : [],
  );
  const activeId = looks.some(({ id }) => id === saved.activeId) ? String(saved.activeId) : null;
  const fps = SCENE_RATES.find((rate) => rate === saved.fps) ?? null;
  const renderer = RENDERERS.find((each) => each === saved.renderer) ?? "auto";
  return { looks, scenes, activeId, fps, renderer, koiDive: saved.koiDive !== false };
}

/**
 * Where the picture sits after it was dragged by `moved` pixels inside a frame, on one axis.
 * `covered` is the picture's size when it just covers the frame.
 */
export function dragPosition(
  position: number,
  moved: number,
  covered: number,
  zoom: number,
  frame: number,
): number {
  const hidden = covered * zoom - frame;
  // [cheesecake] nothing hidden on this axis, so nothing to move
  if (hidden < 1) return position;
  return Math.min(100, Math.max(0, position - (moved / hidden) * 100));
}

/** The picture's size when it just covers the frame. */
export function coverSize(
  image: { readonly width: number; readonly height: number },
  frame: { readonly width: number; readonly height: number },
) {
  const scale = Math.max(frame.width / image.width, frame.height / image.height);
  return { width: image.width * scale, height: image.height * scale };
}

/** Black or white, whichever reads better on `color`. */
export function readableOn(color: string): string {
  const channel = (at: number) => {
    const value = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const light = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return light > 0.36 ? "#000000" : "#ffffff";
}

interface WallpaperState extends Wallpaper {
  /** Koi that `/koi` added since the window opened. */
  readonly koi: number;
  /** Why the shown scene of the user stopped, if it did. */
  readonly sceneProblem: string | null;
}

function readSaved(): Wallpaper {
  try {
    return parseWallpaper(window.localStorage.getItem(WALLPAPER_STORAGE_KEY));
  } catch {
    return parseWallpaper(null);
  }
}

export const useWallpaper = create<WallpaperState>(() => ({
  ...readSaved(),
  koi: 0,
  sceneProblem: null,
}));

const SAVE_REST_MS = 300;
let saving: ReturnType<typeof setTimeout> | undefined;

function writeSaved(): void {
  if (saving === undefined) return;
  clearTimeout(saving);
  saving = undefined;
  const { looks, scenes, activeId, fps, renderer, koiDive } = useWallpaper.getState();
  try {
    window.localStorage.setItem(
      WALLPAPER_STORAGE_KEY,
      JSON.stringify({
        looks,
        scenes,
        activeId,
        fps,
        renderer,
        koiDive,
        starters: STARTER_LOOKS.map(({ id }) => id),
      }),
    );
  } catch {
    // The look still shows until the window closes.
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", writeSaved);
  // [cheesecake] another window saved; without this, the next change here would undo it
  window.addEventListener("storage", ({ key, newValue }) => {
    if (key !== WALLPAPER_STORAGE_KEY || newValue === null || saving !== undefined) return;
    useWallpaper.setState(parseWallpaper(newValue));
  });
}

/** Shows the change now and writes it once the slider rests: writing at every step stutters. */
function save(next: Partial<Wallpaper>): void {
  useWallpaper.setState(next);
  clearTimeout(saving);
  saving = setTimeout(writeSaved, SAVE_REST_MS);
}

export const showLook = (activeId: string | null): void => save({ activeId });
export const setRenderer = (renderer: Renderer): void => save({ renderer });
export const setKoiDive = (koiDive: boolean): void => save({ koiDive });
export const setSceneRate = (fps: number | null): void => save({ fps });

/** Gives every panel its own settings, starting from what it looks like now, or takes them away. */
export function setOwnPanels(look: Look, own: boolean): void {
  const { sidebar, sidebarStyle } = look;
  updateLook(
    look.id,
    own
      ? {
          ownPanels: true,
          right: sidebar,
          rightStyle: sidebarStyle,
          box: sidebar,
          boxStyle: sidebarStyle,
        }
      : { ownPanels: undefined },
  );
}

export function updateLook(id: string, change: Partial<Omit<Look, "id">>): void {
  save({
    looks: useWallpaper
      .getState()
      .looks.map((look) => (look.id === id ? { ...look, ...change } : look)),
  });
  if ("image" in change) wallpaperImages.prune(useWallpaper.getState().looks);
}

/** Adds a look, a copy of `from` if given, and shows it. */
export function addLook(name: string, from?: Look): void {
  const look: Look = {
    ...initialNumbers,
    tone: "#4e707f",
    ...from,
    id: randomUUID(),
    name,
    folder: undefined,
  };
  save({ looks: [...useWallpaper.getState().looks, look], activeId: look.id });
}

export function deleteLook(id: string): void {
  const { looks, activeId } = useWallpaper.getState();
  const at = looks.findIndex((look) => look.id === id);
  const next = looks[at + 1] ?? looks[at - 1];
  save({
    looks: looks.filter((look) => look.id !== id),
    activeId: activeId === id ? (next?.id ?? null) : activeId,
  });
  wallpaperImages.prune(useWallpaper.getState().looks);
}

/** Takes over what the wallpapers folder holds now. */
export function applyFolders(next: Pick<Wallpaper, "looks" | "scenes">): void {
  const { looks, scenes, activeId } = useWallpaper.getState();
  if (JSON.stringify([looks, scenes]) === JSON.stringify([next.looks, next.scenes])) return;
  save({ ...next, activeId: next.looks.some(({ id }) => id === activeId) ? activeId : null });
}

/** Adds a scene to the user's own and returns its id. */
export function addScene(name: string, code: string = SCENE_TEMPLATE): SceneId {
  const id = randomUUID();
  save({ scenes: [...useWallpaper.getState().scenes, { id, name, code }] });
  return id;
}

export function updateScene(id: SceneId, change: Partial<Omit<UserScene, "id">>): void {
  save({
    scenes: useWallpaper
      .getState()
      .scenes.map((scene) => (scene.id === id ? { ...scene, ...change } : scene)),
  });
}

export function deleteScene(id: SceneId): void {
  const { looks, scenes } = useWallpaper.getState();
  save({
    scenes: scenes.filter((scene) => scene.id !== id),
    looks: looks.map((look) => (look.scene === id ? { ...look, scene: undefined } : look)),
  });
}

let beforeCommand: string | null = null;

/** A look's own command: shows it, or goes back to the look before it. */
export function toggleLook(id: string): void {
  const { activeId, looks } = useWallpaper.getState();
  if (activeId !== id) {
    beforeCommand = activeId;
    showLook(id);
    return;
  }
  showLook(looks.some((look) => look.id === beforeCommand) ? beforeCommand : null);
}

/** `/koi`: one more koi. The backdrop puts it in the pond, or over the interface without one. */
export const addKoi = (): void => useWallpaper.setState(({ koi }) => ({ koi: koi + 1 }));
export const removeKoi = (): void => useWallpaper.setState({ koi: 0 });
