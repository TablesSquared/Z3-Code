/**
 * A water surface: waves on a grid, worked out by the processor, and a pane that bends a picture by
 * their slopes on the graphics card and writes the rings over it in signs. Without a graphics card,
 * only the signs are drawn.
 */
const CELL = 6;
/** Steps per second. With `SPEED` this gives waves of about 250 pixels a second. */
const STEPS = 60;
const SPEED = 0.48;
const FADE = 0.984;
const EDGE_CELLS = 10;
const SLOPE = 300;
/** A drop goes on bobbing for a while, and every bob sends out one more ring. */
const BOB_SECONDS = 0.7;
const BOBS_PER_SECOND = 3.4;

/** Faint to strong; the four strokes in the middle follow the ring. */
const SIGNS = [".", ":", "-", "/", "|", "\\", "+", "*", "#", "@"];
/** From this steepness on a cell has a sign. */
const FAINTEST = 0.035;
const STRONGEST = 0.55;

interface Drop {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly force: number;
  age: number;
}

const VERTEX = `attribute vec2 at; varying vec2 uv;
void main() { uv = vec2(at.x, 1.0 - at.y); gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAGMENT = `precision highp float;
varying vec2 uv;
uniform sampler2D pond, waves, signs;
uniform vec2 size, cells, sign;
uniform float dark;
vec2 slopeAt(vec2 p) { return texture2D(waves, p).rg * 2.0 - 1.0 - 1.0 / 255.0; }
vec2 smoothSlope(vec2 p) {
  vec2 step = 0.5 / cells;
  return 0.25 * (slopeAt(p + step) + slopeAt(p - step)
    + slopeAt(p + vec2(step.x, -step.y)) + slopeAt(p + vec2(-step.x, step.y)));
}
void main() {
  vec2 slope = smoothSlope(uv);
  vec2 bend = slope * 12.0 / size;
  vec3 color = vec3(
    texture2D(pond, uv + bend * 0.95).r,
    texture2D(pond, uv + bend).g,
    texture2D(pond, uv + bend * 1.06).b);
  vec2 at = uv * size / sign;
  vec2 lean = smoothSlope((floor(at) + 0.5) * sign / size);
  float steep = length(lean);
  float strong = clamp((steep - ${FAINTEST}) / ${STRONGEST - FAINTEST}, 0.0, 1.0);
  float which = strong < 0.06 ? 0.0 : strong < 0.14 ? 1.0
    : strong < 0.42 ? 2.0 + mod(floor(atan(-lean.x, lean.y) / 0.7853982 + 0.5) + 8.0, 4.0)
    : strong < 0.55 ? 6.0 : strong < 0.7 ? 7.0 : strong < 0.86 ? 8.0 : 9.0;
  float ink = texture2D(signs, vec2((which + fract(at.x)) / ${SIGNS.length}.0, fract(at.y))).a;
  ink *= step(${FAINTEST}, steep);
  float facing = dot(lean, vec2(0.6, 0.8)) / max(steep, 0.001);
  vec3 bright = mix(vec3(0.16, 0.46, 0.44), vec3(0.86, 1.0, 0.96), clamp(strong * 1.5, 0.0, 1.0));
  bright *= facing > 0.0 ? 1.0 : 0.62;
  vec3 deep = mix(vec3(0.3, 0.55, 0.53), vec3(0.02, 0.24, 0.25), clamp(strong * 1.5, 0.0, 1.0));
  float share = ink * (0.45 + 0.55 * min(1.0, strong * 2.0));
  color *= 1.0 - 0.22 * strong * dark;
  gl_FragColor = vec4(mix(color, mix(deep, bright, dark), share), 1.0);
}`;

/** The signs side by side, white on nothing. */
function drawSigns(width: number, height: number, scale: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale) * SIGNS.length;
  canvas.height = Math.round(height * scale);
  const pen = canvas.getContext("2d")!;
  pen.font = `700 ${canvas.height * 0.92}px ui-monospace, Consolas, monospace`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = "#ffffff";
  for (const [at, sign] of SIGNS.entries()) {
    pen.fillText(sign, ((at + 0.5) * canvas.width) / SIGNS.length, canvas.height / 2);
  }
  return canvas;
}

/** The same choice as in the shader. */
function signFor(slopeX: number, slopeY: number, strong: number): string {
  if (strong < 0.14) return SIGNS[strong < 0.06 ? 0 : 1]!;
  if (strong < 0.42) {
    const turn = Math.floor(Math.atan2(-slopeX, slopeY) / (Math.PI / 4) + 0.5) + 8;
    return SIGNS[2 + (turn % 4)]!;
  }
  return SIGNS[strong < 0.55 ? 6 : strong < 0.7 ? 7 : strong < 0.86 ? 8 : 9]!;
}

function openPane() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
  if (gl === null) return null;
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, "at");
  gl.vertexAttribPointer(gl.getAttribLocation(program, "at"), 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  for (const unit of [0, 1, 2]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  const place = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1i(place("pond"), 0);
  gl.uniform1i(place("waves"), 1);
  gl.uniform1i(place("signs"), 2);
  return {
    canvas,
    gl,
    size: place("size"),
    cells: place("cells"),
    sign: place("sign"),
    dark: place("dark"),
  };
}

export interface Water {
  size(width: number, height: number, scale: number): void;
  /** Something pushes the surface at (x, y) and goes on bobbing there. */
  drop(x: number, y: number, radius: number, force: number): void;
  /** Moves the waves on; `false` when the water is flat and nothing was done. */
  advance(dt: number): boolean;
  /** How steep the surface is under a point. */
  slope(x: number, y: number): readonly [number, number];
  /** Draws the picture with the water over it. */
  show(
    pen: CanvasRenderingContext2D,
    picture: HTMLCanvasElement,
    changed: boolean,
    dark: boolean,
  ): void;
  stop(): void;
}

export function openWater(gpu: boolean): Water {
  const pane = gpu ? openPane() : null;
  let columns = 0;
  let rows = 0;
  let width = 0;
  let height = 0;
  let signWidth = 10;
  let signHeight = 13;
  let now = new Float32Array();
  let before = new Float32Array();
  let keep = new Float32Array();
  let slopes = new Uint8Array();
  let rest = 0;
  let calmAt = 0;
  let time = 0;
  let drops: Drop[] = [];

  /** Adds a drop's push for one step: a soft ring as wide as the thing that floats there. */
  const push = (drop: Drop) => {
    const share = 1 - drop.age / BOB_SECONDS;
    const beat = Math.cos(drop.age * BOBS_PER_SECOND * Math.PI * 2);
    const force = -drop.force * beat * share * share;
    const ring = drop.radius / CELL;
    const thick = 1.9;
    const reach = Math.ceil(ring + thick * 3);
    const middleX = drop.x / CELL;
    const middleY = drop.y / CELL;
    for (let y = -reach; y <= reach; y += 1) {
      const row = Math.round(middleY) + y;
      if (row < 1 || row >= rows - 1) continue;
      for (let x = -reach; x <= reach; x += 1) {
        const column = Math.round(middleX) + x;
        if (column < 1 || column >= columns - 1) continue;
        const off = (Math.hypot(column - middleX, row - middleY) - ring) / thick;
        now[row * columns + column]! += force * Math.exp(-off * off);
      }
    }
  };

  const step = () => {
    for (const drop of drops) {
      push(drop);
      drop.age += 1 / STEPS;
    }
    if (drops.length > 0) drops = drops.filter(({ age }) => age < BOB_SECONDS);
    for (let row = 1; row < rows - 1; row += 1) {
      for (let at = row * columns + 1, end = at + columns - 2; at < end; at += 1) {
        const here = now[at]!;
        const up = at - columns;
        const down = at + columns;
        // the corners count too, or the rings turn into diamonds
        const pull =
          (4 * (now[at - 1]! + now[at + 1]! + now[up]! + now[down]!) +
            now[up - 1]! +
            now[up + 1]! +
            now[down - 1]! +
            now[down + 1]! -
            20 * here) /
          6;
        before[at] = (2 * here - before[at]! + SPEED * pull) * keep[at]!;
      }
    }
    [now, before] = [before, now];
  };

  const read = () => {
    for (let row = 1; row < rows - 1; row += 1) {
      for (let at = row * columns + 1, end = at + columns - 2; at < end; at += 1) {
        const x = 128 + (now[at + 1]! - now[at - 1]!) * SLOPE;
        const y = 128 + (now[at + columns]! - now[at - columns]!) * SLOPE;
        slopes[at * 4] = x < 0 ? 0 : x > 255 ? 255 : x;
        slopes[at * 4 + 1] = y < 0 ? 0 : y > 255 ? 255 : y;
      }
    }
  };

  const slopeAt = (x: number, y: number): readonly [number, number] => {
    const column = Math.min(columns - 1, Math.max(0, Math.round(x / CELL)));
    const row = Math.min(rows - 1, Math.max(0, Math.round(y / CELL)));
    const at = (row * columns + column) * 4;
    return [(slopes[at]! - 128) / 128, (slopes[at + 1]! - 128) / 128];
  };

  return {
    size(nextWidth, nextHeight, scale) {
      width = nextWidth;
      height = nextHeight;
      columns = Math.max(4, Math.ceil(width / CELL));
      rows = Math.max(4, Math.ceil(height / CELL));
      const cells = columns * rows;
      now = new Float32Array(cells);
      before = new Float32Array(cells);
      slopes = new Uint8Array(cells * 4).fill(128);
      // the waves run out at the edges instead of coming back
      keep = Float32Array.from({ length: cells }, (_, at) => {
        const column = at % columns;
        const row = (at / columns) | 0;
        const inside = Math.min(column, columns - 1 - column, row, rows - 1 - row) / EDGE_CELLS;
        return inside >= 1 ? FADE : FADE * (0.8 + 0.2 * inside);
      });
      drops = [];
      calmAt = 0;
      // the pond's own cells
      signWidth = Math.min(10, Math.max(7, Math.round(width / 150)));
      signHeight = signWidth + 3;
      if (pane === null) return;
      const { canvas, gl } = pane;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(pane.size, width, height);
      gl.uniform2f(pane.cells, columns, rows);
      gl.uniform2f(pane.sign, signWidth, signHeight);
      gl.activeTexture(gl.TEXTURE2);
      const signs = drawSigns(signWidth, signHeight, scale);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, signs);
    },
    drop(x, y, radius, force) {
      drops.push({ x, y, radius, force, age: 0 });
      calmAt = time + 5;
    },
    advance(dt) {
      if (time >= calmAt) return false;
      time += dt;
      rest = Math.min(rest + dt * STEPS, 6);
      for (; rest >= 1; rest -= 1) step();
      if (time >= calmAt) {
        now.fill(0);
        before.fill(0);
        slopes.fill(128);
      } else read();
      return true;
    },
    slope: slopeAt,
    show(pen, picture, changed, dark) {
      if (pane !== null) {
        const { gl } = pane;
        if (changed) {
          gl.activeTexture(gl.TEXTURE0);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
        }
        gl.activeTexture(gl.TEXTURE1);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          columns,
          rows,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          slopes,
        );
        gl.uniform1f(pane.dark, dark ? 1 : 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        pen.drawImage(pane.canvas, 0, 0, width, height);
        return;
      }
      pen.drawImage(picture, 0, 0, width, height);
      if (time >= calmAt) return;
      pen.font = `700 ${signHeight * 0.92}px ui-monospace, Consolas, monospace`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      for (let y = signHeight / 2; y < height; y += signHeight) {
        for (let x = signWidth / 2; x < width; x += signWidth) {
          const [slopeX, slopeY] = slopeAt(x, y);
          const steep = Math.hypot(slopeX, slopeY);
          if (steep < FAINTEST) continue;
          const strong = Math.min(1, (steep - FAINTEST) / (STRONGEST - FAINTEST));
          pen.fillStyle = dark ? (strong > 0.4 ? "#dcfff5" : "#4fa39c") : "#0d5355";
          pen.globalAlpha = 0.45 + 0.55 * Math.min(1, strong * 2);
          pen.fillText(signFor(slopeX, slopeY, strong), x, y);
        }
      }
      pen.globalAlpha = 1;
    },
    stop: () => pane?.gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}
