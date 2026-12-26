/** The mascots and their costumes on a 24 × 22 grid, one character per square. */

export const INK: Record<string, string> = {
  k: "#23202e",
  w: "#fbf8ff",
  y: "#ffd95a",
  n: "#8a5230",
  r: "#e8344e",
  b: "#3d6bff",
  c: "#a9e4ff",
  i: "#7fd8ff",
  s: "#cfd4e0",
  g: "#3ec46d",
  d: "#27336e",
  p: "#ff8fc0",
  v: "#4d4676",
};

const WIDE = 24;
const TALL = 22;

export type Pose = "stand" | "step" | "cast";

/** `art` rows from `top` down; `.` leaves what is below. */
type Layer = readonly [top: number, art: readonly string[]];

export interface Costume {
  readonly body: string;
  readonly eye: string;
  /** Rows of the eyes, within the face. */
  readonly eyes: readonly number[];
  readonly layers: readonly Layer[];
  /** What the arms carry, held low or lifted to cast. */
  readonly low?: readonly Layer[];
  readonly lifted?: readonly Layer[];
}

/** A mascot with a body of its own: whole drawings, and inks only it uses. */
export interface OwnBody {
  readonly ink: Readonly<Record<string, string>>;
  readonly poses: Readonly<Record<Pose, readonly string[]>>;
}

/** The left half and its mirror image. */
const both = (top: number, half: readonly string[]): Layer => [
  top,
  half.map((row) => row + [...row].reverse().join("")),
];

const GOHEI = [
  "......................w.",
  ".....................www",
  "....................w.ww",
  ".....................w.w",
  "......................n.",
  "......................n.",
  "......................n.",
];

