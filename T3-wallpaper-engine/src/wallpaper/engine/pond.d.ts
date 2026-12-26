/** The parts of ASCII Koi's `vendor/pond.js` that the scenes use. The file itself is unchanged. */
export interface Koi {
  nx: number;
  ny: number;
  seen: number;
  /** Its length, and its body from the head back as x, y pairs. */
  L0: number;
  readonly nodes: Float32Array;
  /** How close to the surface it swims: 1 is right under it. */
  depth: number;
  /** A flick of the tail, 0 to 1. */
  kick: number;
  /** How scared it is, 0 to 1, and which way it swims off. */
  flee: number;
  fleeA: number;
}

/** Set `land` far back to take one away; `eaten` is when a koi took it, or -1. */
export interface Pellet {
  x: number;
  y: number;
  readonly x0: number;
  readonly y0: number;
  readonly born: number;
  land: number;
  readonly seed: number;
  landed: boolean;
  eaten: number;
  claim: number;
}

export interface Pond {
  size(width: number, height: number): void;
  colors(): void;
  /** Moves the pond on to `time` in seconds and draws it. An empty pond starts over. */
  seek(time: number, draw?: boolean): void;
  render(): void;
  paw(x: number, y: number): void;
  feed(x: number, y: number): void;
  readonly fish: Koi[];
  /** Seconds in the pond's own time, which `Pellet` uses. */
  readonly time: number;
  readonly food: Pellet[];
}

export interface PondOptions {
  /** `false` keeps the graphics card out of it. */
  readonly gpu?: boolean;
  readonly canvas: HTMLCanvasElement;
  readonly palette: () => {
    readonly water: string;
    readonly ink: string;
    readonly accent: string;
    readonly koiLight: string;
    readonly koiDark: string;
    readonly dark: boolean;
  };
  readonly most?: number;
}

declare global {
  interface Window {
    AsciiKoi?: { readonly createPond: (options: PondOptions) => Pond };
  }
}
