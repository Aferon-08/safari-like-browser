const {
  app,
  BrowserWindow,
  Menu,
  session,
  clipboard,
  dialog,
  ipcMain,
  shell,
  webContents,
} = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  { randomUUID } = require("node:crypto");
const root = app.getPath("userData");
const file = path.join(root, "browser.json");
let data = { profiles: [{ id: "home", name: "Личный" }], home: {} },
  timer;
const windows = new Map(),
  configured = new Set(),
  transfers = new Map();
const http = (url) => typeof url === "string" && /^https?:\/\//i.test(url);
function allowedPage(url) {
  if (!http(url)) return false;
  const parsed = URL.parse(url);
  return !!parsed && !parsed.username && !parsed.password;
}
function persist() {
  clearTimeout(timer);
  try {
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(file + ".tmp", JSON.stringify(data));
    fs.renameSync(file + ".tmp", file);
  } catch (err) {
    console.error("Не удалось сохранить данные", err.message);
  }
}
function save() {
  clearTimeout(timer);
  timer = setTimeout(persist, 350);
}
function send(w, ...args) {
  if (w && !w.isDestroyed() && !w.webContents.isDestroyed())
    w.webContents.send("event", ...args);
}
function owner(wc) {
  return wc && BrowserWindow.fromWebContents(wc.hostWebContents || wc);
}
function update(ctx, key, value) {
  if (key === "prefs" && !value.restore) delete ctx.state.session;
  ctx.state[key] = value;
  if (!ctx.private) save();
  for (const [w, c] of windows)
    if (c !== ctx && c.state === ctx.state && key !== "session")
      send(w, "sync", key, value);
}
function keyboard(w, wc) {
  wc.on("before-input-event", (e, k) => {
    if (k.type !== "keyDown" || k.isComposing) return;
    const key = k.code.replace(/^(Key|Digit)/, "");
    let action;
    if (k.control && k.alt && (key === "ArrowLeft" || key === "ArrowRight"))
      action = key === "ArrowLeft" ? "spacePrev" : "spaceNext";
    else if (k.control && !k.alt)
      action =
        (k.shift
          ? {
              E: "groups",
              T: "undo",
              N: "private",
              Tab: "prev",
              R: "hard",
              D: "later",
              B: "bar",
              Delete: "clear",
              Backslash: "overview",
              I: "dev",
            }
          : {
              T: "new",
              W: "close",
              N: "window",
              L: "address",
              Tab: "next",
              R: "reload",
              F: "find",
              H: "history",
              D: "bookmark",
              B: "bookmarks",
              J: "downloads",
              Y: "history",
              P: "print",
              Comma: "settings",
              Equal: "plus",
              Minus: "minus",
              NumpadAdd: "plus",
              NumpadSubtract: "minus",
              0: "reset",
              G: "findNext",
              PageDown: "next",
              PageUp: "prev",
            })[key] || (/^[1-9]$/.test(key) ? key : null);
    else if (k.alt)
      action = {
        ArrowLeft: "back",
        ArrowRight: "forward",
        D: "address",
        Home: "home",
      }[key];
    else
      action = {
        F5: k.shift ? "hard" : "reload",
        F11: "full",
        F12: "dev",
        F9: "reader",
        F6: "address",
        F3: "findNext",
        Escape: "escape",
      }[key];
    if (!action) return;
    if (action === "escape" && wc !== w.webContents) {
      send(w, action);
      return;
    }
    e.preventDefault();
    if (!k.isAutoRepeat || ["plus", "minus", "next", "prev"].includes(action))
      send(w, action);
  });
}
const blocked =
  /(^|\.)(doubleclick\.net|google-analytics\.com|googletagmanager\.com|googlesyndication\.com|scorecardresearch\.com|hotjar\.com|clarity\.ms|mc\.yandex\.(ru|com)|connect\.facebook\.net|ads-twitter\.com|adservice\.google\.com|criteo\.com|quantserve\.com|adnxs\.com|mixpanel\.com|segment\.io|adsrvr\.org|taboola\.com|outbrain\.com|bat\.bing\.com|analytics\.tiktok\.com)$/i;
