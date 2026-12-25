/** The drawings, as plain shapes for `asciiSprite` to turn into characters. All original. */

type C = CanvasRenderingContext2D;

export const INK = "#2b1512";
const TAU = Math.PI * 2;

function disc(c: C, x: number, y: number, r: number, fill: string | CanvasGradient, line = 0) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = fill;
  c.fill();
  if (line > 0) {
    c.lineWidth = line;
    c.strokeStyle = INK;
    c.stroke();
  }
}

function oval(c: C, x: number, y: number, rx: number, ry: number, fill: string, line = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fillStyle = fill;
  c.fill();
  if (line > 0) {
    c.lineWidth = line;
    c.strokeStyle = INK;
    c.stroke();
  }
}

function stroke(c: C, color: string, width: number, path: () => void) {
  c.beginPath();
  path();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.stroke();
}

function shade(c: C, x: number, y: number, r: number, colors: ReadonlyArray<string>) {
  const gradient = c.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
  return gradient;
}

function star(c: C, x: number, y: number, r: number, color: string) {
  c.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const reach = i % 2 === 0 ? r : r * 0.34;
    const angle = (i * Math.PI) / 4;
    c.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
  }
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

export interface Pose {
  /** Degrees above level, of the arm on the left and on the right of the picture. */
  readonly left: number;
  readonly right: number;
  /** Turn of each stick beyond its arm. */
  readonly leftStick?: number;
  readonly rightStick?: number;
  readonly glow?: "left" | "right";
  readonly eyes: "open" | "shut" | "happy" | "sad" | "out";
  readonly mouth: "smile" | "open" | "big" | "frown" | "wavy";
  /** Below 1 squashes, above 1 stretches. */
  readonly tall?: number;
  /** Turn of the whole body in degrees. */
  readonly turn?: number;
  readonly tears?: boolean;
  readonly sparkle?: boolean;
}

export const POSES = {
  idle: { left: 18, right: 18, eyes: "open", mouth: "smile" },
  squash: { left: 8, right: 8, eyes: "open", mouth: "smile", tall: 0.9 },
  stretch: { left: 28, right: 28, eyes: "open", mouth: "smile", tall: 1.06 },
  blink: { left: 18, right: 18, eyes: "shut", mouth: "smile" },
  talk: { left: 34, right: 16, eyes: "open", mouth: "open" },
  hitLeft: { left: -28, right: 46, leftStick: -40, glow: "left", eyes: "happy", mouth: "open" },
  hitRight: { left: 46, right: -28, rightStick: -40, glow: "right", eyes: "happy", mouth: "open" },
  cheerA: { left: 62, right: 34, eyes: "happy", mouth: "big", tall: 1.05, sparkle: true },
  cheerB: { left: 34, right: 62, eyes: "happy", mouth: "big", tall: 0.94, sparkle: true },
  sadA: { left: -52, right: -52, eyes: "sad", mouth: "frown", tall: 0.93, tears: true },
  sadB: { left: -56, right: -56, eyes: "sad", mouth: "wavy", tall: 0.9, tears: true },
  clearA: { left: 68, right: 68, eyes: "happy", mouth: "big", tall: 1.07, sparkle: true },
  clearB: { left: 50, right: 50, eyes: "happy", mouth: "big", tall: 0.93, sparkle: true },
  fail: { left: -62, right: -62, eyes: "out", mouth: "wavy", tall: 0.78, turn: -26, tears: true },
  spin1: { left: 30, right: 30, eyes: "happy", mouth: "big", turn: 60 },
  spin2: { left: 30, right: 30, eyes: "happy", mouth: "big", turn: 120 },
  spin3: { left: 30, right: 30, eyes: "happy", mouth: "big", turn: 180 },
  spin4: { left: 30, right: 30, eyes: "happy", mouth: "big", turn: 240 },
  spin5: { left: 30, right: 30, eyes: "happy", mouth: "big", turn: 300 },
} satisfies Record<string, Pose>;

