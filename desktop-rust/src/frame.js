// [cheesecake] window buttons in the page's top bar, and the API Electron's pages read the bar from
(function frame(look) {
  if (window.top !== window || window.__frame) return;
  const HIGH = 40;
  const WIDE = 46;
  const act = (action) =>
    window.ipc.postMessage(JSON.stringify({ id: 0, method: "frame", args: [action] }));

  const overlay = new EventTarget();
  // [cheesecake] the bar keeps its size on screen when the page is zoomed
  const zoom = () => window.devicePixelRatio / look.scale || 1;
  Object.defineProperties(overlay, {
    visible: { get: () => look.shown },
    getTitlebarAreaRect: {
      value: () =>
        look.shown
          ? new DOMRect(0, 0, window.innerWidth - (3 * WIDE) / zoom(), HIGH / zoom())
          : new DOMRect(),
    },
  });
  Object.defineProperty(navigator, "windowControlsOverlay", { value: overlay });

  // [cheesecake] these stand in for env(titlebar-area-*), which WebView2 does not have
  const bar = document.createElement("style");
  const host = document.createElement("z3-frame");
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `<style>
    :host { all: initial; position: fixed; top: 0; right: 0; z-index: 2147483647; display: flex;
      height: var(--z3-bar-height); -webkit-app-region: no-drag; color: #1f2937; }
    :host([hidden]) { display: none; }
    :host-context(html.dark) { color: #f8fafc; }
    button { all: unset; display: grid; place-items: center; width: calc(var(--z3-buttons-width) / 3);
      font: calc(var(--z3-bar-height) / 4) "Segoe Fluent Icons", "Segoe MDL2 Assets";
      transition: background-color 120ms; }
    button:hover, button[data-pointer] { background: rgb(128 128 128 / 0.22); }
    button:active, button[data-pointer="2"] { background: rgb(128 128 128 / 0.34); }
    .close:hover { background: #c42b1c; color: #fff; }
    .close:active { background: #b3271a; color: #fff; }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }
  </style>
  <button tabindex="-1" aria-label="Minimize">\uE921</button>
  <button tabindex="-1" aria-label="Maximize">\uE922</button>
  <button tabindex="-1" aria-label="Close" class="close">\uE8BB</button>`;
  const [small, big, close] = shadow.querySelectorAll("button");
  small.onclick = () => act("minimize");
  big.onclick = () => act("maximize");
  close.onclick = () => act("close");
  // [cheesecake] the caret stays where it was
  shadow.addEventListener("mousedown", (event) => event.preventDefault());

  let drawn = "";
  const draw = () => {
    const size = zoom();
    host.hidden = !look.shown;
    bar.textContent = `html { --z3-bar-height: ${HIGH / size}px; --z3-buttons-width: ${(3 * WIDE) / size}px; }
html.wco {
  --native-titlebar-height: var(--z3-bar-height);
  --workspace-topbar-height: max(40px, var(--z3-bar-height));
  --workspace-controls-top: 0px;
  --workspace-controls-left: var(--workspace-controls-left-inset);
  --workspace-controls-right: calc(var(--z3-buttons-width) + 0.75rem);
  --workspace-native-controls-inset: calc(var(--z3-buttons-width) + 0.75rem);
}`;
    big.textContent = look.maximized ? "\uE923" : "\uE922";
    big.ariaLabel = look.maximized ? "Restore" : "Maximize";
    if (look.pointer) big.dataset.pointer = look.pointer;
    else delete big.dataset.pointer;
    const now = `${look.shown} ${size} ${window.innerWidth}`;
    if (now === drawn) return;
    drawn = now;
    overlay.dispatchEvent(new Event("geometrychange"));
  };
  window.addEventListener("resize", draw);
  Object.defineProperty(window, "__frame", {
    value: (next) => {
      look = next;
      draw();
    },
  });

  // [cheesecake] beside <body>, so a dialog that disables the page leaves the buttons alone
  const attach = () => {
    document.documentElement.append(bar, host);
    draw();
  };
  if (document.body) attach();
  else document.addEventListener("DOMContentLoaded", attach, { once: true });

  // [cheesecake] a thread window asks for its bar right after it opens, sooner than Rust can run this
  const open = window.open.bind(window);
  window.open = (...args) => {
    const child = open(...args);
    const plain = { shown: true, maximized: false, pointer: 0, scale: look.scale };
    if (child) {
      const script = child.document.createElement("script");
      script.textContent = `(${frame})(${JSON.stringify(plain)})`;
      child.document.head.append(script);
      script.remove();
    }
    return child;
  };
})(__LOOK__);