function configure(ses, state) {
  if (configured.has(ses)) return;
  configured.add(ses);
  ses.setUserAgent(
    app.userAgentFallback.replace(/\s+(Lume|lume-browser|Electron)\/\S+/gi, ""),
  );
  const denied = (perm) =>
    state.prefs?.[
      {
        media: "noMedia",
        geolocation: "noLocation",
        notifications: "noNotifications",
        "clipboard-read": "noClipboard",
      }[perm]
    ] === true;
  ses.setPermissionCheckHandler(
    (wc, perm, origin) =>
      perm === "fullscreen" ||
      !!(
        !denied(perm) &&
        http(origin) &&
        state.grants?.[new URL(origin).origin]?.includes(perm)
      ),
  );
  ses.setPermissionRequestHandler(async (wc, perm, done, details) => {
    const w = owner(wc);
    if (!w || !http(wc.getURL()) || !details.isMainFrame) return done(false);
    if (perm === "fullscreen") return done(true);
    const desc = {
      media: "камере и/или микрофону",
      geolocation: "местоположению",
      notifications: "уведомлениям",
      "clipboard-read": "чтению буфера обмена",
      pointerLock: "захвату указателя",
    }[perm];
    if (!desc || denied(perm)) return done(false);
    const origin = new URL(wc.getURL()).origin;
    if (state.grants?.[origin]?.includes(perm)) return done(true);
    const { response } = await dialog.showMessageBox(w, {
      type: "question",
      message: origin,
      detail: "Разрешить сайту доступ к " + desc + "?",
      buttons: ["Запретить", "Разрешить один раз", "Всегда разрешать"],
      defaultId: 0,
      cancelId: 0,
    });
    if (
      wc.isDestroyed() ||
      w.isDestroyed() ||
      !http(wc.getURL()) ||
      new URL(wc.getURL()).origin !== origin
    )
      return done(false);
    if (denied(perm)) return done(false);
    if (response === 2) {
      state.grants ??= {};
      (state.grants[origin] ??= []).push(perm);
      if (!windows.get(w)?.private) save();
    }
    done(response > 0);
  });
  ses.on("will-download", (e, item, wc) => {
    const w = owner(wc);
    if (!w || !windows.has(w)) {
      e.preventDefault();
      return;
    }
    const id = randomUUID(),
      meta = {
        id,
        name: item.getFilename(),
        size: item.getTotalBytes(),
        received: 0,
      };
    transfers.set(id, { w, item, meta });
    function notify(status) {
      Object.assign(meta, {
        status,
        size: item.getTotalBytes(),
        received: item.getReceivedBytes(),
        paused: item.isPaused(),
      });
      send(w, "download", meta);
    }
    item.on("updated", (_, status) => notify(status));
    item.once("done", (_, status) => {
      const rec = transfers.get(id);
      if (rec) {
        rec.path = item.getSavePath();
        rec.item = null;
        notify(status);
      }
    });
    notify("starting");
  });
  ses.webRequest.onBeforeRequest((d, next) => {
    const main = d.resourceType === "mainFrame";
    if (main && !allowedPage(d.url) && d.url !== "about:blank")
      return next({ cancel: true });
    if (!main && http(d.url) && state.prefs?.block !== false) {
      const host = new URL(d.url).hostname;
      if (blocked.test(host)) {
        const w = owner(d.webContents);
        if (w) send(w, "blocked", host);
        return next({ cancel: true });
      }
    }
    next({});
  });
  ses.webRequest.onBeforeSendHeaders((d, next) => {
    if (state.prefs?.gpc === true && http(d.url))
      d.requestHeaders["Sec-GPC"] = "1";
    next({ requestHeaders: d.requestHeaders });
  });
}
function setupGuest(w, guest) {
  keyboard(w, guest);
  guest.setWindowOpenHandler(({ url, disposition }) => {
    if (
      allowedPage(url) &&
      windows.get(w)?.state.prefs?.popupPolicy !== "block"
    )
      send(w, "open", url, disposition === "background-tab");
    return { action: "deny" };
  });
  guest.on("will-navigate", (e, url) => {
    if (!allowedPage(url)) e.preventDefault();
  });
  guest.on("will-redirect", (e, url) => {
    if (!allowedPage(url)) e.preventDefault();
  });
  guest.on("enter-html-full-screen", () => send(w, "video", true));
  guest.on("leave-html-full-screen", () => send(w, "video", false));
  guest.on("context-menu", (_, p) => {
    const items = [];
    if (allowedPage(p.linkURL))
      items.push(
        {
          label: "Открыть в новой вкладке",
          click: () => send(w, "open", p.linkURL),
        },
        {
          label: "Скопировать ссылку",
          click: () => clipboard.writeText(p.linkURL),
        },
        {
          label: "Сохранить ссылку как…",
          click: () => guest.downloadURL(p.linkURL),
        },
      );
    if (p.mediaType === "image")
      items.push(
        {
          label: "Скопировать изображение",
          click: () => guest.copyImageAt(p.x, p.y),
        },
        ...(allowedPage(p.srcURL)
          ? [
              {
                label: "Сохранить изображение…",
                click: () => guest.downloadURL(p.srcURL),
              },
              {
                label: "Открыть изображение",
                click: () => send(w, "open", p.srcURL),
              },
            ]
          : []),
      );
    if (p.isEditable)
      items.push(
        { label: "Отменить", click: () => guest.undo() },
        { label: "Вырезать", click: () => guest.cut() },
        { label: "Вставить", click: () => guest.paste() },
        { label: "Выбрать всё", click: () => guest.selectAll() },
      );
    if (p.selectionText)
      items.push(
        { label: "Копировать", click: () => guest.copy() },
        {
          label: "Найти выделенное",
          click: () => send(w, "search", p.selectionText.slice(0, 2000)),
        },
      );
    if (!items.length)
      items.push(
        {
          label: "Назад",
          enabled: guest.navigationHistory.canGoBack(),
          click: () => guest.navigationHistory.goBack(),
        },
        {
          label: "Вперёд",
          enabled: guest.navigationHistory.canGoForward(),
          click: () => guest.navigationHistory.goForward(),
        },
        { label: "Обновить", click: () => guest.reload() },
        { label: "Добавить закладку", click: () => send(w, "bookmark") },
        { label: "Печать…", click: () => guest.print() },
      );
    items.push(
      { type: "separator" },
      {
        label: "Исследовать элемент",
        click: () => guest.inspectElement(p.x, p.y),
      },
    );
    Menu.buildFromTemplate(items).popup({ window: w });
  });
}
function create(id = data.last || "home", priv = false, initial = "") {
  const partition = priv ? "private-" + randomUUID() : "persist:lume-" + id;
  const state = priv
    ? { prefs: { ...data[id].prefs }, bookmarks: [], later: [], history: [] }
    : data[id];
  const ses = session.fromPartition(partition);
  configure(ses, state);
  const primary =
    !priv && ![...windows.values()].some((v) => !v.private && v.id === id);
  const w = new BrowserWindow({
    width: 1340,
    height: 870,
    minWidth: 760,
    minHeight: 490,
    frame: false,
    show: false,
    backgroundColor: "#192b39",
    icon: path.join(__dirname, "assets/logo.png"),
    title: "Lume",
    webPreferences: {
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true,
      preload: path.join(__dirname, "preload.cjs"),
      spellcheck: false,
    },
  });
  const ctx = { id, private: priv, state, partition, primary, initial, ses };
  windows.set(w, ctx);
  if (!priv) {
    data.last = id;
    save();
  }
  const wc = w.webContents;
  wc.on("will-navigate", (e) => e.preventDefault());
  w.on("app-command", (_, cmd) => {
    if (cmd === "browser-backward") send(w, "back");
    if (cmd === "browser-forward") send(w, "forward");
  });

  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  wc.on("will-attach-webview", (e, p, params) => {
    if (params.partition !== partition || !allowedPage(params.src)) {
      e.preventDefault();
      return;
    }
    p.preload = path.join(__dirname, "edge-watch.cjs");
    Object.assign(p, {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      webviewTag: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    });
  });
  wc.on("did-attach-webview", (_, g) => setupGuest(w, g));
  wc.on("context-menu", (_, p) => {
    if (!p.isEditable) return;
    Menu.buildFromTemplate([
      { label: "Вырезать", role: "cut" },
      { label: "Копировать", role: "copy" },
      { label: "Вставить", role: "paste" },
      { label: "Выбрать всё", role: "selectAll" },
    ]).popup({ window: w });
  });
  keyboard(w, wc);
  w.on("closed", () => {
    windows.delete(w);
    for (const [key, rec] of transfers)
      if (rec.w === w) {
        rec.item?.cancel();
        transfers.delete(key);
      }
    if (priv) {
      configured.delete(ses);
      ses.clearStorageData().catch(() => {});
    }
    if (ctx.primary) {
      const other = [...windows.values()].find(
        (v) => !v.private && v.id === id,
      );
      if (other) other.primary = true;
    }
  });
  w.once("ready-to-show", () => w.show());
  wc.once("did-finish-load", () => {
    if (!w.isVisible()) w.show();
  });
  w.loadFile(path.join(__dirname, "index.html"));
}
const lib = (name) =>
  fs.readFileSync(path.join(__dirname, "vendor", name), "utf8");