export const BOSS_ART: readonly (Costume | OwnBody)[] = [
  {
    // the cloud with a terminal for a face, as the ordinary magician: hat, braid, broom
    ink: { k: "#4d4676", B: "#3f78ee", S: "#1f2558", H: "#8fb4ff", D: "#2c55b8", E: "#8df0ff" },
    poses: {
      stand: [
        "..............kkk.......",
        "...........kkkk.........",
        "..........kkkkk.........",
        ".........wwwwwww........",
        ".....kkkkkkkkkkkkkk.....",
        ".....Bkkkkkkkkkkkk......",
        "......BBBBBBBBBBB.......",
        "..BHHDBBBBBBBBBBBDBBB...",
        "..HBBBDSSSSSSSSSDBBBB...",
        "..BBBBSESSSSSSSSSBBBB...",
        "..yyBBSSESSSSSSSSBBBB.n.",
        ".yyDBBSSSESSSSSSSBBD..n.",
        "..yyDBSSESSSSSSSSBDB..n.",
        ".yyBBBSESSSSEEEESBBB..n.",
        ".wwBBBBSSSSSSSSSBBBB..n.",
        ".yy.BDDD.DDDDD.DDDB...n.",
        ".........BBBBB........r.",
        ".......BBwBBBBBB.....yyy",
        "......BBBBwBBBBBBBBBBByy",
        "......BBBwBBwwB..BBBBByy",
        "........BBBBBBB......y.y",
        "........BB...BB.........",
      ],
      step: [
        "..............kkk.......",
        "...........kkkk.........",
        "..........kkkkk.........",
        ".........wwwwwww........",
        ".....kkkkkkkkkkkkkk.....",
        ".....Bkkkkkkkkkkkk......",
        "......BBBBBBBBBBB.......",
        "..BHHDBBBBBBBBBBBDBBB...",
        "..HBBBDSSSSSSSSSDBBBB...",
        "..BBBBSESSSSSSSSSBBBB...",
        "..yyBBSSESSSSSSSSBBBB.n.",
        ".yyDBBSSSESSSSSSSBBD..n.",
        "..yyDBSSESSSSSSSSBDB..n.",
        ".yyBBBSESSSSSSSSSBBB..n.",
        ".wwBBBBSSSSSSSSSBBBB..n.",
        ".yy.BDDD.DDDDD.DDDB...n.",
        ".........BBBBB........r.",
        ".......BBwBBBBBB.....yyy",
        "......BBBBwBBBBBBBBBBByy",
        "......BBBwBBwwB..BBBBByy",
        "........BBBBBBB......y.y",
        "........B....BB.........",
      ],
      cast: [
        "..............kkk.......",
        "...........kkkk.........",
        "..........kkkkk.......n.",
        ".........wwwwwww......n.",
        ".....kkkkkkkkkkkkkk...n.",
        ".....Bkkkkkkkkkkkk....n.",
        "......BBBBBBBBBBB.....n.",
        "..BHHDBBBBBBBBBBBDBBB.n.",
        "..HBBBDSSSSSSSSSDBBBB.r.",
        "..BBBBSESSSSSSSESBBBByyy",
        "..yyBBSSESSSSSESSBBBByyy",
        ".yyDBBSSSESSSESSSBBD.yyy",
        "..yyDBSSESSSSSESSBDB...y",
        ".yyBBBSESSSSSSSESBBB....",
        ".wwBBBBSSSSSSSSSBBBBBB..",
        ".yy.BBBB.BBBBB.BBBBBB...",
        ".....BBBBBBBBB.BBBB.....",
        ".......BBwBBBBBBB.......",
        "........BBwBBBB.........",
        "........BwBBwwB.........",
        "........BBBBBBB.........",
        "........BB...BB.........",
      ],
    },
  },
  {
    // the smiling rainbow drop as the ice fairy: bow and wings; answers A to D fly when it casts
    ink: {
      A: "#fc2a2a",
      B: "#d22a54",
      C: "#fc5454",
      D: "#d25454",
      F: "#a8547e",
      G: "#7e7ed2",
      H: "#fc7e54",
      I: "#d27e54",
      J: "#7e7ea8",
      K: "#547ed2",
      L: "#547efc",
      M: "#fca82a",
      N: "#2a7efc",
      O: "#d2a854",
      P: "#a8a854",
      Q: "#7e7e7e",
      R: "#547ea8",
      S: "#d2a82a",
      T: "#7ea87e",
      U: "#d2d22a",
      V: "#d2d254",
      W: "#54a8a8",
      X: "#54a87e",
      Y: "#2a7ed2",
      Z: "#a8d254",
      0: "#7ed254",
      1: "#2a7ea8",
      2: "#2aa8a8",
      3: "#a8d22a",
      4: "#54a854",
      5: "#2aa87e",
      6: "#54d254",
      7: "#fc7e2a",
      e: "#14142a",
    },
    poses: {
      stand: [
        "........................",
        "........................",
        "........................",
        "........................",
        "...........bb....bb.....",
        "......A....bbbddbbb.....",
        "......AA...bccddccb.....",
        "ii....AAB..bbbddbbb...ii",
        "ciii..CDDFGbb....bb.iiic",
        ".ciii.HIDJKLLL.....iiic.",
        ".....MHIIJKLLLLNN.......",
        ".....MMIeeKLLeeNNN......",
        "cciiiMMeIJeKeLNeNNNiiicc",
        "ciiiiMMOPQRKLNNNNNNiiiic",
        ".....SeOPTRKKNNNeNN.....",
        ".....UUeeTWRKNeeNNN.....",
        "..iiiUUVPeeeeeNNNNNiii..",
        ".ciiiUUZ0TXW1YYNNNNiiic.",
        "cii..UUZ0XX221YNNNN..iic",
        ".....U30045221YYNNN.....",
        ".....3000452221YNNN.....",
        "......000652221YNN......",
      ],
      step: [
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "...........bb....bb.....",
        "ii...A.....bbbddbbb...ii",
        "ciii.AA....bccddccb.iiic",
        ".ciii.AAD..bbbddbbbiiic.",
        "......CDDFKbb....bb.....",
        "......HIIJKLLLL.........",
        "cciiiM7IeeKLLeeNNN.iiicc",
        "ciiiiMMeIJeLeLNeNNNiiiic",
        ".....MMOOQKKLNNNNNN.....",
        ".....MeOPTRKKNNNeNN.....",
        "..iiiUUeeTRKKNeeNNNiii..",
        ".ciiiUUVPeeeeeNNNNNiiic.",
        "cii..UUZ0TXWRYNNNNN..iic",
        ".....UUZ0XX221YNNNN.....",
        ".....U300X5221YYNNN.....",
        ".....3Z00452221YNNN.....",
        "......000652221YNN......",
      ],
      cast: [
        "......ww.....ww.........",
        ".....wkww...wkww........",
        ".kk..wwkw...wwkw.....ww.",
        "kwkk..ww.....ww.....wkww",
        "kkwk.......bb....bb.wwkw",
        ".kk...A....bbbddbbb..ww.",
        "......AA...bccddccb.....",
        "ii....AAB..bbbddbbb...ii",
        "ciii..CDDFGbb....bb.iiic",
        ".ciii.HIDJKLLL.....iiic.",
        ".....MHIIJKLLLLNN.......",
        ".....MMIeeKLLeeNNN......",
        "cciiiMMOeeKKLeeNNNNiiicc",
        "ciiiiMMOPQRKLNNNNNNiiiic",
        ".....SeOPTRKKNNNeNN.....",
        ".....UUewwwwwwweNNN.....",
        "..iiiUUVeeeeeeeNNNNiii..",
        ".ciiiUUZ0TXW1YYNNNNiiic.",
        "cii..UUZ0XX221YNNNN..iic",
        ".....U30045221YYNNN.....",
        ".....3000452221YNNN.....",
        "......000652221YNN......",
      ],
    },
  },
  {
    // the black ball with two slanted eyes as the maid: lace band, braids, apron, knives
    ink: { B: "#0b0a10", H: "#8b88a3", E: "#ffffff" },
    poses: {
      stand: [
        "........................",
        "........................",
        ".......w.w.ww.w.w.......",
        "......wwwwwwwwwwww......",
        ".....ssssssssssssss.....",
        ".....sssHBBBBBBHsss.....",
        "...ss.HBBBBBBBBBBH.ss...",
        "...s.HBBBBBBBBBBBBH.s...",
        ".ss.HBBBBBBBBBBBBBBH.ss.",
        ".ss.HBBBBBBBEEBBEEBH.ss.",
        ".gg.BBBBBBBBEEBBEEBB.gg.",
        ".ssHBBBBBBBBBEEBBEEBHss.",
        ".ssHBBBBBBBBBEEBBBBBHss.",
        ".ggHBBBBBBBBBBBBBBBBHgg.",
        ".s..BBBBBBBBBBBBBBBB..s.",
        "....HBBBBBBBBBBBBBBH....",
        "....HBBBBBBBBBBBBBBH.s..",
        "..s..HBBwwwyywwwBBH..s..",
        "..s...HBwwwwwwwwBH...s..",
        "..s....HHwwwwwwHH....y..",
        "..y......HssssH......n..",
        "..n.....................",
      ],
      step: [
        "........................",
        "........................",
        ".......w.w.ww.w.w.......",
        "......wwwwwwwwwwww......",
        ".....ssssssssssssss.....",
        ".....sssHBBBBBBHsss.....",
        "...ss.HBBBBBBBBBBH.ss...",
        "...s.HBBBBBBBBBBBBH.s...",
        ".ss.HBBBBBBBBBBBBBBH.ss.",
        ".ss.HBBBEEBBEEBBBBBH.ss.",
        ".gg.BBBBEEBBEEBBBBBB.gg.",
        ".ssHBBBBBEEBBEEBBBBBHss.",
        ".ssHBBBBBEEBBBBBBBBBHss.",
        ".ggHBBBBBBBBBBBBBBBBHgg.",
        ".s..BBBBBBBBBBBBBBBB..s.",
        "....HBBBBBBBBBBBBBBH....",
        "..s.HBBBBBBBBBBBBBBH....",
        "..s..HBBwwwyywwwBBH..s..",
        "..s...HBwwwwwwwwBH...s..",
        "..y....HHwwwwwwHH....s..",
        "..n......HssssH......y..",
        ".....................n..",
      ],
      cast: [
        "..s..................s..",
        "s.s..................s.s",
        "s.s....w.w.ww.w.w....s.s",
        "s.y...wwwwwwwwwwww...y.s",
        "y.n..ssssssssssssss..n.y",
        "n....sssHBBBBBBHsss....n",
        "...ss.HBBBBBBBBBBH.ss...",
        "...s.HBBBBBBBBBBBBH.s...",
        ".ss.HBBBBBBBBBBBBBBH.ss.",
        ".ss.HBBBEEEBBEEEBBBH.ss.",
        ".gg.BBBBEEEBBEEEBBBB.gg.",
        ".ssHBBBBBEEEBBEEEBBBHss.",
        ".ssHBBBBBEEEBBEEEBBBHss.",
        ".ggHBBBBBEEEBBEEEBBBHgg.",
        ".s..BBBBBBBBBBBBBBBB..s.",
        "....HBBBBBBBBBBBBBBH....",
        "....HBBBBBBBBBBBBBBH....",
        ".n.n.HBBwwwyywwwBBH.n.n.",
        ".y.y..HBwwwwwwwwBH..y.y.",
        ".s.s...HHwwwwwwHH...s.s.",
        ".s.s.....HssssH.....s.s.",
        ".s.s................s.s.",
      ],
    },
  },
  {
    // the shrine maiden: red bow, brown hair, side tubes, loose sleeves and streamers
    body: "#d97757",
    eye: "#2a130c",
    eyes: [12, 13],
    layers: [
      both(2, [
        "..rr........",
        "..rrrr......",
        "..rrrrrr..ww",
        "..rrrrrrrrrr",
        "..rrrr.nrrrr",
        "...r..nnnnrr",
        ".....nnnnnnn",
        "....nnnnnnnn",
        "....nnn.nn..",
        "....nn......",
        "....nn......",
        "....rr......",
        "....ww......",
        "....rr......",
        ".....rrrrrrr",
        "......rrrrrr",
      ]),
    ],
    low: [
      both(13, ["wwww........", "wwww........", "wwww........", "wwww........", "rrr........."]),
      [8, GOHEI],
    ],
    lifted: [
      both(9, ["rrr.........", "wwww........", "wwww........", "wwww........", ".www........"]),
      [2, GOHEI],
    ],
  },
];