export type PoseName = keyof typeof POSES;

export const MASCOT_BOX = { w: 200, h: 194 } as const;

function arm(c: C, side: -1 | 1, degrees: number, stickTurn: number, glow: boolean) {
  const angle = (degrees * Math.PI) / 180;
  const sx = 100 + side * 50;
  const sy = 112;
  const hx = sx + side * Math.cos(angle) * 21;
  const hy = sy - Math.sin(angle) * 21;
  const stick = ((degrees + 30 + stickTurn) * Math.PI) / 180;
  const tx = hx + side * Math.cos(stick) * 36;
  const ty = hy - Math.sin(stick) * 36;
  const red = side < 0;
  const hit = red ? "#ff5a38" : "#3cc0ff";
  const wood = glow ? hit : "#c57f36";
  const sleeve = glow ? hit : "#ffd9a8";
  stroke(c, INK, 17, () => {
    c.moveTo(hx, hy);
    c.lineTo(tx, ty);
  });
  stroke(c, wood, 11, () => {
    c.moveTo(hx, hy);
    c.lineTo(tx, ty);
  });
  disc(c, tx, ty, 9, glow ? "#fff3a8" : "#ffecc4", 3.5);
  stroke(c, INK, 21, () => {
    c.moveTo(sx, sy);
    c.lineTo(hx, hy);
  });
  stroke(c, sleeve, 14, () => {
    c.moveTo(sx, sy);
    c.lineTo(hx, hy);
  });
  disc(c, hx, hy, 10, "#ffe2bd", 3.5);
}

