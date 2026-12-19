// The trusted UI and each site have independent top-level Chromium WebContents.
// Only the main process can attach one to this window or change its bounds.
const { WebContentsView } = require("electron");
const path = require("node:path");

module.exports = function createPages(
  win,
  ui,
  ctx,
  { send, setupGuest, allowedPage },
) {
  const root = win.contentView;
  const pages = new Map();
  let shown = null;
  const prefs = {
    partition: ctx.partition,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    nodeIntegrationInWorker: false,
    webviewTag: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    preload: path.join(__dirname, "edge-watch.cjs"),
  };
  function get(id) {
    const wc = pages.get(id)?.webContents;
    // A popup can close itself before its last paint or icon request arrives.
    if (wc && !wc.isDestroyed()) return wc;
  }
  function attach(options = {}) {
    const view = new WebContentsView({
      ...options,
      webPreferences: { ...options.webPreferences, ...prefs },
    });
    const wc = view.webContents,
      id = wc.id;
    pages.set(id, view);
    view.setVisible(false);
    root.addChildView(view, 0);
    wc.setAudioMuted(!!ctx.state.prefs?.muteNew);
    setupGuest(win, wc);
    const emit = (name, props = {}) => {
      if (pages.get(id) !== view || wc.isDestroyed()) return;
      const h = wc.navigationHistory;
      send(win, "site", id, {
        name,
        props,
        url: wc.getURL(),
        title: wc.getTitle(),
        back: h.canGoBack(),
        forward: h.canGoForward(),
        zoom: wc.getZoomFactor(),
      });
    };
    wc.setWindowOpenHandler(({ url, disposition }) => {
      if (
        ctx.state.prefs?.popupPolicy === "block" ||
        (!allowedPage(url) && url !== "about:blank" && url !== "")
      )
        return { action: "deny" };
      return {
        action: "allow",
        outlivesOpener: true,
        overrideBrowserWindowOptions: { webPreferences: prefs },
        createWindow(options) {
          // Adopt Chromium's actual child. Replaying a URL here loses POST,
          // referrer, named-window reuse, window.opener and postMessage.
          const child = attach(options);
          send(win, "adopt", {
            id: child.id,
            opener: id,
            url: url || "about:blank",
            background:
              disposition === "background-tab" ||
              !!ctx.state.prefs?.newBackground,
          });
          return child;
        },
      };
    });
    for (const key of [
      "did-start-loading",
      "did-stop-loading",
      "dom-ready",
      "media-started-playing",
      "media-paused",
      "render-process-gone",
    ])
      wc.on(key, () => emit(key));
    wc.on("did-start-navigation", (e) =>
      emit("did-start-navigation", {
        url: e.url,
        isMainFrame: e.isMainFrame,
        isInPlace: e.isSameDocument,
      }),
    );
    wc.on("did-navigate", (_, url) => emit("did-navigate", { url }));
    wc.on("did-navigate-in-page", (_, url, isMainFrame) =>
      emit("did-navigate-in-page", { url, isMainFrame }),
    );
    wc.on(
      "did-fail-load",
      (_, errorCode, errorDescription, validatedURL, isMainFrame) =>
        emit("did-fail-load", {
          errorCode,
          errorDescription,
          validatedURL,
          isMainFrame,
        }),
    );
    wc.on("page-title-updated", (_, title) =>
      emit("page-title-updated", { title }),
    );
    wc.on("page-favicon-updated", (_, favicons) =>
      emit("page-favicon-updated", { favicons: favicons.slice(0, 1) }),
    );
    wc.on("found-in-page", (_, result) => emit("found-in-page", { result }));
    wc.on("update-target-url", (_, url) => emit("update-target-url", { url }));
    wc.on("ipc-message", (e, channel) => {
      if (
        channel === "edges-dirty" &&
        view === shown &&
        e.senderFrame === wc.mainFrame
      )
        send(win, "dirty", id);
    });
    wc.on("destroyed", () => {
      if (pages.delete(id)) {
        if (!win.isDestroyed()) root.removeChildView(view);
        if (shown === view) shown = null;
        send(win, "siteClosed", id);
      }
    });
    return wc;
  }
  function remove(id) {
    const view = pages.get(id);
    if (!view) return;
    pages.delete(id);
    if (shown === view) shown = null;
    if (!win.isDestroyed()) root.removeChildView(view);
    if (!view.webContents.isDestroyed()) view.webContents.close();
  }
  function layout(id, rect, overlay) {
    const next = pages.get(id) || null;
    if (shown !== next) {
      shown?.setVisible(false);
      shown = next;
    }
    if (!next) return;
    next.setBounds(rect);
    next.setVisible(true);
    const front = overlay ? ui : next;
    if (root.children.at(-1) !== front) root.addChildView(front);
  }
  function command(id, cmd, arg, opts) {
    const wc = get(id);
    if (!wc) return;
    switch (cmd) {
      case "remove":
        return remove(id);
      case "loadURL":
        if (allowedPage(arg)) wc.loadURL(arg).catch(() => {});
        break;
      case "focus":
        if (shown?.webContents === wc && root.children.at(-1) === shown)
          wc.focus();
        break;
      case "goBack":
      case "goForward":
        wc.navigationHistory[cmd]();
        break;
      case "reload":
      case "reloadIgnoringCache":
      case "stop":
      case "print":
      case "openDevTools":
        wc[cmd]();
        break;
      case "setZoomFactor":
        if (Number.isFinite(arg) && arg >= 0.25 && arg <= 5)
          wc.setZoomFactor(arg);
        break;
      case "setAudioMuted":
        wc.setAudioMuted(!!arg);
        break;
      case "findInPage":
        wc.findInPage(arg, opts);
        break;
      case "stopFindInPage":
        wc.stopFindInPage("clearSelection");
        break;
      case "send":
        if (["watch-edges", "edges-quiet"].includes(arg)) wc.send(arg, !!opts);
        break;
    }
  }
  return {
    create: () => attach().id,
    get,
    layout,
    command,
    dispose() {
      for (const id of pages.keys()) remove(id);
    },
  };
};
