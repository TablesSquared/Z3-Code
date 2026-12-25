/** The user's own animations for the game: a folder of numbered frames for each thing shown. */
import { create } from "zustand";

import {
  listFiles,
  listFolders,
  openFolder,
  readBytes,
  readText,
  useFolders,
  type FolderTarget,
} from "../wallpaper/folderWallpapers";

export const SPRITES_FOLDER = "drum-game/sprites";
const CONFIG = "config.json";
/** Inside the folder: animations for the lane game alone. */
const LANE_FOLDER = "chunithm";
const MAX_FRAMES = 24;

/** `ms` runs through a single time; `beats` loops in time with the music. */
export const SHEETS = {
  idle: { beats: 1 },
  miss: { beats: 2 },
  combo: { beats: 1 },
  "hit-red": { ms: 220 },
  "hit-blue": { ms: 220 },
  jump: { ms: 620 },
  talk: { beats: 1 },
  clear: { beats: 2 },
  fail: { beats: 2 },
  dancer: { beats: 2 },
  "note-red": { beats: 1 },
  "note-blue": { beats: 1 },
  "note-roll": { beats: 1 },
  "note-balloon": { beats: 1 },
  "effect-good": { ms: 270 },
  "effect-ok": { ms: 180 },
  "effect-fire": { ms: 360 },
  "judge-good": { beats: 1 },
  "judge-ok": { beats: 1 },
  "judge-bad": { beats: 1 },
  ring: { beats: 1 },
  drum: { beats: 1 },
  "drum-red": { beats: 1 },
  "drum-blue": { beats: 1 },
  background: { beats: 1 },
} as const satisfies Record<string, { readonly beats: number } | { readonly ms: number }>;
export type SheetName = keyof typeof SHEETS;
const NAMES = Object.keys(SHEETS) as SheetName[];

/** Hits in a row before `combo` takes over from `idle`. */
const COMBO_FROM = 10;

export interface Timing {
  readonly frames: number;
  readonly beats: number;
  readonly ms: number;
  readonly from: number;
}
/** A picture, or the lines of a text file: one character is one mark, twice as tall as wide. */
export type Frame = ImageBitmap | readonly string[];
export interface Sheet extends Timing {
  readonly images: readonly Frame[];
  /** Colors by character, for text frames. */
  readonly colors: Readonly<Record<string, string>>;
  /** The largest frame: all of them are drawn at one scale. */
  readonly w: number;
  readonly h: number;
}
export type Sheets = Readonly<Partial<Record<SheetName, Sheet>>>;

const START_CONFIG = `{
  "colors": {
    "#": "#5a5470",
    "o": "#7a5cff",
    "@": "#ffffff",
    "=": "#ffd23f"
  },
  "idle": { "frames": 8, "beats": 1 },
  "miss": { "frames": 4, "beats": 2 },
  "combo": { "frames": 8, "beats": 1, "from": 10 }
}
`;