/** The mascot: a festival drum with a red shell, a studded rim, a headband and a face. */
export function paintMascot(c: C, pose: Pose): void {
  const tall = pose.tall ?? 1;
  c.save();
  // feet stay on the ground while the body squashes
  c.translate(100, 184);
  c.scale(1 + (1 - tall) * 0.7, tall);
  c.translate(-100, -184);

  for (const side of [-1, 1] as const) {
    stroke(c, INK, 20, () => {
      c.moveTo(100 + side * 22, 150);
      c.lineTo(100 + side * 27, 172);
    });
    stroke(c, "#c73527", 13, () => {
      c.moveTo(100 + side * 22, 150);
      c.lineTo(100 + side * 27, 172);
    });
    oval(c, 100 + side * 31, 177, 21, 11, "#e8a23c", 4);
    oval(c, 100 + side * 33, 174, 11, 4, "#ffd58a");
  }

  c.translate(100, 100);
  c.rotate(((pose.turn ?? 0) * Math.PI) / 180);
  c.translate(-100, -100);

  disc(c, 100, 100, 61, shade(c, 100, 100, 65, ["#ff8a62", "#ee3b28", "#b01c14"]), 7);
  for (let i = 0; i < 14; i += 1) {
    const angle = (i / 14) * TAU + 0.22;
    const y = 100 + Math.sin(angle) * 53.5;
    if (y < 72) continue;
    disc(c, 100 + Math.cos(angle) * 53.5, y, 4.8, "#ffe169", 2);
  }
  disc(c, 100, 100, 46, "#fff1cf", 5);
  disc(c, 100, 100, 38.5, shade(c, 100, 100, 45, ["#f4fdff", "#bfeaff", "#86cdf0"]));

  // headband, with its knot to one side
  stroke(c, INK, 21, () => c.arc(100, 100, 52, Math.PI * 1.16, Math.PI * 1.84));
  stroke(c, "#fdfdfd", 15, () => c.arc(100, 100, 52, Math.PI * 1.16, Math.PI * 1.84));
  stroke(c, "#2f55c0", 5, () => c.arc(100, 100, 52, Math.PI * 1.17, Math.PI * 1.83));
  for (const [x, y] of [
    [172, 46],
    [180, 76],
  ] as const) {
    c.beginPath();
    c.moveTo(142, 62);
    c.lineTo(x, y - 9);
    c.lineTo(x - 4, y + 10);
    c.closePath();
    c.fillStyle = "#fdfdfd";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.stroke();
  }
  disc(c, 142, 62, 9, "#2f55c0", 4);

  for (const side of [-1, 1] as const) {
    const x = 100 + side * 18;
    const y = 90;
    if (pose.eyes === "open") {
      oval(c, x, y, 9, 12.5, "#1b0f0d");
      disc(c, x + 3, y - 5, 4, "#ffffff");
    } else if (pose.eyes === "happy") {
      stroke(c, INK, 6.5, () => {
        c.moveTo(x - 10, y + 4);
        c.lineTo(x, y - 7);
        c.lineTo(x + 10, y + 4);
      });
    } else if (pose.eyes === "shut") {
      stroke(c, INK, 6, () => {
        c.moveTo(x - 9, y + 2);
        c.quadraticCurveTo(x, y + 7, x + 9, y + 2);
      });
    } else if (pose.eyes === "sad") {
      oval(c, x, y + 3, 8, 8, "#1b0f0d");
      disc(c, x + 2, y + 1, 3, "#ffffff");
      stroke(c, INK, 5, () => {
        c.moveTo(x - side * 11, y - 14);
        c.lineTo(x + side * 10, y - 4);
      });
    } else {
      stroke(c, INK, 5.5, () => {
        c.moveTo(x - 8, y - 7);
        c.lineTo(x + 8, y + 7);
        c.moveTo(x + 8, y - 7);
        c.lineTo(x - 8, y + 7);
      });
    }
    oval(c, 100 + side * 29, 110, 9, 6, "#ff8fa6");
    if (pose.tears === true) oval(c, 100 + side * 25, 112, 5.5, 10, "#2f9bff", 2);
  }

  if (pose.mouth === "smile") {
    stroke(c, INK, 5, () => c.arc(100, 108, 9, Math.PI * 0.12, Math.PI * 0.88));
  } else if (pose.mouth === "open") {
    oval(c, 100, 117, 9, 10, "#7d1520", 3.5);
    oval(c, 100, 121, 5.5, 4.5, "#ff7f8c");
  } else if (pose.mouth === "big") {
    c.beginPath();
    c.arc(100, 110, 18, 0, Math.PI);
    c.closePath();
    c.fillStyle = "#7d1520";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.stroke();
    oval(c, 100, 122, 10, 5.5, "#ff7f8c");
  } else if (pose.mouth === "frown") {
    stroke(c, INK, 5, () => c.arc(100, 124, 10, Math.PI * 1.15, Math.PI * 1.85));
  } else {
    stroke(c, INK, 4.5, () => {
      c.moveTo(86, 118);
      c.quadraticCurveTo(93, 110, 100, 118);
      c.quadraticCurveTo(107, 126, 114, 118);
    });
  }

  arm(c, -1, pose.left, pose.leftStick ?? 0, pose.glow === "left");
  arm(c, 1, pose.right, pose.rightStick ?? 0, pose.glow === "right");
  c.restore();

  if (pose.sparkle === true) {
    star(c, 16, 34, 14, "#ffe45c");
    star(c, 188, 132, 11, "#ffe45c");
    star(c, 24, 150, 8, "#fff6b0");
  }
}

export const DON = "#f0492f";
export const KA = "#38b6d8";
export const ROLL = "#f8c21c";
export const BALLOON = "#f2762a";

/** A note's head in a 100 × 100 box: ink edge, white rim, plain color. */
export function paintNote(c: C, color: string, big: boolean): void {
  if (big) disc(c, 50, 50, 49, "#ffd84a", 3);
  disc(c, 50, 50, big ? 44 : 48, "#fff8ec", 4);
  const radius = big ? 33 : 37;
  const light = color === DON ? "#ff8b68" : color === KA ? "#8fe2f2" : "#ffe58a";
  disc(c, 50, 50, radius, shade(c, 50, 50, radius, [light, color, color]), 3);
}

