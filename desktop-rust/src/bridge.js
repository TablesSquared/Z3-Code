// [cheesecake] window.desktopBridge for the T3 web UI, backed by Rust
(() => {
  if (window.top !== window || window.desktopBridge) return;
  const state = __STATE__;
  // [cheesecake] the text above is from the launch; T3 Code may have taken or given back the server
  const kept = sessionStorage.getItem("z3-servers");
  if (kept) state.bootstraps = JSON.parse(kept);
  const waiting = new Map();
  const events = new Map();
  let nextId = 1;

  const call = (method, ...args) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve, reject });
      window.ipc.postMessage(JSON.stringify({ id, method, args }));
    });
  const on = (name) => (listener) => {
    if (!events.has(name)) events.set(name, new Set());
    events.get(name).add(listener);
    return () => events.get(name).delete(listener);
  };
  const emit = (name, value) => {
    for (const listener of [...(events.get(name) ?? [])]) listener(value);
  };
  const missing = (feature) => async () => {
    throw new Error(`${feature} is not in the Rust version yet.`);
  };
  const done = async () => undefined;
  const none = async () => null;

  const toBase64 = (bytes) => {
    let text = "";
    for (let i = 0; i < bytes.length; i += 32768)
      text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(text);
  };

  // [cheesecake] minimised or covered: the page counts as hidden and draws no frames. The web view
  // itself stays, so the taskbar preview keeps its picture and nothing flashes on the way back
  let away = false;
  const held = new Map();
  const moved = new Map();
  const frame = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = (draw) => {
    if (!away) return frame(draw);
    const id = -nextId++;
    held.set(id, draw);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    if (id >= 0) return cancel(id);
    held.delete(id);
    if (moved.has(id)) cancel(moved.get(id));
    moved.delete(id);
  };
  const looks = (name, value) => {
    const real = Object.getOwnPropertyDescriptor(Document.prototype, name).get;
    Object.defineProperty(document, name, {
      configurable: true,
      get: () => (away ? value : real.call(document)),
    });
  };
  looks("hidden", true);
  looks("visibilityState", "hidden");
  const still = new CSSStyleSheet();
  still.replaceSync("*, ::before, ::after { animation-play-state: paused !important; }");
  const setAway = (now) => {
    if (now === away) return;
    away = now;
    document.adoptedStyleSheets = [
      ...document.adoptedStyleSheets.filter((sheet) => sheet !== still),
      ...(away ? [still] : []),
    ];
    if (!away) {
      for (const [id, draw] of held) {
        const run = (time) => {
          moved.delete(id);
          draw(time);
        };
        moved.set(id, frame(run));
      }
      held.clear();
    }
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  };

  const serverReady = () => state.bootstraps.some((entry) => entry.bootstrapToken);
  Object.defineProperty(window, "__zenith", {
    value: Object.freeze({
      reply(id, ok, value) {
        const entry = waiting.get(id);
        waiting.delete(id);
        if (ok) entry?.resolve(value);
        else entry?.reject(new Error(value));
      },
      set(patch) {
        const was = serverReady();
        Object.assign(state, patch);
        if (patch.bootstraps) {
          const open = patch.bootstraps.map(({ bootstrapToken, ...entry }) => entry);
          sessionStorage.setItem("z3-servers", JSON.stringify(open));
        }
        // [cheesecake] the page looks for its server every 3 s; this saves the wait
        if (!was && serverReady()) window.dispatchEvent(new Event("z3-server-ready"));
      },
      emit,
      away: setAway,
    }),
  });

  const zoomFactor = () => window.devicePixelRatio / state.scale;

  // [cheesecake] the page's color, so the next start opens in it
  const reportLook = (tries = 5) => {
    const canvas = new OffscreenCanvas(1, 1).getContext("2d");
    canvas.fillStyle = getComputedStyle(document.documentElement).backgroundColor;
    canvas.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = canvas.getImageData(0, 0, 1, 1).data;
    if (alpha === 255) call("look", [red, green, blue]);
    // [cheesecake] the page is see-through while its theme loads
    else if (tries > 1) setTimeout(reportLook, 2000, tries - 1);
  };
  window.__splash = {
    back: state.back,
    zoom: zoomFactor,
    ready: () => !state.local || serverReady(),
    painted: () => call("painted"),
    look: reportLook,
  };

  // [cheesecake] server and updates
  const updateState = () => ({
    enabled: false,
    status: "disabled",
    channel: "latest",
    currentVersion: state.version,
    hostArch: "x64",
    appArch: "x64",
    runningUnderArm64Translation: false,
    availableVersion: null,
    downloadedVersion: null,
    releaseNotes: [],
    omittedReleaseCount: 0,
    downloadPercent: null,
    checkedAt: null,
    message: "The Rust version is updated by building it again.",
    errorContext: null,
    canRetry: false,
  });
  const wslState = async () => ({
    enabled: false,
    distro: null,
    available: false,
    wslOnly: false,
    distros: [],
    preflightError: null,
  });
  const cliState = async () => ({
    supported: false,
    installedPath: null,
    onPath: false,
    launcherPath: null,
  });

  window.desktopBridge = {
    connectConfig: null,
    isCustomFrontend: () => false,
    getAppBranding: () => state.branding,
    getRelayTelemetryEnabled: () => false,
    getClientPlatform: () => "win32",
    // [cheesecake] sync by contract: hand the file to Rust, then wait on a local request
    getPathForFile: (file) => {
      const id = nextId++;
      try {
        window.chrome.webview.postMessageWithAdditionalObjects(`file:${id}`, [file]);
        const request = new XMLHttpRequest();
        request.open("GET", `/__zenith/path/${id}`, false);
        request.send();
        return request.status === 200 ? request.responseText : "";
      } catch {
        return "";
      }
    },
    getSystemLocale: () => state.languages[0] ?? null,
    getPreferredSystemLanguages: () => state.languages,
    getPrimaryPasteEnabled: () => false,
    getLocalEnvironmentBootstraps: () => state.bootstraps,
    getLocalEnvironmentEnabled: () => state.local,
    setLocalEnvironmentEnabled: (enabled) => call("setLocal", enabled),
    getImportInfo: () => call("importInfo"),
    importAndRestart: async () => {
      await call("importT3");
      await call("relaunch");
    },
    getSharing: () => call("sharing"),
    setSharing: (on) => call("setSharing", on),
    getHostEnvironmentId: () => call("hostEnvironmentId"),
    getLocalEnvironmentBearerToken: (rejected) => call("bearerToken", rejected ?? null),
    getClientSettings: () => call("getClientSettings"),
    setClientSettings: (settings) => call("setClientSettings", settings),
    getConnectionCatalog: () => call("getConnectionCatalog"),
    setConnectionCatalog: (catalog, claim) => call("setConnectionCatalog", catalog, claim ?? null),

    // [cheesecake] window
    setNotificationBadge: ({ count, image }) => call("setBadge", count, image),
    onNotificationBadgeClear: on("badgeClear"),
    onWindowHiddenStateChange: on("hidden"),
    onSystemResume: on("systemResume"),
    onTrackpadScrollBegin: on("trackpadBegin"),
    onTrackpadScrollEnd: on("trackpadEnd"),
    revealWindow: () => call("revealWindow"),
    getTrackpad: () => call("trackpadInfo"),
    readTrackpad: (on, pointer, quiet) => {
      const dpr = window.devicePixelRatio;
      return call(
        "trackpad",
        on,
        pointer ? { x: pointer.x * dpr, y: pointer.y * dpr } : null,
        quiet === true,
      );
    },
    onTrackpadTouches: on("trackpadTouches"),
    openTrackpadSettings: () => call("trackpadSettings"),
    allowThreadPopout: (name) => call("allowPopout", name),
    revealThreadPopout: (name) => call("revealPopout", name),
    getWindowFullscreenState: () => state.fullscreen,
    onWindowFullscreenStateChange: (listener, popout) =>
      popout === undefined ? on("fullscreen")(listener) : () => {},
    getWindowZoomFactor: zoomFactor,
    setTheme: (theme) => {
      setTimeout(reportLook, 500);
      return call("setTheme", theme);
    },
    onMenuAction: on("menuAction"),
    onQuitShortcut: on("quitShortcut"),
    showContextMenu: (items, position) => {
      const zoom = zoomFactor();
      const at = position && { x: position.x * zoom, y: position.y * zoom };
      return call("contextMenu", items, at ?? null);
    },

    // [cheesecake] files, links, clipboard
    pickFolder: (options) => call("pickFolder", options ?? {}),
    pickProjectFavicon: (initialPath) => call("pickFavicon", initialPath ?? null),
    pickThemeFiles: () => call("pickThemeFiles"),
    toLocalBackendPath: async (id, path) => (id === "primary" ? path : null),
    openExternal: (url) => call("openExternal", url),
    readMedia: async (url) => {
      const media = await call("readMedia", url);
      if (!media) return null;
      const data = Uint8Array.from(atob(media.data), (c) => c.charCodeAt(0));
      return { status: media.status, mimeType: media.mimeType, data };
    },
    writeClipboardPng: (png) => call("writeClipboardPng", toBase64(png)),
    pasteAsText: () => call("paste"),
    probeRemoteEditors: () => call("probeEditors"),
    startFileDrag: ({ environmentId, path }) => call("fileDrag", environmentId, path),
    openSystemSettings: async () => false,
    checkSystemPermission: async () => false,

    getUpdateState: async () => updateState(),
    setUpdateChannel: async () => updateState(),
    checkForUpdate: async () => ({ checked: false, state: updateState() }),
    downloadUpdate: async () => ({ accepted: false, completed: false, state: updateState() }),
    installUpdate: async () => ({ accepted: false, completed: false, state: updateState() }),
    onUpdateState: on("updateState"),
    cliCommand: {
      getState: cliState,
      install: missing("The t3 command installer"),
      uninstall: missing("The t3 command installer"),
      addToPath: missing("The t3 command installer"),
    },
    webLinks: { setReady: done, onOpen: on("webLink") },
    appActivation: { setReady: done, complete: done, onRequest: on("appActivation") },

    // [cheesecake] network
    getServerExposureState: () => call("getExposure"),
    setServerExposureMode: (mode) => call("setExposure", mode),
    setTailscaleServeEnabled: missing("Tailscale"),
    getAdvertisedEndpoints: () => call("getEndpoints"),
    getWslState: wslState,
    setWslBackendEnabled: missing("WSL"),
    setWslDistro: missing("WSL"),
    setWslOnly: missing("WSL"),
    discoverSshHosts: () => call("discoverSshHosts"),
    resolveSshHost: (alias) => call("resolveSshHost", alias),
    ensureSshEnvironment: (target, options) =>
      call("ensureSshEnvironment", target, options ?? null),
    releaseSshTunnelClaim: (claim) => call("finishSshTunnelClaim", claim, false),
    disconnectSshEnvironment: (target) => call("disconnectSshEnvironment", target),
    fetchSshEnvironmentDescriptor: (url) => call("fetchSshEnvironmentDescriptor", url),
    bootstrapSshBearerSession: (url, credential) =>
      call("bootstrapSshBearerSession", url, credential),
    fetchSshSessionState: (url, token) => call("fetchSshSessionState", url, token),
    onSshPasswordPrompt: on("sshPrompt"),
    onSshPasswordPromptSettled: on("sshPromptSettled"),
    resolveSshPasswordPrompt: (id, password) => call("resolveSshPasswordPrompt", id, password),
    receiveProviderAuthCallback: (url) => call("receiveProviderAuthCallback", url),
    cancelProviderAuthCallback: (url) => call("cancelProviderAuthCallback", url),

    // [cheesecake] screen capture
    getSnapShotState: () => call("captureState"),
    requestSnapShotPermissions: done,
    setupSnapShot: done,
    previewSnapShotConfig: none,
    applySnapShotConfig: missing("Linux capture setup"),
    checkSnapShotShortcut: (shortcut) => call("captureCheck", shortcut),
    setSnapShotShortcutSuppressed: (on) => call("captureSuppress", on),
    listPendingSnapShots: () => call("captureList"),
    readSnapShot: (id) => call("captureRead", id),
    setSnapShotAnimationDestination: done,
    dismissSnapShotAnimation: done,
    acknowledgeSnapShot: (id) => call("captureDone", id),
    onSnapShotEvent: on("snapShot"),
  };

  // [cheesecake] the menu shortcuts Electron owned; the page gets first refusal
  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented) return;
    const ctrl = event.ctrlKey && !event.altKey && !event.metaKey;
    const key = event.key.toLowerCase();
    let run;
    if (key === "f11") run = () => call("toggleFullscreen");
    else if (!ctrl) return;
    else if (key === ",") run = () => emit("menuAction", "open-settings");
    else if (key === "r") run = () => location.reload();
    else if (event.shiftKey && key === "i") run = () => call("devtools");
    else if (key === "0") run = () => call("zoom", 0);
    else if (key === "=" || key === "+") run = () => call("zoom", 1);
    else if (key === "-" || key === "_") run = () => call("zoom", -1);
    else return;
    event.preventDefault();
    run();
  });
})();
