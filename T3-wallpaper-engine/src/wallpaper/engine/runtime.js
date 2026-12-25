// [cheesecake] plain JS, no imports: also pasted as text into the sandbox for user scenes
export function mountScene(canvas, create, options) {
  let context = null;
  let frameId = 0;
  let timer = 0;
  let last = 0;
  let due = 0;
  let fps = options.fps ?? null;
  let time = 0;
  let stopped = false;
  let handlers = {};
  const fail = (error) => {
    stop();
    options.onError?.(error instanceof Error ? error.message : String(error));
  };
  const call = (name, ...args) => {
    if (stopped) return undefined;
    try {
      return handlers[name]?.(...args);
    } catch (error) {
      fail(error);
      return undefined;
    }
  };

  let positions = {};
  let heardAt = 0;
  const sound = {
    level: 0,
    play: (name, { loop = false, volume = 1 } = {}) =>
      options.onSound?.({ name: String(name), loop, volume }),
    stop: (name) => options.onSound?.({ name: String(name), stop: true }),
    // [cheesecake] positions come 20 times a second; in between the clock fills in
    time: (name) =>
      positions[name] === undefined ? null : positions[name] + (performance.now() - heardAt) / 1000,
  };

  const stage = {
    canvas,
    width: 0,
    height: 0,
    dark: options.dark,
    accent: options.accent,
    still: options.still,
    canvasSettings: options.canvas ?? {},
    images: options.images ?? {},
    sound,
    /** The 2D context, in CSS pixels. A scene that draws the canvas itself never asks for it. */
    get ctx() {
      if (context === null) {
        context = canvas.getContext("2d", stage.canvasSettings);
        fit();
      }
      return context;
    },
  };

  function fit() {
    if (context === null) return;
    const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
    canvas.width = Math.round(stage.width * ratio);
    canvas.height = Math.round(stage.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  function measure() {
    const { width, height } = canvas.getBoundingClientRect();
    if (width === 0 || (width === stage.width && height === stage.height)) return false;
    stage.width = width;
    stage.height = height;
    fit();
    return true;
  }
  // [cheesecake] sleeps until the frame is due: waking on every refresh costs a lot on a 240 Hz screen.
  // Never long, so a scene that speeds up on a click does so at once.
  function next() {
    const wait = Math.min(40, due - performance.now() - 8);
    if (wait < 5) frameId = requestAnimationFrame(tick);
    else timer = setTimeout(() => (frameId = requestAnimationFrame(tick)), wait);
  }
  function tick(now) {
    if (stopped) return;
    // [cheesecake] 30 fps is enough for a background; a calm scene asks for less
    const gap = 1000 / (fps ?? call("rate") ?? 30);
    if (now < due - 2) return next();
    // [cheesecake] counting from when it was due keeps 60 fps even on a 144 Hz screen
    due = now - due > gap ? now + gap : due + gap;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    time += dt;
    next();
    call("frame", dt, time);
  }
  function pause(paused) {
    clearTimeout(timer);
    cancelAnimationFrame(frameId);
    if (paused || stopped || options.still || !handlers.frame) return;
    last = performance.now();
    due = last;
    frameId = requestAnimationFrame(tick);
  }
  function stop() {
    if (stopped) return;
    try {
      handlers.stop?.();
    } catch {
      // A scene that fails while stopping is gone anyway.
    }
    stopped = true;
    clearTimeout(timer);
    cancelAnimationFrame(frameId);
    observer.disconnect();
  }

  // oxlint-disable-next-line t3code/no-raw-resize-observer -- also runs in the sandbox, without T3 Code or React
  const observer = new ResizeObserver(() => {
    if (!stopped && measure()) {
      call("resize");
      if (options.still) call("frame", 0, time);
    }
  });
  measure();
  try {
    handlers = create(stage) ?? {};
    observer.observe(canvas);
    if (options.still) call("frame", 0, 0);
    else pause(false);
  } catch (error) {
    fail(error);
  }

  return {
    keys: () => (Array.isArray(handlers.keys) ? handlers.keys.map(String) : []),
    key: (code, down) => call("key", code, down),
    hear(level, at) {
      sound.level = level;
      positions = at;
      heardAt = performance.now();
    },
    move: (x, y, dx, dy) => call("move", x, y, dx, dy),
    press: (x, y) => call("press", x, y),
    feed: (x, y, what) => call("feed", x, y, what),
    command: (name) => call("command", name),
    /** Tells the scene about new colors without a restart. */
    recolor(dark, accent) {
      stage.dark = dark;
      stage.accent = accent;
      call("recolor");
      if (options.still) call("frame", 0, time);
    },
    /** Frames per second to keep; `null` lets the scene choose. */
    setFps(rate) {
      fps = rate;
      due = 0;
    },
    pause,
    stop,
  };
}
