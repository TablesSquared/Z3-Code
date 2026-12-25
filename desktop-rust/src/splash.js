// [cheesecake] the loading screen: takes over from the logo Rust drew, leaves when the threads are there
(() => {
  if (window.top !== window) return;
  const began = performance.now();
  const state = window.__splash;
  const host = document.createElement("z3-splash");
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `<style>
    :host { all: initial; position: fixed; inset: 0; z-index: 2147483646; display: grid;
      place-items: center; background: #000; color: #f5f5f5; cursor: default; user-select: none;
      font: 13px/20px "Inter Variable", "Segoe UI", system-ui, sans-serif;
      transition: opacity 260ms ease-out; -webkit-app-region: drag; }
    :host([data-done]) { opacity: 0; pointer-events: none; -webkit-app-region: no-drag; }
    img { width: calc(72px / var(--zoom)); height: calc(72px / var(--zoom)); }
    div { position: absolute; top: calc(50% + 72px); display: grid; justify-items: center; gap: 14px;
      opacity: 0; transition: opacity 240ms ease-out; }
    div[data-shown] { opacity: 1; }
    i { width: 168px; height: 4px; border-radius: 2px; overflow: hidden;
      background: color-mix(in srgb, currentColor 14%, transparent); }
    i::after { content: ""; display: block; height: 100%; border-radius: 2px; background: currentColor;
      transform-origin: left; transform: scaleX(var(--part, 0)); transition: transform 500ms ease-out; }
    p { margin: 0; opacity: 0.68; }
    @media (prefers-reduced-motion: reduce) { :host, div, i::after { transition: none; } }
  </style>
  <img src="/apple-touch-icon.png" alt="Z3 Code" />
  <div role="status"><i aria-hidden="true"></i><p></p></div>`;
  const [logo, panel, bar, text] = ["img", "div", "i", "p"].map((name) =>
    shadow.querySelector(name),
  );
  host.style.setProperty("--zoom", state.zoom());

  let shown = "";
  const say = (part, words) => {
    if (shown === words) return;
    shown = words;
    bar.style.setProperty("--part", part);
    text.textContent = words;
  };
  let settled = 0;
  const step = () => {
    const now = performance.now();
    const app = !document.getElementById("boot-shell");
    const failed = document.getElementById("boot-error");
    const ready = state.ready();
    // [cheesecake] an empty app has no rows, so it gets a moment and then opens
    if (app && ready) settled ||= now;
    const rows = settled && document.querySelector("[data-sidebar-row]");
    if (failed || rows || (settled && now - settled > 2500) || now - began > 45000) return finish();
    if (now - began > 15000) say(0.7, "Still starting. This can take a while after an update.");
    else if (!ready) say(0.3, "Starting the server");
    else say(0.75, "Loading your threads");
    if (now - began > 500) panel.dataset.shown = "";
    setTimeout(step, 80);
  };
  const finish = () => {
    bar.style.setProperty("--part", 1);
    // [cheesecake] time to paint the rows, so the fade shows them and not the empty list
    setTimeout(() => requestAnimationFrame(() => (host.dataset.done = "")), 80);
    setTimeout(() => host.remove(), 420);
    setTimeout(() => state.look(), 500);
  };
  const attach = () => {
    host.style.background = `rgb(${state.back})`;
    if (state.back[1] > 140) host.style.color = "#262626";
    document.documentElement.append(host);
    // [cheesecake] a frame callback runs before its frame is on screen
    const painted = () =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(state.painted, 50)));
    logo.decode().then(painted, painted);
    step();
  };
  if (document.body) attach();
  else {
    // [cheesecake] as soon as <body> exists: the page's own scripts take a while
    const watch = new MutationObserver(() => {
      if (!document.body) return;
      watch.disconnect();
      attach();
    });
    watch.observe(document, { childList: true, subtree: true });
  }
})();