const HATS: readonly Layer[] = [
  // mob cap
  both(5, ["........wwww", "......wwwwww", ".....wwwwwww", ".....rrrrrrr", "....wwwwwwww"]),
  // witch hat
  both(3, [
    "...........k",
    "..........kk",
    ".........kkk",
    "........kkkk",
    "........yyyy",
    "....kkkkkkkk",
    "....kkkkkkkk",
  ]),
  // hair ribbon
  both(6, ["....rr......", "....rrr...rr", "....rrrrrrrr", "....rr....rr"]),
  // bunny ears
  both(2, [
    "......ww....",
    ".....wpw....",
    ".....wpw....",
    ".....wpw....",
    ".....wpww...",
    "......wwww..",
    ".......wwwww",
    "........wwww",
  ]),
  // small crown
  both(6, [".......y...y", ".......yy.yy", ".......yyyyr", ".......yyyyy"]),
];

const HELPER_BODIES = ["#b06ad9", "#e0609a", "#4aa8e0", "#d9a13a", "#5cbf6a"];

export const helperArt = (n: number): Costume => ({
  body: HELPER_BODIES[(n * 3) % HELPER_BODIES.length]!,
  eye: "#1c1426",
  eyes: [12, 13],
  layers: [HATS[n % HATS.length]!],
});