const GUIDE = `# Drum game sprites

Each animation is a folder of numbered text files, one per frame: \`idle/1.txt\`,
\`idle/2.txt\` and so on. Type the picture with characters in any plain text editor. Spaces
are empty. In the ASCII style the game shows the characters as typed; in Blocks each one is
a solid block. About 60 characters wide and 28 lines tall fits well. Make every frame of an
animation the same size.

\`colors\` in \`config.json\` gives each character its color. A character without one is
white. A folder can have its own \`colors\` too, which win.

Transparent PNG frames (\`1.png\`, \`2.png\`) work as well, in folders without text frames.
The game reads this folder when it opens and again when you come back to T3 Code.

| Folder | Shown |
|---|---|
| \`idle\` | normal play |
| \`miss\` | sad, after a miss |
| \`combo\` | many hits in a row |

These are optional. Without them the game shows \`idle\` or its own picture:

| Folder | Shown |
|---|---|
| \`hit-red\`, \`hit-blue\` | each key, played once |
| \`jump\` | every so many hits in a row, played once |
| \`talk\` | choosing a song |
| \`clear\`, \`fail\` | the result |
| \`dancer\` | the row at the bottom |

Effects and screen parts work the same way:

| Folder | Shown |
|---|---|
| \`effect-good\`, \`effect-ok\` | the burst on a hit, played once |
| \`effect-fire\` | the fire at the ring in the fast part, looped |
| \`judge-good\`, \`judge-ok\`, \`judge-bad\` | the word over the ring, first frame |
| \`note-red\`, \`note-blue\`, \`note-roll\`, \`note-balloon\` | the notes, first frame |
| \`ring\` | where notes are hit, first frame |
| \`drum\`, \`drum-red\`, \`drum-blue\` | the drum at rest and on each key, first frame |
| \`background\` | behind the lane, one \`1.png\` |

\`config.json\` sets the timing of each folder:

| Key | Meaning |
|---|---|
| \`frames\` | how many frames to play, up to ${MAX_FRAMES}; left out: all of them |
| \`beats\` | how many beats one loop takes |
| \`ms\` | plays once in this many milliseconds (\`hit-red\`, \`hit-blue\`, \`jump\` and the effects) |
| \`from\` | only for \`combo\`: hits in a row before it starts |

The folder \`examples\` is not read. Copy its folders here to try them.

A folder \`chunithm\` in here, with its own \`config.json\` and animation folders, gives
\`/chunithm\` a character of its own. Without it, \`/chunithm\` shows the same one.
`;

export function readConfig(text: string | null): Record<string, Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(text ?? "{}");
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, Record<string, unknown>>)
      : {};
  } catch {
    return {};
  }
}

/** The frame files by the number at the end of their names: the text files, else the pictures. */
export function framesOf(files: readonly string[]): readonly string[] {
  const numbered = (kind: RegExp) => files.filter((file) => kind.test(file));
  const texts = numbered(/\d\.txt$/i);
  return (texts.length > 0 ? texts : numbered(/\d\.(?:png|webp)$/i))
    .flatMap((file) => {
      const found = /(\d+)\.\w+$/.exec(file);
      return found ? [{ file, at: Number(found[1]) }] : [];
    })
    .toSorted((a, b) => a.at - b.at)
    .slice(0, MAX_FRAMES)
    .map(({ file }) => file);
}

/** The lines of a text frame, without the empty ones at the end. */
export function linesOf(text: string): readonly string[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.replaceAll("\t", "    ").trimEnd());
  while (lines.length > 0 && lines.at(-1) === "") lines.pop();
  return lines;
}

const colorsIn = (value: unknown): Record<string, string> =>
  typeof value === "object" && value !== null
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === "string" && CSS.supports("color", entry[1]),
        ),
      )
    : {};

const sizeOf = (frame: Frame): readonly [number, number] =>
  "width" in frame
    ? [frame.width, frame.height]
    : [Math.max(1, ...frame.map((line) => [...line].length)), Math.max(1, frame.length) * 2];

