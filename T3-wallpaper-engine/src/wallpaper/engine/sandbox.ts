import runtimeSource from "./runtime.js?raw";
import type { RunningScene, SceneOptions } from "./runtime";

/** Starter for a new scene: dots that follow the pointer. */
export const SCENE_TEMPLATE = `// Return what your scene reacts to. All parts are optional.
// stage: ctx, width, height, dark, accent, images, sound
const dots = [];

return {
  // Runs about 30 times a second, or as often as the wallpaper settings say.
  frame(dt, time) {
    const { ctx, width, height, accent } = stage;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = accent;
    for (const dot of dots) {
      dot.age += dt;
      ctx.globalAlpha = Math.max(0, 1 - dot.age / 2);
      ctx.fillRect(dot.x, dot.y + dot.age * 40, 4, 4);
    }
    while (dots.length > 0 && dots[0].age > 2) dots.shift();
  },
  move(x, y) {
    dots.push({ x, y, age: 0 });
  },
  // Left click on open space.
  press(x, y) {
    for (let i = 0; i < 40; i++) {
      dots.push({ x: x + (Math.random() - 0.5) * 160, y: y + (Math.random() - 0.5) * 160, age: 0 });
    }
  },
  // Right click on open space.
  feed(x, y) {},
};
`;

/** Keeps the code inside its script element. */
const inScript = (code: string) =>
  code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");

/**
 * The page a user's scene runs in. The frame has no origin and the page may load nothing, so the
 * scene can draw and hear the pointer, but cannot reach T3 Code, its data or the network.
 */
export function sandboxPage(code: string, options: SceneOptions): string {
  const { dark, accent, still, fps = null, canvas = {} } = options;
  return `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}canvas{display:block;width:100%;height:100%}</style>
<canvas></canvas>
<script>
const tell = (type, message) => parent.postMessage({ wallpaper: type, message }, "*");
addEventListener("error", (event) => tell("error", event.message));
</script>
<script>${inScript(runtimeSource.replace("export function", "function"))}</script>
<script>const scene = (stage) => {${inScript(code)}
};</script>
<script>
let running;
const begin = (images) => {
  running = mountScene(document.querySelector("canvas"), scene, {
  ...${JSON.stringify({ dark, accent, still, fps, canvas })},
  images,
  onSound: (request) => tell("sound", request),
  onError: (message) => tell("error", message),
  });
  tell("keys", running.keys());
  requestAnimationFrame(() => requestAnimationFrame(() => tell("ready")));
};
addEventListener("message", ({ source, data }) => {
  if (source !== parent || !Array.isArray(data)) return;
  if (data[0] === "begin") begin(data[1]);
  else if (data[0] === "ping") tell("pong");
  else running?.[data[0]]?.(...data.slice(1));
});
tell("waiting");
</script>`;
}

const PING_MS = 4000;
const MOST_MISSED = 3;
const MOST_KEYS = 16;

/** Runs a user's scene in `frame`, which must have `sandbox="allow-scripts"`. */
export function mountSandbox(
  frame: HTMLIFrameElement,
  code: string,
  options: SceneOptions & { readonly onReady?: () => void },
): RunningScene {
  const send = (...message: readonly unknown[]) => frame.contentWindow?.postMessage(message, "*");
  let failed = false;
  let missed = 0;
  let keys: readonly string[] = [];
  // The frame runs apart from the page, so a scene that never returns would go unnoticed.
  let pings: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    clearInterval(pings);
    window.removeEventListener("message", hear);
    frame.srcdoc = "";
  };
  const ping = () => {
    if (document.hidden) return;
    missed += 1;
    if (missed <= MOST_MISSED) return send("ping");
    stop();
    options.onError?.("frozen");
  };
  const hear = ({ source, data }: MessageEvent) => {
    if (source !== frame.contentWindow || typeof data !== "object" || data === null) return;
    if (data.wallpaper === "waiting") {
      send("begin", options.images ?? {});
      // [cheesecake] from here on, so a scene that never finishes starting is caught too
      pings ??= setInterval(ping, PING_MS);
    }
    if (data.wallpaper === "ready") options.onReady?.();
    if (data.wallpaper === "pong") missed = 0;
    if (data.wallpaper === "keys" && Array.isArray(data.message)) {
      keys = data.message.slice(0, MOST_KEYS).map(String);
    }
    if (data.wallpaper === "sound" && typeof data.message === "object" && data.message !== null) {
      options.onSound?.(data.message);
    }
    // One mistake can cause more errors; the first names it.
    if (data.wallpaper === "error" && !failed) {
      failed = true;
      options.onError?.(String(data.message).slice(0, 300));
    }
  };
  window.addEventListener("message", hear);
  frame.srcdoc = sandboxPage(code, options);
  return {
    keys: () => keys,
    key: (code, down) => {
      if (keys.includes(code)) send("key", code, down);
    },
    hear: (level, positions) => send("hear", level, positions),
    move: (x, y, dx, dy) => send("move", x, y, dx, dy),
    press: (x, y) => send("press", x, y),
    feed: (x, y) => send("feed", x, y),
    command: (name) => {
      send("command", name);
      return false;
    },
    recolor: (dark, accent) => send("recolor", dark, accent),
    setFps: (rate) => send("setFps", rate),
    pause: (paused) => send("pause", paused),
    stop,
  };
}