export const PLAIN: Costume = { body: "#d97757", eye: "#2a130c", eyes: [12, 13], layers: [] };

const FLY = [
  ".................",
  ".........kk......",
  ".......kkkk......",
  "......kkkkk......",
  "......kkkkkk.....",
  ".....kkkkkkk.....",
  ".....wwwwwww.....",
  "....kkwwkwwkk....",
  ".kkkkkkwwwkkkkkk.",
  "..kkkkkkkkkkkkk..",
  "...ooooooooooo...",
  "...ooooooooooo...",
  ".ooooooooooooooo.",
  ".ooooooooooooooo.",
  "...ooooooooooo...",
  "...ooooooooooo...",
  "...o.o.....o.o...",
  "...o.o.....o.o...",
];
/** Turning left: the head comes round. */
const BANK = [
  ".................",
  "..........kkk....",
  "........kkkk.....",
  "......kkkkk......",
  ".....kkkkkk......",
  "....kkkkkkk......",
  "....wwwwwwww.....",
  "...kkkkkkkwwww...",
  "kkkkkkkkkkkwwkkk.",
  ".kkkkkkkkkkkkkk..",
  "..ooooooooooo....",
  "..oeoooooooooo...",
  "ooeoooooooooooo..",
  "ooooooooooooooo..",
  "..oooooooooooo...",
  "...ooooooooooo...",
  "...o.o....o.o....",
  "....o.o....o.o...",
];
const flip = (rows: readonly string[]) => rows.map((row) => [...row].reverse().join(""));