function scheduleRepaint(w) {
  // Windows software compositing can leave a stale region on screen
  // after updating a canvas or a small thumbnail in the sidebar.
  // Request one repaint after a burst. This never captures the window.
  if (
    process.platform === "win32" &&
    app.getGPUFeatureStatus().gpu_compositing !== "enabled"
  ) {
    clearTimeout(w.edgeTimer);
    w.edgeTimer = setTimeout(() => {
      if (!w.isDestroyed() && w.isVisible() && !w.isMinimized())
        w.webContents.invalidate();
    }, 110);
  }
}
ipcMain.handle("lume", async (e, action, ...args) => {
  const w = BrowserWindow.fromWebContents(e.sender),
    ctx = windows.get(w);
  if (
    !ctx ||
    e.sender !== w.webContents ||
    e.senderFrame !== e.sender.mainFrame
  )
    throw Error("Untrusted sender");
  const [a, b] = args;
  const guest = () => {
    const g = webContents.fromId(a);
    if (!g || g.hostWebContents !== e.sender) throw Error("Invalid page");
    return g;
  };
  switch (action) {
    case "icon": {
      const g = guest();
      if (
        !allowedPage(b) ||
        !http(g.getURL()) ||
        new URL(b).origin !== new URL(g.getURL()).origin
      )
        return;
      const response = await ctx.ses.fetch(b, {
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(4000),
      });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.startsWith("image/")
      )
        return;
      const chunks = [];
      let total = 0;
      for await (const chunk of response.body) {
        total += chunk.length;
        if (total > 220000) return;
        chunks.push(chunk);
      }
      const mime = response.headers.get("content-type").split(";")[0];
      if (!/^image\/(png|gif|webp|x-icon|vnd.microsoft.icon|jpeg)$/.test(mime))
        return;
      return (
        "data:" + mime + ";base64," + Buffer.concat(chunks).toString("base64")
      );
    }
    case "init":
      return {
        id: ctx.id,
        profiles: data.profiles,
        partition: ctx.partition,
        private: ctx.private,
        initial: ctx.initial,
        state: {
          ...ctx.state,
          spaces: ctx.primary ? ctx.state.spaces : null,
          session: ctx.primary ? ctx.state.session : null,
        },
        version: app.getVersion(),
        chromium: process.versions.chrome,
      };
    case "save":
      if (
        ["history", "later", "bookmarks", "prefs", "stats"].includes(a) ||
        (a === "spaces" && ctx.primary) ||
        (a === "session" && ctx.primary && ctx.state.prefs?.restore !== false)
      )
        update(ctx, a, b);
      break;
    case "min":
      w.minimize();
      break;
    case "max":
      w.isMaximized() ? w.unmaximize() : w.maximize();
      break;
    case "quit":
      w.close();
      break;
    case "full":
      w.setFullScreen(!w.isFullScreen());
      break;
    case "window":
      create(ctx.id, ctx.private, a);
      break;
    case "private":
      create(ctx.id, true);
      break;
    case "profile":
      if (!ctx.private && data.profiles.some((p) => p.id === a)) create(a);
      break;
    case "createProfile":
      if (!ctx.private && typeof a === "string" && a.trim()) {
        const id = randomUUID();
        data[id] = {};
        data.profiles.push({ name: a.trim().slice(0, 40), id });
        for (const win of windows.keys()) send(win, "profiles", data.profiles);
        create(id);
      }
      break;
    case "copy":
      clipboard.writeText(String(a));
      break;
    case "clear":
      ctx.state.grants = {};
      if (!ctx.private) save();
      await ctx.ses.clearStorageData();
      await ctx.ses.clearCache();
      break;
    case "clearCache":
      await ctx.ses.clearCache();
      break;
    case "revoke":
      ctx.state.grants = {};
      save();
      break;
    case "download": {
      const d = transfers.get(a);
      if (d?.w !== w) return;
      if (b === "show" && d.path && d.meta.status === "completed")
        shell.showItemInFolder(d.path);
      else if (b === "pause") d.item?.pause();
      else if (b === "resume") d.item?.resume();
      else if (b === "cancel") d.item?.cancel();
      break;
    }
    case "import": {
      const { canceled, filePaths } = await dialog.showOpenDialog(w, {
        title: "Импорт закладок",
        properties: ["openFile"],
        filters: [{ name: "HTML", extensions: ["htm", "html"] }],
      });
      if (canceled) return;
      const stat = await fs.promises.stat(filePaths[0]);
      if (stat.size > 16 * 1024 * 1024) throw Error("Файл больше 16 МБ");
      return fs.promises.readFile(filePaths[0], "utf8");
    }
    case "export": {
      const result = await dialog.showSaveDialog(w, {
        title: "Сохранить закладки",
        defaultPath: "Lume-bookmarks.html",
        filters: [{ name: "HTML", extensions: ["html"] }],
      });
      if (result.canceled || !result.filePath.endsWith(".html")) return false;
      await fs.promises.writeFile(result.filePath, a, "utf8");
      return true;
    }
    case "wallpaper": {
      const { canceled, filePaths } = await dialog.showOpenDialog(w, {
        properties: ["openFile"],
        filters: [{ name: "Фон", extensions: ["jpg", "jpeg", "png", "webp"] }],
      });
      if (canceled) return null;
      const pic = require("electron").nativeImage.createFromPath(filePaths[0]);
      if (pic.isEmpty()) return null;
      return (
        "data:image/jpeg;base64," +
        (pic.getSize().width > 2560 ? pic.resize({ width: 2560 }) : pic)
          .toJPEG(88)
          .toString("base64")
      );
    }
    case "reader":
      return guest().executeJavaScriptInIsolatedWorld(442, [
        {
          code:
            "(()=>{" +
            lib("Readability.js") +
            "\n;const r=new Readability(document.cloneNode(true),{maxElemsToParse:50000}).parse();return r?{title:r.title,text:r.textContent.slice(0,800000),by:r.byline}:null})()",
        },
      ]);
    case "dark":
      return guest().executeJavaScriptInIsolatedWorld(443, [
        {
          code: b
            ? "if(!globalThis.DarkReader){" +
              lib("darkreader.js") +
              "\n}globalThis.DarkReader.enable({mode:1},{detectDarkTheme:true});true"
            : "globalThis.DarkReader?.disable();true",
        },
      ]);
    case "edges": {
      const g = guest();
      if (!w.isVisible() || w.isMinimized() || !allowedPage(g.getURL())) return;
      const [width, height, vertical] = b;
      if (
        !Number.isInteger(width) ||
        !Number.isInteger(height) ||
        width < 1 ||
        height < 1
      )
        return;
      scheduleRepaint(w);
      // Take two narrow strips directly from the isolated guest surface. No
      // desktop capture, page JavaScript access or full-page polling.
      async function sample(w, h, outW, outH) {
        const image = await g
          .capturePage(
            { x: 0, y: 0, width: w, height: h },
            { stayHidden: true },
          )
          .catch(() => null);
        if (!image || image.isEmpty()) return;
        return image
          .resize({ width: outW, height: outH, quality: "good" })
          .toBitmap();
      }
      return Promise.all([
        sample(width, Math.min(54, height), 80, 5),
        vertical ? sample(Math.min(112, width), height, 9, 80) : null,
      ]);
    }
    case "preview": {
      const pic = await guest()
        .capturePage(undefined, { stayHidden: true })
        .catch(() => null);
      if (pic && !pic.isEmpty()) {
        scheduleRepaint(w);
        return (
          "data:image/jpeg;base64," +
          pic.resize({ width: 380 }).toJPEG(74).toString("base64")
        );
      }
      break;
    }
  }
});
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) {
      w.restore();
      w.show();
      w.focus();
    }
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    app.setAppUserModelId("org.lume.browser");
    if (fs.existsSync(file))
      try {
        data = JSON.parse(fs.readFileSync(file, "utf8"));
      } catch {
        fs.copyFileSync(file, file + ".bak");
      }
    for (const profile of data.profiles) {
      const state = data[profile.id];
      if (state.prefs?.restore === false) delete state.session;
    }
    create();
    app.on("will-quit", persist);
  });
  app.on("window-all-closed", () => app.quit());
}