export function paintRing(c: C): void {
  stroke(c, "#e2dbd0", 7, () => c.arc(50, 50, 45, 0, TAU));
  stroke(c, "#b5ada2", 6, () => c.arc(50, 50, 29, 0, TAU));
}

export function paintFlash(c: C, color: string): void {
  disc(c, 50, 50, 48, color);
  disc(c, 50, 50, 24, "#fff6e0");
}

/** Go-Go fire, in a 100 × 110 box standing on its bottom edge. */
export function paintFlame(c: C, frame: number): void {
  const sway = [0, 7, -5, 3][frame % 4]!;
  const lift = [0, 9, 3, 12][frame % 4]!;
  const tongue = (x: number, base: number, width: number, top: number, color: string) => {
    c.beginPath();
    c.moveTo(x - width, base);
    c.bezierCurveTo(x - width * 1.3, base - 26, x - 6, base - 34, x + sway, top);
    c.bezierCurveTo(x + 8, base - 30, x + width * 1.3, base - 24, x + width, base);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  };
  tongue(24, 108, 18, 52 - lift, "#e2351c");
  tongue(76, 108, 18, 40 + lift, "#e2351c");
  tongue(50, 110, 32, 6 + lift, "#ee4a1c");
  tongue(50, 110, 22, 38 - lift * 0.6, "#ff9a1f");
  tongue(50, 110, 12, 68 - lift * 0.5, "#ffe35a");
}

/** The drum at the lane's left. Its skin lights for a red hit, its rim for a blue one. */
export function paintDrum(c: C, lit: "none" | "don" | "ka"): void {
  disc(c, 50, 50, 48, "#8d4c20", 4);
  disc(c, 50, 50, 41, lit === "ka" ? "#48d2ff" : "#d8a96a", 4);
  disc(c, 50, 50, 30, lit === "don" ? "#ff5133" : "#f7e8c4", 4);
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * TAU;
    disc(c, 50 + Math.cos(angle) * 44.5, 50 + Math.sin(angle) * 44.5, 2.6, "#ffd96a");
  }
}

/** The orb at the end of the soul gauge. */
export function paintOrb(c: C, lit: boolean): void {
  disc(c, 50, 50, 46, lit ? "#ffcf2e" : "#4a443d", 6);
  star(c, 50, 50, 42, lit ? "#fff6b8" : "#77706a");
  disc(c, 50, 50, 12, lit ? "#ff7a1f" : "#5c564f");
}

/** A small dancer in a happi coat, 60 × 100. */
export function paintDancer(c: C, coat: string, up: boolean): void {
  const hands = up
    ? [
        [8, 14],
        [52, 40],
      ]
    : [
        [8, 40],
        [52, 14],
      ];
  for (const [x, y] of hands) {
    stroke(c, coat, 9, () => {
      c.moveTo(30, 46);
      c.lineTo(x!, y!);
    });
    disc(c, x!, y!, 6, "#ffd9a8");
  }
  stroke(c, "#f4ead2", 9, () => {
    c.moveTo(24, 74);
    c.lineTo(up ? 16 : 22, 94);
    c.moveTo(36, 74);
    c.lineTo(up ? 38 : 46, 94);
  });
  c.beginPath();
  c.moveTo(20, 40);
  c.lineTo(40, 40);
  c.lineTo(48, 76);
  c.lineTo(12, 76);
  c.closePath();
  c.fillStyle = coat;
  c.fill();
  stroke(c, "#fff4d6", 6, () => {
    c.moveTo(16, 62);
    c.lineTo(44, 62);
  });
  disc(c, 30, 26, 15, "#ffd9a8", 3);
  stroke(c, "#2f55c0", 5, () => {
    c.moveTo(17, 19);
    c.lineTo(43, 19);
  });
  disc(c, 25, 29, 2.8, INK);
  disc(c, 35, 29, 2.8, INK);
}