const PILOT_WIDE = 23;
const PILOT_TALL = 25;

/** The broom lies across the picture under its rider, `lean` radians off upright, straw at the back. */
function ride(rider: readonly string[], lean: number, puff: number): string[] {
  return Array.from({ length: PILOT_TALL }, (_, y) =>
    Array.from({ length: PILOT_WIDE }, (_unused, x) => {
      const over = rider[y]?.[x - 3];
      if (over && over !== ".") return over;
      const dx = x - 11;
      const dy = y - 14;
      const along = dy * Math.cos(lean) - dx * Math.sin(lean);
      const off = dx * Math.cos(lean) + dy * Math.sin(lean);
      if (along < -13) return ".";
      if (along < 3) return Math.abs(off) < 0.8 ? "n" : ".";
      if (along < 4.6) return Math.abs(off) < 2 ? "r" : ".";
      const straw = Math.round(off);
      const end = 10 + ((straw + puff) & 1) * 1.4;
      if (along > end || Math.abs(off) > 1.6 + (along - 4) * 0.55) return ".";
      return straw % 3 === 0 ? "h" : "y";
    }).join(""),
  );
}

/** The player: a Claude on a broom, seen from behind. Straight, left and right, two frames each. */
export const PILOT: readonly (readonly string[])[] = [
  [FLY, 0.62],
  [BANK, -0.9],
  [flip(BANK), 0.9],
].flatMap(([rider, lean]) => [0, 1].map((puff) => ride(rider as string[], lean as number, puff)));
export const PILOT_INK: Record<string, string> = {
  ...INK,
  k: "#4d4676",
  h: "#c98a1e",
  n: "#a8693a",
  o: "#d97757",
  e: "#2a130c",
};

/** The same Claude from the front, for its own cut-in. */
export const PILOT_FACE: Costume = {
  body: "#d97757",
  eye: "#2a130c",
  eyes: [12, 13],
  layers: [
    [
      0,
      [
        "..............kkk.......",
        "...........kkkkk........",
        "..........kkkkk.........",
        ".........kkkkkkk........",
        "........kkkkkkkk........",
        "........wwwwwwwww.......",
        ".......kkkkkkwwkww......",
        "..kkkkkkkkkkkkwwkkkkkk..",
        "...kkkkkkkkkkkkkkkkkk...",
        "......yy.yy..yy.yy......",
      ].map((row) => row.replaceAll("k", "v")),
    ],
  ],
};

/** Every square that is painted, as `[column, row, color]`. */
export function squares(costume: Costume | OwnBody, pose: Pose): [number, number, string][] {
  const grid = Array.from({ length: TALL }, () => Array<string | undefined>(WIDE));
  const fill = (x: number, y: number, w: number, h: number, color: string | undefined) => {
    for (let row = y; row < y + h; row += 1) {
      for (let column = x; column < x + w; column += 1) grid[row]![column] = color;
    }
  };
  const paint = (top: number, art: readonly string[], ink: Readonly<Record<string, string>>) =>
    art.forEach((line, y) => {
      for (let x = 0; x < line.length; x += 1) {
        const color = ink[line[x]!];
        if (color) grid[top + y]![x] = color;
      }
    });
  const painted = () =>
    grid.flatMap((row, y) =>
      row.flatMap((color, x): [number, number, string][] => (color ? [[x, y, color]] : [])),
    );
  if ("poses" in costume) {
    paint(0, costume.poses[pose], { ...INK, ...costume.ink });
    return painted();
  }
  fill(6, 10, 12, 8, costume.body);
  fill(4, pose === "cast" ? 11 : 14, 16, 2, costume.body);
  for (const x of pose === "step" ? [6, 9, 14, 17] : [7, 9, 14, 16])
    fill(x, 18, 1, 2, costume.body);
  for (const row of costume.eyes) {
    fill(8, row, 1, 1, costume.eye);
    fill(15, row, 1, 1, costume.eye);
  }
  const held = pose === "cast" ? costume.lifted : costume.low;
  for (const [top, art] of [...costume.layers, ...(held ?? [])]) paint(top, art, INK);
  return painted();
}