export function timingOf(
  name: SheetName,
  count: number,
  set: Record<string, unknown> | undefined,
): Timing {
  const usual: { beats?: number; ms?: number } = SHEETS[name];
  const number = (value: unknown, min: number, max: number, fallback: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(max, Math.max(min, value))
      : fallback;
  return {
    frames: Math.round(number(set?.frames, 1, count, count)),
    beats: number(set?.beats, 0.25, 64, usual.beats ?? 1),
    ms: usual.ms === undefined ? 0 : number(set?.ms, 40, 5_000, usual.ms),
    from: number(set?.from, 1, 9_999, COMBO_FROM),
  };
}

/** The frame to show: `t` is beats for a loop, milliseconds since the start for the rest. */
export function frameAt(timing: Pick<Timing, "frames" | "beats" | "ms">, t: number): number {
  const turn = t / timing.beats;
  const part =
    timing.ms > 0 ? Math.min(0.999, Math.max(0, t / timing.ms)) : turn - Math.floor(turn);
  return Math.min(timing.frames - 1, Math.floor(part * timing.frames));
}

export const useSheets = create<{ readonly sheets: Sheets; readonly lane: Sheets | null }>(() => ({
  sheets: {},
  lane: null,
}));
const blobIds = new WeakMap<Blob, number>();
let lastId = 0;
const idOf = (blob: Blob) => {
  const id = blobIds.get(blob) ?? (lastId += 1);
  blobIds.set(blob, id);
  return id;
};

async function readSheet(
  target: FolderTarget,
  root: string,
  name: SheetName,
): Promise<readonly [SheetName, readonly (Blob | string)[]]> {
  const path = `${root}/${name}`;
  const files = framesOf((await listFiles(target, path)) ?? []);
  const blobs = await Promise.all(
    files.map((file) =>
      /\.txt$/i.test(file)
        ? readText(target, `${path}/${file}`)
        : readBytes(target, `${path}/${file}`),
    ),
  );
  return [name, blobs.filter((blob) => blob !== null)];
}

/** What each folder held when it was last read. */
const shown = new Map<string, string>();

/** The animations in one folder; `null` when nothing in it changed. */
async function readFolder(
  target: FolderTarget,
  root: string,
  folders: readonly string[],
): Promise<Sheets | null> {
  const [text, ...found] = await Promise.all([
    readText(target, `${root}/${CONFIG}`),
    ...NAMES.filter((name) => folders.includes(name)).map((name) => readSheet(target, root, name)),
  ]);
  const key = JSON.stringify([
    text,
    found.map(([name, blobs]) => [
      name,
      blobs.map((each) => (typeof each === "string" ? each : idOf(each))),
    ]),
  ]);
  if (key === shown.get(root)) return null;
  const config = readConfig(text);
  const read = await Promise.all(
    found.map(async ([name, blobs]) => {
      const bitmaps = await Promise.all(
        blobs.map((blob): Frame | null | Promise<Frame | null> =>
          typeof blob === "string" ? linesOf(blob) : createImageBitmap(blob).catch(() => null),
        ),
      );
      const images = bitmaps.filter((image) => image !== null);
      if (images.length === 0) return null;
      const w = Math.max(...images.map((image) => sizeOf(image)[0]));
      const h = Math.max(...images.map((image) => sizeOf(image)[1]));
      const colors = { ...colorsIn(config.colors), ...colorsIn(config[name]?.colors) };
      const sheet: Sheet = { images, colors, w, h, ...timingOf(name, images.length, config[name]) };
      return [name, sheet] as const;
    }),
  );
  shown.set(root, key);
  return Object.fromEntries(read.filter((each) => each !== null));
}

/** Reads the folders again. Keeps what is shown when nothing in them changed. */
export async function scanSheets(lane: boolean): Promise<void> {
  const { target } = useFolders.getState();
  if (target === null) return;
  const folders = (await listFolders(target, SPRITES_FOLDER)) ?? [];
  const own = lane && folders.includes(LANE_FOLDER);
  const root = own ? `${SPRITES_FOLDER}/${LANE_FOLDER}` : SPRITES_FOLDER;
  const inside = own ? ((await listFolders(target, root)) ?? []) : folders;
  const sheets = await readFolder(target, root, inside);
  if (sheets !== null) useSheets.setState(own ? { lane: sheets } : { sheets });
  if (lane && !own && useSheets.getState().lane !== null) {
    shown.delete(`${SPRITES_FOLDER}/${LANE_FOLDER}`);
    useSheets.setState({ lane: null });
  }
}

export const openSprites = (target: FolderTarget): Promise<void> =>
  openFolder(target, SPRITES_FOLDER, { "README.md": GUIDE, [CONFIG]: START_CONFIG });
