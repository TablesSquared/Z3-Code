export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** CSS pixels. */
  readonly width: number;
  readonly height: number;
  readonly dark: boolean;
  /** The look's accent, as `#rrggbb`. */
  readonly accent: string;
  /** The pictures beside a `scene.js` in the wallpapers folder, by file name. */
  readonly images: Readonly<Record<string, ImageBitmap>>;
  /** The sound files beside a `scene.js`. Silent elsewhere, also in the settings' preview. */
  readonly sound: {
    /** Plays a file; `volume` is 0 to 1. */
    readonly play: (name: string, options?: { loop?: boolean; volume?: number }) => void;
    readonly stop: (name: string) => void;
    /** Seconds into a file that plays, `null` if it does not. */
    readonly time: (name: string) => number | null;
    /** How loud it is now, 0 to 1. */
    readonly level: number;
  };
  /** The user asked for reduced motion: the scene draws one frame. */
  readonly still: boolean;
  /** Settings for canvases the scene makes itself. */
  readonly canvasSettings: CanvasRenderingContext2DSettings;
}

/** What a scene can answer to. Every part is optional; positions are CSS pixels. */
export interface SceneHandlers {
  readonly frame?: (dt: number, time: number) => void;
  /** Frames per second it needs now; 30 by default. The user can set another rate. */
  readonly rate?: () => number;
  readonly move?: (x: number, y: number, dx: number, dy: number) => void;
  /** A left click on open space. */
  readonly press?: (x: number, y: number) => void;
  /** A right click on open space. The koi can also get what the user copied. */
  readonly feed?: (x: number, y: number, what?: "clipboard") => void;
  /** The keys it wants, as `KeyboardEvent.code`. It hears no others, and none while someone types. */
  readonly keys?: readonly string[];
  readonly key?: (code: string, down: boolean) => void;
  /** A command, such as `spawn`. `false` means it could not be done. */
  readonly command?: (name: string) => boolean | void;
  readonly resize?: () => void;
  readonly recolor?: () => void;
  readonly stop?: () => void;
}

export type Scene = (stage: Stage) => SceneHandlers;

export interface SoundRequest {
  readonly name: string;
  readonly stop?: boolean;
  readonly loop?: boolean;
  readonly volume?: number;
}

export interface RunningScene {
  /** The keys the scene asked for. */
  readonly keys: () => readonly string[];
  readonly key: (code: string, down: boolean) => void;
  /** Tells the scene how its sound files are doing. */
  readonly hear: (level: number, positions: Readonly<Record<string, number>>) => void;
  readonly move: (x: number, y: number, dx: number, dy: number) => void;
  readonly press: (x: number, y: number) => void;
  readonly feed: (x: number, y: number, what?: "clipboard") => void;
  readonly command: (name: string) => boolean | void;
  readonly recolor: (dark: boolean, accent: string) => void;
  /** Frames per second to keep; `null` lets the scene choose. */
  readonly setFps: (rate: number | null) => void;
  readonly pause: (paused: boolean) => void;
  /** It plays sound files, so stopping it would be heard. */
  readonly isHeard?: () => boolean;
  /** It has koi that can swim down and up: see `dive.ts`. */
  readonly canDive?: boolean;
  readonly stop: () => void;
}

export interface SceneOptions {
  readonly dark: boolean;
  readonly accent: string;
  readonly still: boolean;
  readonly fps?: number | null;
  /** Settings for the canvas, such as whether the processor draws it. */
  readonly canvas?: CanvasRenderingContext2DSettings;
  readonly images?: Readonly<Record<string, ImageBitmap>>;
  /** Without it the scene is silent. */
  readonly onSound?: (request: SoundRequest) => void;
  readonly onError?: (message: string) => void;
}

export function mountScene(
  canvas: HTMLCanvasElement,
  create: Scene,
  options: SceneOptions,
): RunningScene;
