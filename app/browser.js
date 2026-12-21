"use strict";
const $ = (id) => document.getElementById(id),
  call = window.desktop.call,
  body = document.body;
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const ico = (name, size = 18) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  (icons[name] || icons.Globe) +
  "</svg>";
const button = (act, name, label, cl = "", size = 18) =>
  '<button class="' +
  cl +
  '" data-do="' +
  act +
  '" title="' +
  esc(label) +
  '" aria-label="' +
  esc(label) +
  '">' +
  ico(name, size) +
  "</button>";
const glass = (content) => '<div class="glass group">' + content + "</div>";
const http = (url) => typeof url === "string" && /^https?:\/\//i.test(url);
const host = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "") || url;
  } catch {
    return "";
  }
};
const engines = {
  Google: "https://www.google.com/search?q=",
  Яндекс: "https://yandex.ru/search/?text=",
  DuckDuckGo: "https://duckduckgo.com/?q=",
  Bing: "https://www.bing.com/search?q=",
};
const presets = [
  ["Google", "google.com"],
  ["YouTube", "youtube.com"],
  ["Яндекс", "yandex.ru"],
  ["Википедия", "wikipedia.org"],
  ["GitHub", "github.com"],
  ["Telegram", "telegram.org"],
  ["VK", "vk.com"],
  ["Reddit", "reddit.com"],
].map(([title, domain]) => ({
  title,
  url: "https://" + domain + "/",
  fav: true,
}));
const wallpapers = {
  coast: "Побережье",
  lake: "Озеро",
  wave: "Океан",
  fern: "Папоротник",
  aurora: "Аврора",
};
const address = $("address"),
  pop = $("popover"),
  stage = $("stage");
let env,
  prefs,
  bookmarks,
  later,
  historyList,
  stats,
  tabs = [],
  closed = [],
  groups = ["Личное"],
  group = "Личное",
  active,
  seq = 0,
  anchor,
  type = "",
  choices = [],
  choice = -1,
  drag,
  hoverTimer,
  sleepTimer,
  notification,
  sessionTimer,
  selected,
  editTarget;
const current = () =>
  tabs
    .filter((t) => t.group === group)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
const currentView = () => (active?.ready ? active.view : null);
const searchURL = (q) => engines[prefs.engine] + encodeURIComponent(q);
function parse(q) {
  q = q.trim();
  // Never send rejected URLs, embedded credentials or local paths to search.
  if (
    !q ||
    /^(?:[a-z]:[\\/]|\\\\|(?:file|data|javascript|vbscript|chrome|devtools|lume|about|blob|ftp|mailto):)/i.test(
      q,
    )
  )
    return "";
  const explicit = /^https?:/i.test(q);
  if (explicit && !/^https?:\/\/[^\s/?#]+(?:[/?#]|$)/i.test(q)) return "";
  if (
    explicit ||
    (/^[^/?#]*@/.test(q) && !/\s/.test(q)) ||
    (!/\s/.test(q) &&
      (/^(?:localhost(?:[:/]|$)|\[::1\])/i.test(q) ||
        /^[^/:?#]+\.[^/:?#]+/.test(q)))
  ) {
    const prefix = explicit
      ? ""
      : /^(localhost|127\.|\[::1\])/i.test(q)
        ? "http://"
        : "https://";
    const url = URL.parse(prefix + q);
    if (
      !url ||
      /%20/i.test(url.hostname) ||
      url.username ||
      url.password ||
      !http(url.href)
    )
      return "";
    return url.href;
  }
  return searchURL(q);
}
function mark(t, size = 20) {
  const h = host(t.url);
  if (!t.url) return ico(env.private ? "Glasses" : "Compass", size);
  const domain = [
    ...presets.map((x) => host(x.url)),
    "duckduckgo.com",
    "openai.com",
    "mail.google.com",
  ].find((d) => h === d || h.endsWith("." + d));
  if (domain || t.icon)
    return (
      '<img class="icon" width="' +
      size +
      '" height="' +
      size +
      '" alt="" src="' +
      esc(domain ? "assets/" + domain + ".png" : t.icon) +
      '">'
    );
  return (
    '<b class="monogram" style="--size:' +
    size +
    "px;--hue:" +
    ((h.charCodeAt(0) * 19 + h.length * 42) % 360) +
    '">' +
    esc((h[0] || "?").toUpperCase()) +
    "</b>"
  );
}
function toast(msg) {
  $("toast").textContent = msg;
  $("toast").hidden = false;
  clearTimeout(notification);
  notification = setTimeout(() => ($("toast").hidden = true), 2150);
}
function save(key) {
  if (key === "bookmarks" || key === "later") side.invalidate();
  const value = { bookmarks, later, history: historyList, stats, prefs }[key];
  call("save", key, value);
}
function snapshot() {
  if (!prefs?.restore || env.private) return;
  const items = tabs
    .filter((t) => !t.url || http(t.url))
    .map(({ title, url, id, pinned, pinURL, group, muted }) => ({
      title,
      url,
      id,
      pinned,
      pinURL,
      group,
      muted,
    }));
  return call("save", "session", {
    items,
    active: active?.id,
    groups,
    spaces: spaces.serialize(),
  });
}
function remember() {
  clearTimeout(sessionTimer);
  if (prefs.restore && !env.private) sessionTimer = setTimeout(snapshot, 170);
}
const sizes = { compact: 84, small: 182, medium: 280, large: 390 };
const sizeNames = {
  compact: "Компактная",
  small: "Маленькая",
  medium: "Средняя",
  large: "Большая",
};
const nearestSize = (width) =>
  Object.keys(sizes).reduce(
    (best, id) =>
      Math.abs(width - sizes[id]) < Math.abs(width - sizes[best]) ? id : best,
    "medium",
  );
function setSize(id) {
  if (!Object.hasOwn(sizes, id)) return;
  if (id !== "compact") prefs.expanded = id;
  prefs.size = id;
  prefs.width = sizes[id];
  apply();
}
function getPrefs(p) {
  const size = Object.hasOwn(sizes, p?.size) ? p.size : "medium";
  const expanded =
    size !== "compact"
      ? size
      : ["small", "medium", "large"].includes(p?.expanded)
        ? p.expanded
        : "medium";
  return {
    theme: "system",
    layout: "vertical",
    previews: true,
    linkPreview: true,
    checkUpdates: true,
    autoUpdate: false,
    savePreviews: true,
    startPage: true,
    hoverCards: true,
    pageZoom: 100,
    readerSize: 21,
    readerWidth: 725,
    readerSans: false,
    saveHistory: true,
    suggestHistory: true,
    suggestBookmarks: true,
    suggestTabs: true,
    openBookmarks: false,
    muteNew: false,
    recentCount: 4,
    showDownloads: true,
    autoDownloads: true,
    notifyDownload: true,
    sleepPinned: false,
    closeFocus: "next",
    popupPolicy: "allow",
    noMedia: false,
    noLocation: false,
    noNotifications: false,
    noClipboard: false,
    newBackground: false,
    wall: "coast",
    engine: "Google",
    block: true,
    gpc: false,
    restore: true,
    dark: false,
    exceptions: [],
    glass: true,
    glow: true,
    tint: true,
    report: true,
    favorites: true,
    recent: true,
    bar: false,
    fullURL: false,
    sleep: 0,
    ...p,
    size,
    expanded,
    width: sizes[size],
  };
}
function theme() {
  const dark =
    prefs.theme === "dark" || (prefs.theme === "system" && env.systemDark);
  body.classList.toggle("dark", dark || env.private);
  body.classList.toggle("private", env.private);
  body.classList.toggle("plain", !prefs.glass);
  body.classList.toggle("glow", !!prefs.glow);
  body.classList.toggle("start", !active?.url);
  body.classList.toggle("wide", prefs.width >= 144);
  body.dataset.layout = prefs.layout;
  body.dataset.size = prefs.size;
  body.classList.toggle("hideDownloads", !prefs.showDownloads);
  body.style.setProperty("--reader-size", prefs.readerSize + "px");
  body.style.setProperty("--reader-width", prefs.readerWidth + "px");
  body.style.setProperty(
    "--reader-font",
    prefs.readerSans ? "Arial,sans-serif" : "Georgia,serif",
  );
  body.style.setProperty("--rail", prefs.width + "px");
  const wall = env.private ? "aurora" : prefs.wall;
  $("backdrop").style.backgroundImage =
    wall === "aurora"
      ? "radial-gradient(ellipse at 85% 10%,#fdab92,transparent 58%),radial-gradient(ellipse at 10% 90%,#5b42bc,transparent 58%),linear-gradient(135deg,#9ecfea,#214b8d)"
      : 'url("' +
        (wall === "custom" ? prefs.photo : "assets/" + wall + ".jpg") +
        '")';
  body.style.setProperty("--wall", $("backdrop").style.backgroundImage);
  edges.refresh();
}
function apply(switchKey) {
  save("prefs");
  remember();
  render();
  if (type === "settings") {
    if (switchKey) {
      for (const button of pop.querySelectorAll(".prefRow.setting"))
        if (button.dataset.do === "toggle:" + switchKey)
          button.setAttribute("aria-checked", String(prefs[switchKey]));
    } else preferences.refresh();
  }
  if (type === "custom" || type === "page") {
    const top = pop.scrollTop;
    panel(type, anchor);
    pop.scrollTop = top;
  }
}
// Pinned destinations belong to the tab, including across history changes,
// workspace moves, drag-to-pin, undo and a browser restart.
function setPinned(t, pinned) {
  if (pinned && !t.pinned) t.pinURL = t.url;
  if (!pinned) delete t.pinURL;
  t.pinned = pinned;
}
function awayFromPin(t) {
  return (
    t.pinned && !t.returning && t.pinURL !== undefined && t.pinURL !== t.url
  );
}
function pinControl() {
  return button(
    "returnPin",
    "RotateCcw",
    "Вернуться к закреплённой странице",
    "returnPin",
    15,
  );
}
function updatePinControl(control, t) {
  const show = awayFromPin(t);
  control.disabled = !show;
  control.classList.toggle("surfaced", show);
}
function goToPin(t) {
  if (!awayFromPin(t)) return;
  if (t.pinURL === "") {
    const home = current().find((x) => !x.url);
    if (home) return select(home);
    release(t);
    Object.assign(t, {
      title: "Начальная страница",
      url: "",
      icon: null,
      loading: false,
      error: null,
      preview: null,
    });
    return select(t);
  }
  t.returning = true;
  if (t !== active) {
    // An unloaded tab should start directly at its pinned destination.
    if (!t.view) t.url = t.pinURL;
    select(t);
  }
  if (t.url !== t.pinURL) navigate(t.pinURL, t);
  renderTabs();
}
function addTab(url = "", inBackground = false, props = {}) {
  if (!url) {
    const home = tabs.find((t) => !t.url && t.group === (props.group || group));
    if (home) {
      if (!inBackground) select(home);
      return home;
    }
  }
  const t = {
    id: ++seq,
    title: url ? host(url) : "Начальная страница",
    group,
    url,
    muted: prefs.muteNew,
    pinned: false,
    visited: Date.now(),
    ...props,
  };
  tabs.push(t);
  if (!inBackground) select(t);
  else {
    if (url) mount(t);
    renderTabs();
    remember();
  }
  return t;
}
// The image is stored separately from the session and is keyed to the exact URL.
async function rememberPreview(t) {
  if (!prefs.previews || !t?.ready || t.error || t.departing || !t.view) return;
  const view = t.view,
    url = t.url,
    ticket = Symbol();
  t.capture = ticket;
  try {
    const pic = await call("preview", view.getWebContentsId());
    if (
      pic &&
      prefs.previews &&
      t.view === view &&
      t.capture === ticket &&
      t.url === url &&
      !t.departing
    ) {
      t.preview = pic;
      side.invalidate();
      side.refreshPreview(t);
      if (!env.private && prefs.restore && prefs.savePreviews)
        await call("storePreview", t.id, t.url, pic);
    }
  } catch {
    /* The view may have closed during capture. */
  }
}
function updatePreviews(recapture = true) {
  for (const t of tabs) {
    t.preview = null;
    t.capture = null;
  }
  side.invalidate();
  if (recapture && prefs.previews) rememberPreview(active);
  else $("hover").hidden = true;
}
function applyZoom() {
  for (const t of tabs) if (t.ready) t.view.setZoomFactor(prefs.pageZoom / 100);
}
function select(t) {
  if (!t) return;
  side.selectTab();
  dismiss();
  closeFind();
  $("reader").hidden = true;
  $("overview").hidden = true;
  address.blur();
  if (active?.view && active !== t) {
    rememberPreview(active);
    active.visited = Date.now();
  }
  group = t.group;
  active = t;
  spaces.track(t);
  t.visited = Date.now();
  if (t.url && !t.view) mount(t);
  render();
  if (t.ready) t.view.focus();
  if (!prefs.startPage && !t.url) quickSearch();
  remember();
}
function release(t) {
  if (t === active) edges.stop();
  clearTimeout(t.previewTimer);
  if (t.view) {
    const v = t.view;
    t.ready = false;
    t.view = null;
    v.remove();
  }
}
// Existing sessions may include deliberately duplicated pages. Only remove
// copies on request, keeping the chosen tab, pins, and other workspaces.
function duplicatesOf(tab) {
  if (!tabs.includes(tab) || tab.group !== group || !http(tab.url)) return [];
  return tabs.filter(
    (t) => t !== tab && t.group === group && !t.pinned && t.url === tab.url,
  );
}
function closeTab(t, record = true) {
  if (!t) return;
  const arr = current(),
    idx = arr.indexOf(t);
  if (record && http(t.url))
    closed = [
      {
        url: t.url,
        title: t.title,
        group: t.group,
        pinned: t.pinned,
        pinURL: t.pinURL,
        muted: t.muted,
      },
      ...closed,
    ].slice(0, 28);
  release(t);
  tabs = tabs.filter((x) => x !== t);
  if (t === active) {
    const neighbor =
      prefs.closeFocus === "previous"
        ? arr[idx - 1]
        : prefs.closeFocus === "recent"
          ? arr.filter((x) => x !== t).sort((a, b) => b.visited - a.visited)[0]
          : arr[idx + 1];
    select(
      ((!record || prefs.closeFocus === "next") &&
        arr.find((x) => x.id === t.returnTo && x !== t)) ||
        neighbor ||
        arr[idx + 1] ||
        arr[idx - 1] ||
        addTab("", true),
    );
  } else {
    renderTabs();
    remember();
  }
}
function openBookmark(url) {
  if (prefs.openBookmarks && active.url) addTab(url);
  else navigate(url);
}
function navigate(url, t = active) {
  if (!t || !http(url)) return;
  dismiss();
  address.blur();
  closeFind();
  $("reader").hidden = true;
  t.error = null;
  t.forward = null;
  // Keep the current origin visible until the new document commits.
  if (!t.ready) {
    t.url = url;
    t.title = host(url);
  }
  t.loading = true;
  t.icon = null;

  t.preview = null;
  if (t.ready) {
    t.view.loadURL(url).catch(() => {});
  } else {
    release(t);
    mount(t);
  }
  render();
  remember();
}
function failed(t, msg) {
  if (t === active) edges.stop();
  t.error = msg;
  t.loading = false;
  if (t === active) {
    stateControls();
    errors();
  }
  renderTabs();
}
function errors() {
  $("error").hidden = !active.error;
  if (active.error)
    $("error").innerHTML =
      "<div>" +
      ico("Globe", 60) +
      "<h2>Не удалось открыть страницу</h2><p>" +
      esc(host(active.url)) +
      " · " +
      esc(active.error) +
      '</p><button class="blue" data-do="retry">Повторить</button></div>';
}
function historyEntry(t) {
  if (!prefs.saveHistory || env.private || !http(t.url) || t.error) return;
  historyList = [
    { url: t.url, title: t.title, date: Date.now() },
    ...historyList.filter((h) => h.url !== t.url),
  ].slice(0, 1800);
  save("history");
}
function mount(t) {
  const adopted = t.adopted;
  delete t.adopted;
  const v = new sites.Page(t, adopted);
  t.view = v;
  t.loading = true;
  t.ready = false;
  t.error = null;
  const on = (name, fn) =>
    v.addEventListener(name, (e) => {
      if (t.view === v) fn(e);
    });
  on("did-start-loading", () => {
    t.loading = true;
    renderTabs();
    if (active === t) stateControls();
  });
  on("did-start-navigation", (e) => {
    if (e.isMainFrame && !e.isInPlace) {
      clearTimeout(t.previewTimer);
      t.error = null;
      t.departing = true;
      if (t === active) edges.stop();
      if (!t.restoring || e.url !== t.url) t.preview = null;
      t.restoring = false;
      t.capture = null;
      t.icon = null;
      if (t === active) {
        $("reader").hidden = true;
        closeFind();
        errors();
      }
    }
  });
  function locationChanged(e) {
    if (e.url) {
      if (t.url !== e.url) {
        t.preview = null;
        t.capture = null;
      }
      t.url = e.url;
      t.title = v.getTitle() || host(t.url);
      if (t === active) stateControls();
      renderTabs();
      remember();
    }
  }
  on("did-navigate", locationChanged);
  on("did-navigate-in-page", (e) => {
    if (e.isMainFrame) {
      locationChanged(e);
      historyEntry(t);
    }
  });
  function schedulePreview() {
    clearTimeout(t.previewTimer);
    if (t !== active || !prefs.previews) return;
    t.previewTimer = setTimeout(() => {
      if (t === active && v === t.view) rememberPreview(t);
    }, 400);
  }
  on("dom-ready", () => {
    t.ready = true;
    t.departing = false;
    if (t === active) edges.refresh();
    schedulePreview();
    v.setAudioMuted(t.muted);
    if (prefs.pageZoom !== 100) v.setZoomFactor(prefs.pageZoom / 100);
    if (t === active) stateControls();
  });
  on("did-stop-loading", () => {
    t.returning = false;
    t.loading = false;
    t.departing = false;
    if (t === active) edges.refresh();
    if (!t.error && http(v.getURL())) {
      t.url = v.getURL();
      t.title = v.getTitle() || host(t.url);
      historyEntry(t);
      remember();
      if (t === active) edges.request();
      schedulePreview();
    }
    renderTabs();
    if (active === t) {
      errors();
      stateControls();
    }
  });
  on("page-title-updated", (e) => {
    t.title = e.title.slice(0, 500) || host(t.url);
    renderTabs();
    if (active === t) document.title = t.title + " — Lume";
    remember();
  });
  on("page-favicon-updated", async (e) => {
    if (!e.favicons?.length) return;
    const url = t.url;
    const icon = await call("icon", v.getWebContentsId(), e.favicons[0]).catch(
      () => null,
    );
    if (icon && url === t.url && t.view === v) {
      t.icon = icon;
      renderTabs();
    }
  });
  on("did-fail-load", (e) => {
    if (e.isMainFrame && e.errorCode !== -3) {
      if (http(e.validatedURL)) {
        t.url = e.validatedURL;
        t.title = host(t.url);
      }
      failed(t, e.errorDescription || "Ошибка соединения");
    }
  });
  on("render-process-gone", () => {
    release(t);
    failed(t, "Процесс вкладки остановлен");
  });
  on("media-started-playing", () => {
    t.sound = true;
    renderTabs();
  });
  on("media-paused", () => {
    t.sound = false;
    renderTabs();
  });
  on("found-in-page", (e) => {
    if (t === active && $("count"))
      $("count").textContent =
        e.result.activeMatchOrdinal + " / " + e.result.matches;
  });
  on("update-target-url", (e) => {
    if (t === active) {
      $("status").textContent = e.url;
      $("status").hidden = !e.url;
    }
  });
  if (!adopted) v.start();
}
function renderTabs() {
  if (!active) return;
  const arr = current();
  const mode = prefs.layout;
  const tab = (t) =>
    '<div class="tab ' +
    (active === t ? "chosen " : "") +
    (t.pinned ? "pinned " : "") +
    (t.loading ? "loading" : "") +
    '" data-tab="' +
    t.id +
    '" draggable="true" role="button" aria-label="' +
    esc(t.title) +
    '"><span class="tabIcon">' +
    (t.loading ? '<i class="spinner"></i>' : mark(t, 19)) +
    '</span><span class="tabTitle">' +
    esc(t.title) +
    "</span>" +
    (t.pinned ? ico("Pin", 13) : "") +
    (t.sound || t.muted
      ? button("mute", t.muted ? "VolumeX" : "Volume2", "Звук", "audio", 14)
      : "") +
    button("x", "X", "Закрыть вкладку", "close", 13) +
    "</div>";
  const ordered = arr;
  side.present(arr, mode);
  const dock = $("field");
  if (!dock.querySelector(".returnPin"))
    $("refresh").insertAdjacentHTML("beforebegin", pinControl());
  const control = dock.querySelector(".returnPin");
  control.hidden = mode === "vertical";
  updatePinControl(control, active);
  const html = mode === "separate" ? ordered.map(tab).join("") : "";
  $("row").innerHTML =
    mode === "separate" && (arr.length > 1 || prefs.always) ? html : "";
  $("row").hidden = !$("row").innerHTML;
  if (mode === "compact") {
    for (const el of $("center").querySelectorAll(".tab")) el.remove();
    const i = ordered.indexOf(active);
    $("field").insertAdjacentHTML(
      "beforebegin",
      ordered.slice(0, i).map(tab).join(""),
    );
    $("center").insertAdjacentHTML(
      "beforeend",
      ordered
        .slice(i + 1)
        .map(tab)
        .join(""),
    );
  }
}
let toolbarKey;
function controls() {
  const key = [
    env.profiles.length,
    env.private,
    prefs.layout,
    prefs.size === "compact",
  ].join("-");
  if (toolbarKey === key) return stateControls();
  toolbarKey = key;
  $("left").innerHTML =
    glass(
      (prefs.layout === "vertical"
        ? button(
            "sidebar",
            "PanelLeft",
            prefs.size === "compact" ? "Развернуть панель" : "Свернуть панель",
          )
        : "") +
        (prefs.layout !== "vertical" || prefs.size === "compact"
          ? button("groups", "Layers", "Рабочие пространства")
          : ""),
    ) +
    (env.private
      ? glass(button("private", "Glasses", "Частный доступ"))
      : env.profiles.length > 1
        ? glass(
            button(
              "profiles",
              "UserRound",
              env.profiles.find((p) => p.id === env.id).name,
            ),
          )
        : "") +
    glass(
      button("back", "ChevronLeft", "Назад (Alt+←)") +
        button("forward", "ChevronRight", "Вперёд (Alt+→)"),
    );
  $("right").innerHTML =
    glass(
      button("downloads", "CircleArrowDown", "Загрузки (Ctrl+J)", "dl") +
        button("share", "Share", "Поделиться") +
        button("new", "Plus", "Новая вкладка (Ctrl+T)", "", 21) +
        button("overview", "Copy", "Обзор вкладок"),
    ) + glass(button("menu", "Ellipsis", "Меню"));
  $("rail").innerHTML =
    button("bookmarks", "BookOpen", "Закладки", "", 16) +
    button("history", "History", "История", "", 16) +
    button("settings", "Settings", "Настройки", "", 16);
  stateControls();
}
function stateControls() {
  const t = active,
    v = currentView();
  if (document.activeElement !== address)
    address.value = t.url ? (prefs.fullURL ? t.url : host(t.url)) : "";
  address.placeholder = env.private
    ? "Частный поиск или адрес сайта"
    : "Поиск или адрес сайта";
  $("page").innerHTML = ico(
    t.url
      ? t.url.startsWith("http:")
        ? "TriangleAlert"
        : "TextAlignStart"
      : "Search",
    16,
  );
  $("page").title = t.url.startsWith("http:")
    ? "Незащищённое соединение"
    : "Меню страницы";
  $("refresh").innerHTML = ico(t.loading ? "X" : "RotateCw", 16);
  $("refresh").title = t.loading ? "Остановить" : "Обновить";
  $("refresh").style.visibility = t.url ? "visible" : "hidden";
  $("progress").className = t.loading ? "run" : "";
  document.querySelector("[data-do=back]").disabled = !v?.canGoBack() && !t.url;
  document.querySelector("[data-do=forward]").disabled =
    !v?.canGoForward() && !t.forward;
  document.title = (t.title || "Начальная страница") + " — Lume";
  document.querySelector(".dl").classList.toggle("busy", downloadPanel.busy());
}
function favMarkup(x, i, bar = false) {
  return (
    '<button class="' +
    (bar ? "barItem" : "favorite") +
    '" data-do="fav" data-index="' +
    i +
    '" title="' +
    esc(x.url) +
    '">' +
    (bar
      ? mark(x, 15)
      : '<span class="tile glass">' + mark(x, 39) + "</span>") +
    "<span>" +
    esc(x.title) +
    "</span></button>"
  );
}
function readArticle(article, url) {
  $("reader").innerHTML =
    "<article>" +
    button("reader", "X", "Закрыть", "endReader") +
    "<small>" +
    esc(host(url)) +
    "</small><h1>" +
    esc(article.title) +
    "</h1><em>" +
    esc(article.by) +
    "</em><div>" +
    esc(article.text.trim().replace(/\n\s*\n/g, "\n\n")) +
    "</div></article>";
  $("reader").hidden = false;
  $("reader").scrollTop = 0;
}
function start() {
  const fav = bookmarks.filter((x) => x.fav);
  $("favbar").hidden = !prefs.bar;
  $("favbar").innerHTML = prefs.bar
    ? fav.map((x, i) => favMarkup(x, i, true)).join("")
    : "";
  $("home").hidden = !!active.url || !prefs.startPage;
  if (active.url || !prefs.startPage) {
    $("home").replaceChildren();
    return;
  }
  const count = Object.values(stats).reduce((n, x) => n + x, 0);
  const section = (title, content, act) =>
    "<section><h2>" +
    title +
    (act ? button(act, "ChevronRight", "Все", "", 21) : "") +
    "</h2>" +
    content +
    "</section>";
  let content = "";
  if (env.private)
    content =
      '<div class="privateintro">' +
      ico("Glasses", 62) +
      "<h2>Частный доступ</h2><p>История и вкладки этого окна не сохраняются. Скачанные файлы останутся на устройстве.</p></div>";
  if (prefs.favorites)
    content += section(
      "Избранное",
      '<div class="favorites">' +
        fav.map((x, i) => favMarkup(x, i)).join("") +
        '<button class="favorite" data-do="addFav"><span class="tile glass plus">' +
        ico("Plus", 30) +
        "</span><span>Добавить</span></button></div>",
    );
  if (prefs.report)
    content += section(
      "Отчёт о конфиденциальности",
      '<button class="report glass" data-do="privacy">' +
        ico(prefs.block ? "ShieldHalf" : "ShieldOff", 34) +
        "<strong>" +
        count +
        "</strong><span>" +
        (prefs.block
          ? count
            ? "Посещения страниц, на которых Lume заблокировал трекеры."
            : "Защита включена. Пока не обнаружено запросов к известным трекерам."
          : "Блокировка трекеров выключена.") +
        "</span>" +
        ico("ChevronRight", 18) +
        "</button>",
    );
  if (prefs.recent && !env.private && historyList.length)
    content += section(
      "Недавно посещённые",
      '<div class="recents">' +
        historyList
          .slice(0, prefs.recentCount)
          .map(
            (h, i) =>
              '<button class="glass" data-do="recent" data-index="' +
              i +
              '">' +
              mark(h, 24) +
              "<span>" +
              esc(h.title) +
              "</span></button>",
          )
          .join("") +
        "</div>",
      "history",
    );
  if (later.length)
    content += section(
      "Список для чтения",
      '<div class="recents">' +
        later
          .slice(0, prefs.recentCount)
          .map(
            (x, i) =>
              '<button class="glass" data-do="readlink" data-index="' +
              i +
              '">' +
              mark(x, 23) +
              "<span>" +
              esc(x.title) +
              "</span></button>",
          )
          .join("") +
        "</div>",
      "laterList",
    );
  $("home").innerHTML =
    '<div class="homeinner">' +
    content +
    "</div>" +
    button(
      "custom",
      "SlidersHorizontal",
      "Изменить начальную страницу",
      "glass customize",
      21,
    );
}
function render() {
  theme();
  fitWindow();
  $("status").hidden = true;

  if (prefs.layout !== "compact")
    for (const el of $("center").querySelectorAll(".tab")) el.remove();
  controls();
  renderTabs();
  start();
  errors();
  if (prefs.layout === "vertical") side.ensureVisible();
  else
    document
      .querySelector(".tab.chosen")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (prefs.layout === "compact")
    $("field").scrollIntoView({ block: "nearest", inline: "nearest" });
  observeGlass();
  sites.layout();
}
// Global panels emerge from More. Search, context menus, the sidebar
// and page tools keep their local anchors and keyboard behavior.
const docked = new Set([
  "menu",
  "share",
  "downloads",
  "profiles",
  "history",
  "laterList",
  "bookmarks",
  "clear",
  "privacy",
  "addProfile",
]);
function menuOrigin() {
  const button = $("right").querySelector('[data-do="menu"]')?.parentElement;
  const rect = button?.getBoundingClientRect();
  if (!rect?.width) return null;
  return {
    button,
    x: Math.round(rect.left + rect.width / 2),
    y: Math.round(rect.top + rect.height / 2),
    top: Math.round(rect.bottom + 12),
  };
}
function dismiss() {
  if (pop.inert) return;
  $("right")
    .querySelector('[data-do="menu"]')
    ?.setAttribute("aria-expanded", "false");
  $("hover").hidden = true;
  clearTimeout(hoverTimer);
  if (
    type === "downloads" &&
    !pop.hidden &&
    !body.classList.contains("resizing")
  ) {
    // Keep the actual scroll position, CSS and Gecko overlay until the
    // last frame. Opening another panel cancels this synchronously.
    type = "";
    pop.inert = true;
    LumeLiquid.open(pop, menuOrigin(), {
      dark: body.classList.contains("dark"),
      glow: prefs.glow,
      glass: prefs.glass,
      onClose() {
        pop.hidden = true;
        pop.inert = false;
        pop.replaceChildren();
      },
    });
    return;
  }
  const opening = LumeLiquid.cancel();
  if (type === "settings") {
    preferences.leave();
    if (!prefs.startPage && !active.url)
      queueMicrotask(() => {
        if (
          !active.url &&
          pop.hidden &&
          $("overview").hidden &&
          document.activeElement !== address
        )
          quickSearch();
      });
  }
  if (type === "quick") choices = [];
  if (
    !opening &&
    type !== "settings" &&
    !pop.hidden &&
    !reduced.matches &&
    !body.classList.contains("resizing")
  ) {
    document.querySelectorAll(".exitMenu").forEach((n) => n.remove());
    const ghost = pop.cloneNode(true);
    ghost.removeAttribute("id");
    ghost.classList.add("exitMenu");
    ghost.inert = true;
    ghost.style.width = pop.offsetWidth + "px";
    ghost.style.height = pop.offsetHeight + "px";
    ghost.querySelectorAll("[id],[data-do]").forEach((n) => {
      n.removeAttribute("id");
      n.removeAttribute("data-do");
    });
    body.appendChild(ghost);
    ghost.scrollTop = pop.scrollTop;
    const retract = docked.has(type) && prefs.glass;
    if (retract) ghost.classList.add("retract");
    const animation = motion(
      ghost,
      retract
        ? [
            { opacity: 1, transform: "none" },
            {
              offset: 0.64,
              opacity: 0.74,
              transform: "translateY(-7px) scale(.78,.72)",
              borderRadius: "34px",
            },
            {
              opacity: 0,
              transform: "translateY(-27px) scale(.08,.06)",
              borderRadius: "50%",
            },
          ]
        : [
            { opacity: 1, scale: "1" },
            { opacity: 0, scale: ".94" },
          ],
      retract ? 175 : 125,
      retract ? "cubic-bezier(.38,.03,.72,.32)" : easeOut,
    );
    function remove() {
      ghost.remove();
      if (retract) sites.layout();
    }
    if (animation) animation.onfinish = animation.oncancel = remove;
    else remove();
  }
  pop.hidden = true;
  type = "";
  pop.replaceChildren();
}
function position() {
  if (pop.hidden || pop.inert || type === "settings" || type === "quick")
    return;
  const origin = docked.has(type) && menuOrigin();
  if (origin) {
    pop.style.left =
      Math.max(10, Math.min(innerWidth - 10, origin.x + 18) - pop.offsetWidth) +
      "px";
    pop.style.top =
      Math.max(8, Math.min(origin.top, innerHeight - pop.offsetHeight - 10)) +
      "px";
    return;
  }
  const r = anchor?.isConnected
    ? anchor.getBoundingClientRect()
    : anchor?.x != null
      ? anchor
      : { left: innerWidth / 2 - pop.offsetWidth / 2, bottom: 68, top: 68 };
  const left =
    type === "suggest"
      ? $("field").getBoundingClientRect().left +
        ($("field").clientWidth - pop.offsetWidth) / 2
      : Math.min(r.left, innerWidth - pop.offsetWidth - 10);
  pop.style.left =
    Math.max(10, Math.min(left, innerWidth - pop.offsetWidth - 10)) + "px";
  pop.style.top =
    Math.max(8, Math.min(r.bottom + 6, innerHeight - pop.offsetHeight - 10)) +
    "px";
}
function show(key, el, html, cl = "") {
  if (type === "settings") preferences.leave();
  if (el?.isConnected)
    el = { ...el.getBoundingClientRect().toJSON(), button: el };
  document.querySelectorAll(".exitMenu").forEach((n) => n.remove());
  const fresh = type !== key;
  const fromDock = docked.has(type);
  if (fresh) {
    LumeLiquid.cancel();
    pop.getAnimations().forEach((a) => a.cancel());
  }
  type = key;
  anchor = el;
  $("right")
    .querySelector('[data-do="menu"]')
    ?.setAttribute("aria-expanded", String(docked.has(key)));
  pop.className = "glass " + cl;
  pop.hidden = false;
  pop.innerHTML = html;
  pop.scrollTop = 0;
  position();
  if (fresh && docked.has(type)) {
    pop.style.transformOrigin = "right 19px top 19px";
    if (fromDock) {
      motion(
        pop,
        [
          { opacity: 0.74, transform: "translateY(-4px)" },
          { opacity: 1, transform: "none" },
        ],
        170,
      );
    } else {
      LumeLiquid.open(pop, menuOrigin(), {
        dark: body.classList.contains("dark"),
        glow: prefs.glow,
        glass: prefs.glass,
      });
    }
  } else if (fresh) {
    const r = pop.getBoundingClientRect();
    const cx =
      type === "suggest" || !el
        ? r.width / 2
        : Math.min(
            r.width,
            Math.max(0, el.left - r.left + (el.width || 0) / 2),
          );
    const above = el?.top > r.top + r.height / 2;
    pop.style.transformOrigin = cx + "px " + (above ? "100%" : "0%");
    motion(
      pop,
      [
        {
          opacity: 0.15,
          transform: "translateY(" + (above ? 7 : -7) + "px) scale(.93)",
        },
        { opacity: 1, transform: "none" },
      ],
      185,
    );
  }
  glassObserver.observe(pop);
  lens(pop);
}
const line = "<hr>";
const item = (act, icon, title, hint = "", disabled = false) =>
  '<button class="item" data-do="' +
  act +
  '" ' +
  (disabled ? "disabled" : "") +
  ">" +
  ico(icon, 17) +
  "<span>" +
  esc(title) +
  "</span><small>" +
  esc(hint) +
  "</small></button>";
const head = (t) =>
  '<div class="heading"><strong>' +
  esc(t) +
  "</strong>" +
  button("dismiss", "X", "Закрыть", "", 16) +
  "</div>";
const sub = (t) => '<div class="sub">' + esc(t) + "</div>";
const toggle = (key, icon, title) =>
  '<button class="item setting" data-do="toggle:' +
  key +
  '" role="switch" aria-checked="' +
  !!prefs[key] +
  '">' +
  ico(icon, 17) +
  "<span>" +
  esc(title) +
  '</span><i class="switch"></i></button>';
const empty = (t) => '<p class="empty">' + esc(t) + "</p>";
const textField = (id, value, placeholder) =>
  '<input class="text" id="' +
  id +
  '" value="' +
  esc(value) +
  '" placeholder="' +
  esc(placeholder) +
  '" autocomplete="off">';
function panel(key, el) {
  const t = active,
    site = host(t.url),
    off = !t.url,
    book = bookmarks.some((x) => x.url === t.url);
  let html = "",
    cl = "",
    focus;
  switch (key) {
    case "menu":
      html =
        updates.menu() +
        item("new", "Plus", "Новая вкладка", "Ctrl+T") +
        item("window", "Square", "Новое окно", "Ctrl+N") +
        item("private", "Glasses", "Частное окно", "Ctrl+Shift+N") +
        item(
          "undo",
          "RotateCw",
          "Вернуть вкладку",
          "Ctrl+Shift+T",
          !closed.length,
        ) +
        line +
        item(
          "profiles",
          "CircleUserRound",
          env.private
            ? "Частный доступ"
            : env.profiles.find((x) => x.id === env.id).name,
          "Профили",
          env.private,
        ) +
        item("groups", "Layers", "Рабочие пространства", "Ctrl+Shift+E") +
        item("bookmarks", "BookOpen", "Закладки", "Ctrl+B") +
        item("laterList", "Glasses", "Список для чтения") +
        item("history", "History", "История", "Ctrl+H") +
        item("downloads", "CircleArrowDown", "Загрузки", "Ctrl+J") +
        line +
        item("find", "Search", "Найти на странице", "Ctrl+F", off) +
        item("print", "Printer", "Печать", "Ctrl+P", off) +
        item("full", "Maximize", "Во весь экран", "F11") +
        item("dev", "Wrench", "Инструменты разработчика", "F12", off) +
        line +
        item("settings", "Settings", "Настройки", "Ctrl+,");
      break;
    case "settings":
      return preferences.open();
    case "custom":
      cl = "large";
      html =
        head("Начальная страница") +
        toggle("favorites", "Star", "Избранное") +
        toggle("report", "Shield", "Отчёт о конфиденциальности") +
        toggle("recent", "Clock3", "Недавно посещённые") +
        (env.private
          ? ""
          : sub("Фоновое изображение") +
            '<div class="walls">' +
            Object.entries(wallpapers)
              .map(
                ([id, label]) =>
                  '<button title="' +
                  label +
                  '" data-do="set:wall:' +
                  id +
                  '" class="' +
                  id +
                  (prefs.wall === id ? " on" : "") +
                  '" ' +
                  (id === "aurora"
                    ? ""
                    : 'style="background-image:url(assets/' + id + '.jpg)"') +
                  "></button>",
              )
              .join("") +
            button("photo", "Plus", "Выбрать файл") +
            "</div>") +
        item("settings", "Settings", "Все настройки");
      break;
    case "page":
      if (off) return panel("custom", el);
      html =
        head(site) +
        sub(
          t.url.startsWith("about:")
            ? "Внутренняя страница Lume"
            : t.error
              ? "Нет соединения"
              : t.url.startsWith("https:")
                ? "Защищённое соединение"
                : "Соединение без шифрования",
        ) +
        '<div class="seg">' +
        button("minus", "Minus", "Уменьшить") +
        '<button data-do="reset">' +
        Math.round((currentView()?.getZoomFactor() || 1) * 100) +
        "%</button>" +
        button("plus", "Plus", "Увеличить") +
        "</div>" +
        item("reader", "BookOpenText", "Режим чтения", "F9") +
        (http(t.url)
          ? item(
              "translatePage",
              "Languages",
              "Перевести страницу",
              "Ctrl+Shift+U",
            )
          : "") +
        toggle("dark", "Moon", "Всегда запрашивать тёмную тему") +
        (prefs.dark
          ? item(
              "exception",
              "Sun",
              prefs.exceptions.includes(site)
                ? "Включить для этого сайта"
                : "Отключить для этого сайта",
            )
          : "") +
        item("find", "Search", "Найти на странице", "Ctrl+F") +
        item("privacy", "Shield", "Защита от трекеров") +
        item(
          "bookmark",
          book ? "BookmarkCheck" : "Bookmark",
          book ? "Изменить закладку" : "Добавить закладку",
          "Ctrl+D",
        ) +
        item("later", "Glasses", "Прочитать позже") +
        item("mute", "Volume2", t.muted ? "Включить звук" : "Выключить звук") +
        (prefs.startPage
          ? item("home", "House", "Начальная страница")
          : item("quickSearch", "Search", "Быстрый поиск", "Ctrl+K"));
      break;
    case "share":
      html =
        item("copy", "Link", "Скопировать адрес", "", off) +
        item(
          "cleanLink",
          "Eraser",
          "Копировать без рекламных меток",
          "",
          !http(t.url),
        ) +
        item(
          "bookmark",
          "Bookmark",
          book ? "Изменить закладку" : "Добавить закладку",
          "Ctrl+D",
          off,
        ) +
        item("later", "Glasses", "В список для чтения", "", off) +
        item("print", "Printer", "Печать…", "", off);
      break;
    case "groups":
      html = spaces.menu();
      break;
    case "profiles":
      html =
        head("Профили") +
        env.profiles
          .map((p) =>
            item(
              "profile:" + p.id,
              "UserRound",
              p.name,
              p.id === env.id ? "Текущий" : "Открыть",
            ),
          )
          .join("") +
        line +
        item("addProfile", "UserRoundPlus", "Добавить профиль") +
        empty(
          "У каждого профиля свои окна, история, закладки и данные сайтов.",
        );
      break;
    case "tabmenu": {
      const duplicates = duplicatesOf(selected);
      html =
        item(
          "pin",
          selected.pinned ? "PinOff" : "Pin",
          selected.pinned ? "Открепить" : "Закрепить",
        ) +
        item("duplicate", "Copy", "Дублировать") +
        item(
          "toggleSound",
          selected.muted ? "VolumeX" : "Volume2",
          selected.muted ? "Включить звук" : "Выключить звук",
        ) +
        item(
          "newWindow",
          "ExternalLink",
          "Открыть в новом окне",
          "",
          !selected.url,
        ) +
        line +
        (groups.length > 1
          ? sub("Переместить в пространство") +
            groups
              .map((x, i) =>
                x !== group ? item("move:" + i, "Folder", x) : "",
              )
              .join("") +
            line
          : "") +
        (duplicates.length
          ? item(
              "closeCopies",
              "Copy",
              "Закрыть дубликаты",
              String(duplicates.length),
            )
          : "") +
        item("others", "SquareStack", "Закрыть остальные") +
        item("closeSelected", "X", "Закрыть вкладку");
      break;
    }
    case "history":
    case "laterList":
    case "bookmarks": {
      cl = "large";
      const label = {
        history: "История",
        laterList: "Список для чтения",
        bookmarks: "Закладки",
      }[key];
      html =
        head(label) +
        textField("filter", "", "Поиск") +
        (key === "bookmarks"
          ? item("addFav", "Plus", "Добавить закладку") +
            item("import", "Download", "Импорт из HTML…") +
            item("export", "Share", "Экспорт в HTML…")
          : key === "history"
            ? item("clearHistory", "Trash2", "Очистить историю")
            : "") +
        '<div id="results"></div>';
      show(key, el, html, cl);
      fillList();
      $("filter").addEventListener("input", fillList);
      $("filter").focus();
      return;
    }
    case "privacy":
      cl = "large";
      html =
        head("Конфиденциальность") +
        toggle("block", "ShieldCheck", "Блокировать известные трекеры") +
        toggle(
          "gpc",
          "ShieldHalf",
          "Отправлять сигнал Global Privacy Control",
        ) +
        sub("Посещения с блокировкой трекеров") +
        (Object.keys(stats).length
          ? Object.entries(stats)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 12)
              .map(
                ([h, n]) =>
                  '<p class="stat">' +
                  esc(h) +
                  "<strong>" +
                  n +
                  "</strong></p>",
              )
              .join("")
          : empty("Блокировок пока нет")) +
        line +
        item("revoke", "LockKeyhole", "Сбросить разрешения сайтов") +
        item("clear", "Eraser", "Очистить данные браузера…");
      break;
    case "clear":
      html =
        head("Очистить данные?") +
        empty(
          "Удалятся история, миниатюры, счётчики защиты, cookie, разрешения, кэш и локальные данные сайтов этого профиля. Потребуется снова войти на сайты.",
        ) +
        item("confirmClear", "Trash2", "Очистить данные") +
        item("dismiss", "X", "Отмена");
      break;
    case "downloads":
      return downloadPanel.open(el);
    case "edit": {
      const b = editTarget;
      html =
        head(bookmarks.includes(b) ? "Изменить закладку" : "Новая закладка") +
        textField("name", b.title, "Название") +
        textField("url", b.url, "Адрес сайта") +
        textField("bookFolder", b.folder || "", "Папка (необязательно)") +
        '<label><input type="checkbox" id="fav" ' +
        (b.fav ? "checked" : "") +
        '> В избранном</label><div class="actions">' +
        (bookmarks.includes(b)
          ? button("deleteBookmark", "Trash2", "Удалить")
          : "") +
        '<button class="blue" data-do="saveBookmark">Сохранить</button></div>';
      focus = "name";
      break;
    }
    case "renameSpace":
    case "addGroup":
      html = spaces.editor(key === "renameSpace");
      focus = "name";
      break;
    case "addProfile":
      html =
        head("Новый профиль") +
        textField("name", "", "Название") +
        '<div class="actions"><button class="blue" data-do="create">Создать</button></div>';
      focus = "name";
      break;
    default:
      return;
  }
  show(key, el, html, cl);
  if (focus) $(focus).select();
}
const listFor = () =>
  ({ history: historyList, bookmarks, laterList: later })[type];
function importBookmarks(text) {
  const doc = new DOMParser().parseFromString(text, "text/html");
  const have = new Set(bookmarks.map((x) => x.url));
  let added = 0;
  for (const a of doc.querySelectorAll("a[href]")) {
    try {
      const u = new URL(a.getAttribute("href"));
      if (!http(u.href) || have.has(u.href) || u.username || u.password)
        continue;
      bookmarks.push({
        url: u.href,
        title: (a.textContent.trim() || u.hostname).slice(0, 256),
        fav: false,
      });
      have.add(u.href);
      added++;
    } catch {}
  }
  return added;
}
function exportBookmarks() {
  return (
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<meta charset="utf-8"><title>Lume</title><h1>Lume</h1><dl>\n' +
    bookmarks
      .map((b) => '<dt><a href="' + esc(b.url) + '">' + esc(b.title) + "</a>")
      .join("\n") +
    "\n</dl>"
  );
}
function fillList() {
  const q = $("filter").value.toLowerCase();
  const list = listFor();
  let out = "",
    n = 0;
  for (let i = 0; i < list.length && n < 180; i++) {
    const b = list[i];
    if (!(b.title + " " + b.url).toLowerCase().includes(q)) continue;
    n++;
    out +=
      '<div class="entry"><button data-do="visit:' +
      i +
      '">' +
      mark(b, 22) +
      "<span>" +
      esc(b.title) +
      "<small>" +
      esc(host(b.url)) +
      (b.date ? " · " + new Date(b.date).toLocaleDateString("ru-RU") : "") +
      "</small></span></button>" +
      (type === "laterList" && b.article
        ? button("offline:" + i, "BookOpenText", "Читать без сети", "", 18)
        : "") +
      (type === "bookmarks"
        ? button("edit:" + i, "Pencil", "Изменить", "", 16)
        : "") +
      button("remove:" + i, "X", "Удалить", "", 16) +
      "</div>";
  }
  $("results").innerHTML =
    out || empty(q ? "Ничего не найдено" : "Список пока пуст");
  position();
}
function matchesFor(q) {
  const low = q.toLowerCase(),
    hits = new Set();
  choices = [];
  function push(label, description, url, tab) {
    if (hits.has(url) || choices.length >= 9) return;
    choices.push({ label, description, url, tab });
    hits.add(url);
  }
  if (q) {
    const url = parse(q);
    if (!url) return;
    push(q, url === searchURL(q) ? prefs.engine : "Перейти", url);
  }
  for (const t of prefs.suggestTabs ? tabs : []) {
    if (choices.length >= 9) break;
    if (t !== active && t.url && (t.title + t.url).toLowerCase().includes(low))
      push(t.title, "Перейти к вкладке · " + t.group, t.url, t);
  }
  for (const list of [
    prefs.suggestBookmarks ? bookmarks : [],
    prefs.suggestHistory ? historyList : [],
  ]) {
    for (const x of list) {
      if (choices.length >= 9) break;
      if ((x.title + x.url).toLowerCase().includes(low))
        push(x.title, host(x.url), x.url);
    }
  }
}
function quickSearch() {
  dismiss();
  call("focusUI");
  $("overview").hidden = true;
  show(
    "quick",
    null,
    '<label class="quickField">' +
      ico("Search", 19) +
      '<input id="quick" autocomplete="off" spellcheck="false" aria-label="Поиск или адрес" placeholder="Поиск или адрес новой вкладки"></label><div id="quickList"></div><div class="quickHelp"><span>Enter · Открыть</span><span>↑ ↓ · Выбрать</span><span>Esc · Закрыть</span></div>',
    "quickPanel",
  );
  const input = $("quick"),
    box = $("quickList");
  let index = 0;
  function open() {
    const entry = choices[index];
    if (!entry) {
      if (input.value.trim())
        toast("Укажите адрес HTTP или HTTPS без логина и пароля");
      return;
    }
    if (entry.tab) return select(entry.tab);
    if (!active.url) navigate(entry.url);
    else addTab(entry.url, false, { returnTo: active.id });
  }
  function highlight() {
    Array.from(box.children).forEach((el, i) =>
      el.classList.toggle("on", i === index),
    );
  }
  choices = [];
  input.oninput = () => {
    const q = input.value.trim();
    if (q) matchesFor(q);
    else choices = [];
    choices = choices.slice(0, 6);
    box.innerHTML = choices
      .map(
        (c, i) =>
          '<button class="item">' +
          (i ? mark(c, 16) : ico("ArrowRight", 16)) +
          "<span>" +
          esc(c.label) +
          "</span><small>" +
          esc(c.description) +
          "</small></button>",
      )
      .join("");
    Array.from(box.children).forEach((el, i) => {
      el.onclick = () => {
        index = i;
        open();
      };
    });
    index = 0;
    highlight();
  };
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      open();
    }
    if (["ArrowUp", "ArrowDown"].includes(e.key) && choices.length) {
      e.preventDefault();
      index =
        (index + (e.key === "ArrowUp" ? -1 : 1) + choices.length) %
        choices.length;
      highlight();
    }
  };
  input.focus();
}
function suggestions() {
  const q = address.value.trim();
  matchesFor(q);
  choice = -1;
  if (!choices.length) return dismiss();
  show(
    "suggest",
    $("field"),
    sub(q ? "Результаты" : "Вкладки и избранное") +
      choices
        .map(
          (c, i) =>
            '<button class="item suggestion" data-do="choose:' +
            i +
            '">' +
            (i === 0 && q ? ico("Search") : mark(c, 18)) +
            "<span>" +
            esc(c.label) +
            "</span><small>" +
            esc(c.description) +
            "</small></button>",
        )
        .join(""),
    "suggest",
  );
}
function choose(c) {
  if (c?.tab) select(c.tab);
  else if (c?.url) navigate(c.url);
}
address.addEventListener("focus", () => {
  dismiss();
  address.value = active.url;
  address.select();
});
address.addEventListener("click", () => {
  if (!address.value) suggestions();
});
address.addEventListener("input", suggestions);
address.addEventListener("blur", () => {
  address.value = prefs.fullURL ? active?.url || "" : host(active?.url);
});
address.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    if (type === "suggest" && choice >= 0) return choose(choices[choice]);
    if (!address.value.trim()) return;
    const u = parse(address.value);
    if (!u) return toast("Укажите адрес HTTP или HTTPS без логина и пароля");
    if (e.ctrlKey) addTab(u, !e.shiftKey);
    else navigate(u);
  }
  if (["ArrowDown", "ArrowUp"].includes(e.key)) {
    e.preventDefault();
    if (type !== "suggest") suggestions();
    if (!choices.length) return;
    choice =
      choice < 0
        ? e.key === "ArrowDown"
          ? 0
          : choices.length - 1
        : (choice + (e.key === "ArrowDown" ? 1 : -1) + choices.length) %
          choices.length;
    pop.querySelectorAll(".suggestion").forEach((el, i) => {
      el.classList.toggle("on", i === choice);
      if (i === choice) el.scrollIntoView({ block: "nearest" });
    });
  }
});
function closeFind() {
  if (!$("find").hidden) {
    currentView()?.stopFindInPage("clearSelection");
    $("find").hidden = true;
  }
}
function find(forward = true, next = true) {
  const el = $("query");
  if (!el?.value) {
    if ($("count")) $("count").textContent = "";
    currentView()?.stopFindInPage("clearSelection");
    return;
  }
  currentView()?.findInPage(el.value, { forward, findNext: next });
}
async function overview() {
  dismiss();
  const ov = $("overview");
  if (!ov.hidden) {
    ov.hidden = true;
    return;
  }
  ov.hidden = false;
  ov.innerHTML =
    head(group) +
    '<div class="cards">' +
    current()
      .map(
        (t) =>
          '<div class="card" data-card="' +
          t.id +
          '"><div>' +
          mark(t, 17) +
          "<span>" +
          esc(t.title) +
          "</span>" +
          button("closeCard:" + t.id, "X", "Закрыть") +
          '</div><button data-do="pick:' +
          t.id +
          '">' +
          (t.preview ? '<img src="' + esc(t.preview) + '">' : mark(t, 42)) +
          "</button></div>",
      )
      .join("") +
    '<button class="card createCard" data-do="new">' +
    ico("Plus", 32) +
    "Новая вкладка</button></div>";
  motion(ov, [{ opacity: 0 }, { opacity: 1 }], 220);
  motion(
    ov.querySelector(".cards"),
    [{ transform: "translateY(25px) scale(.94)" }, { transform: "none" }],
    280,
  );
  if (prefs.previews && active.ready) {
    const t = active;
    await rememberPreview(t);
    const el = ov.querySelector('[data-do="pick:' + t.id + '"]');
    if (!ov.hidden && el && t.preview)
      el.innerHTML = '<img src="' + esc(t.preview) + '">';
  }
}
async function act(code, el) {
  const [a, k, val] = code.split(":"),
    v = currentView(),
    t = active;
  if (a === "update") return updates.action(k);
  const byId = (id) => tabs.find((x) => x.id === Number(id));
  if (
    env.private &&
    ["clear", "clearCache", "revoke", "confirmClear"].includes(a)
  )
    return toast("Для очистки профиля откройте обычное окно");
  const tab = byId(el?.closest?.("[data-tab]")?.dataset.tab) || t;
  const list = current();
  const idx = Number(el?.dataset?.index);
  if (
    spaces.actHere(a, k, el) ||
    preferences.handle(a, k, el) ||
    side.actHere(a, k, el)
  )
    return;
  if (
    [
      "menu",
      "page",
      "share",
      "bookmarks",
      "history",
      "laterList",
      "downloads",
      "profiles",
      "settings",
      "groups",
      "custom",
      "privacy",
      "clear",
      "renameSpace",
      "addGroup",
      "addProfile",
    ].includes(a)
  ) {
    if (type === a) return dismiss();
    return panel(a, el && pop.contains(el) ? anchor : el);
  }
  if (/^[1-9]$/.test(a))
    return select(list[a === "9" ? list.length - 1 : Number(a) - 1]);
  switch (a) {
    case "dismiss":
      $("overview").hidden = true;
      break;
    case "escape":
      if (!pop.hidden) {
        dismiss();
        sites.layout();
        if (v) v.focus();
        return;
      }
      if (document.activeElement === address) {
        address.blur();
        v?.focus();
      } else if (!$("reader").hidden) $("reader").hidden = true;
      else if (!$("overview").hidden) $("overview").hidden = true;
      else if (!$("find").hidden) closeFind();
      else if (t.loading) v?.stop();
      break;
    case "allSettings":
      dismiss();
      return call("internalPage", "all");
    case "translatePage":
      dismiss();
      if (!http(t.url)) return toast("Откройте сайт для перевода");
      if (!(await call("translatePage").catch(() => false)))
        toast("Перевод страницы сейчас недоступен");
      return;
    case "licenses":
    case "min":
    case "max":
    case "quit":
    case "private":
    case "full":
    case "window":
      call(a);
      break;
    case "profile":
      call("profile", k);
      break;
    case "newWindow":
      call("window", selected.url);
      break;
    case "address":
      dismiss();
      call("focusUI");
      $("overview").hidden = true;
      address.focus();
      address.select();
      return;
    case "quickSearch":
      return quickSearch();
    case "new":
      if (!prefs.startPage) return quickSearch();
      addTab();
      call("focusUI");
      address.focus();
      return;
    case "close":
      closeTab(t);
      break;
    case "x":
      closeTab(tab);
      break;
    case "undo":
      if (closed.length) {
        const item = closed.shift();
        if (!groups.includes(item.group)) item.group = group;
        addTab(item.url, false, item);
      }
      break;
    case "selectTab":
      select(tab);
      break;
    case "closeSelected":
      closeTab(selected);
      break;
    case "closeCopies": {
      const copies = duplicatesOf(selected);
      if (copies.includes(active)) select(selected);
      for (const other of copies) closeTab(other);
      break;
    }
    case "others":
      select(selected);
      for (const other of list)
        if (other !== selected && !other.pinned) closeTab(other);
      break;
    case "duplicate":
      if (!selected.url && !prefs.startPage) return quickSearch();
      addTab(selected.url);
      break;
    case "returnPin":
      return goToPin(tab);
    case "pin":
      setPinned(selected, !selected.pinned);
      renderTabs();
      remember();
      break;
    case "next":
    case "prev":
      select(
        list[
          (list.indexOf(t) + (a === "next" ? 1 : -1) + list.length) %
            list.length
        ],
      );
      break;
    case "home":
      if (!prefs.startPage) return quickSearch();
      return select(current().find((x) => !x.url) || addTab("", true));
    case "back":
      if (a === "back" && v?.canGoBack()) v.goBack();
      else if (t.url) {
        if (!prefs.startPage) return quickSearch();
        const home = current().find((x) => !x.url);
        if (home) return select(home);
        t.forward = t.url;
        release(t);
        Object.assign(t, {
          title: "Начальная страница",
          url: "",
          error: null,
          icon: null,
          loading: false,
          preview: null,
        });
        select(t);
      }
      break;
    case "forward":
      if (v?.canGoForward()) v.goForward();
      else if (t.forward) {
        navigate(t.forward);
        t.forward = null;
      }
      break;
    case "reload":
    case "hard":
    case "retry":
      if (!t.url) break;
      if (!v) {
        release(t);
        navigate(t.url);
      } else if (t.error) navigate(t.url);
      else if (t.loading) v.stop();
      else if (a === "hard") v.reloadIgnoringCache();
      else v.reload();
      break;
    case "sidebar":
      if (prefs.layout !== "vertical") return;
      setSize(prefs.size === "compact" ? prefs.expanded : "compact");
      break;
    case "mute":
    case "toggleSound": {
      const x = a === "toggleSound" ? selected : tab;
      x.muted = !x.muted;
      if (x.ready) x.view.setAudioMuted(x.muted);
      renderTabs();
      remember();
      break;
    }
    case "overview":
      return overview();
    case "pick":
      return select(byId(k));
    case "closeCard":
      closeTab(byId(k));
      $("overview").hidden = true;
      return overview();
    case "create": {
      const name = $("name").value.trim().slice(0, 40);
      if (!name) return toast("Введите название");
      if (type === "addProfile") call("createProfile", name);
      else return spaces.create(name);
      break;
    }
    case "set":
      if (k === "size") {
        setSize(val);
        if (type === "tabTools") dismiss();
        return;
      }
      prefs[k] = [
        "sleep",
        "readerSize",
        "readerWidth",
        "pageZoom",
        "recentCount",
      ].includes(k)
        ? Number(val)
        : val;
      if (k === "pageZoom") applyZoom();
      apply();
      return;
    case "toggle":
      prefs[k] = !prefs[k];
      if (k === "checkUpdates" || k === "autoUpdate") {
        if (!prefs.checkUpdates && k === "checkUpdates")
          prefs.autoUpdate = false;
        if (prefs.autoUpdate) prefs.checkUpdates = true;
        apply();
        if (prefs.checkUpdates && prefs[k]) updates.action("check");
        return;
      }
      if (k === "restore" && !env.private)
        call("save", "spaces", spaces.serialize(false));
      if (k === "previews") updatePreviews();
      if (k === "hoverCards" && !prefs.hoverCards) {
        clearTimeout(hoverTimer);
        $("hover").hidden = true;
      }
      apply(k);
      if (type === "privacy") panel("privacy", anchor);
      if (type === "tabTools") dismiss();
      return;
    case "exception": {
      const h = host(t.url);
      prefs.exceptions = prefs.exceptions.includes(h)
        ? prefs.exceptions.filter((x) => x !== h)
        : [...prefs.exceptions, h];
      apply();
      return;
    }
    case "photo": {
      const img = await call("wallpaper");
      if (img) {
        prefs.photo = img;
        prefs.wall = "custom";
        apply();
      }
      return;
    }
    case "choose":
      choose(choices[k]);
      break;
    case "fav":
      openBookmark(bookmarks.filter((x) => x.fav)[idx].url);
      break;
    case "recent":
      navigate(historyList[idx].url);
      break;
    case "readlink":
      navigate(later[idx].url);
      break;
    case "offline": {
      const x = later[k];
      if (x?.article) readArticle(x.article, x.url);
      break;
    }
    case "visit":
      navigate(listFor()[k].url);
      break;
    case "cleanLink": {
      const clean = new URL(t.url);
      for (const key of [...clean.searchParams.keys()])
        if (
          /^(utm_.*|gclid|dclid|msclkid|fbclid|yclid|mc_eid|mc_cid)$/i.test(key)
        )
          clean.searchParams.delete(key);
      call("copy", clean.href);
      toast("Ссылка скопирована без рекламных меток");
      break;
    }
    case "copy":
      call("copy", t.url);
      toast("Ссылка скопирована");
      break;
    case "later":
      if (t.url) {
        const entry = { title: t.title, url: t.url };
        later = [entry, ...later.filter((x) => x.url !== t.url)];
        save("later");
        toast("В списке для чтения");
        if (v)
          call("reader", v.getWebContentsId())
            .then((article) => {
              if (
                article?.text &&
                later.includes(entry) &&
                t.view === v &&
                t.url === entry.url
              ) {
                entry.article = {
                  ...article,
                  text: article.text.slice(0, 240000),
                };
                save("later");
              }
            })
            .catch(() => {});
      }
      break;
    case "edit":
    case "addFav":
    case "bookmark":
      if (!t.url && a === "bookmark") return act("bookmarks", el);
      editTarget =
        a === "edit"
          ? bookmarks[k]
          : a === "addFav"
            ? { url: "", title: "", fav: true }
            : bookmarks.find((b) => b.url === t.url) || {
                url: t.url,
                title: t.title,
                fav: false,
              };
      return panel("edit", anchor);
    case "import": {
      try {
        const text = await call("import");
        if (text) {
          const count = importBookmarks(text);
          save("bookmarks");
          toast("Добавлено закладок: " + count);
          render();
        }
      } catch {
        toast("Не удалось прочитать HTML (максимум 16 МБ)");
      }
      break;
    }
    case "export":
      try {
        if (await call("export", exportBookmarks()))
          toast("Закладки сохранены");
      } catch {
        toast("Не удалось записать файл");
      }
      break;
    case "deleteBookmark":
      bookmarks = bookmarks.filter((x) => x !== editTarget);
      save("bookmarks");
      render();
      break;
    case "saveBookmark": {
      const input = $("url").value.trim(),
        url = parse(input);
      if (!input || !url || url === searchURL(input))
        return toast("Введите адрес сайта");
      const folder = $("bookFolder").value.trim().slice(0, 50);
      if (["Избранное", "Список для чтения"].includes(folder))
        return toast("Это имя уже занято. Укажите другое название папки");
      if (!bookmarks.includes(editTarget)) bookmarks.push(editTarget);
      Object.assign(editTarget, {
        title: $("name").value.trim() || host(url),
        url,
        fav: $("fav").checked,
        folder,
      });
      save("bookmarks");
      render();
      toast("Закладка сохранена");
      break;
    }
    case "remove":
      listFor().splice(Number(k), 1);
      save(type === "laterList" ? "later" : type);
      fillList();
      render();
      return;
    case "clearHistory":
      historyList = [];
      closed = [];
      save("history");
      render();
      fillList();
      return;
    case "revoke":
      await call("revoke").then(
        () => toast("Разрешения сброшены"),
        () => toast("Не удалось сбросить разрешения"),
      );
      return;
    case "confirmClear":
      updatePreviews(false);
      historyList = [];
      closed = [];
      stats = {};
      save("history");
      save("stats");
      await call("clear").then(
        () => toast("Данные сайтов и история очищены"),
        () => toast("Не все данные сайтов удалось удалить"),
      );
      render();
      break;
    case "file":
      return downloadPanel.act(k, val);
    case "find":
    case "findNext":
      if (!v) return;
      dismiss();
      if ($("find").hidden) {
        $("find").hidden = false;
        $("find").innerHTML =
          textField("query", "", "Найти на странице") +
          '<small id="count"></small>' +
          button("findPrev", "ChevronUp", "Предыдущее") +
          button("findNext", "ChevronDown", "Следующее") +
          button("endFind", "X", "Закрыть");
        $("query").oninput = () => find(true, false);
        $("query").onkeydown = (e) => {
          if (e.key === "Enter") find(!e.shiftKey);
        };
        lens($("find"));
      } else if (a === "findNext") return find();
      $("query").select();
      return;
    case "findPrev":
      find(false);
      break;
    case "endFind":
      closeFind();
      break;
    case "print":
      if (v) v.print().catch(() => {});
      break;
    case "dev":
      v?.openDevTools();
      break;
    case "plus":
    case "minus":
    case "reset":
      if (v) {
        const zoom =
          a === "reset"
            ? prefs.pageZoom / 100
            : Math.min(
                3,
                Math.max(
                  0.3,
                  Math.round(
                    (v.getZoomFactor() + (a === "plus" ? 0.1 : -0.1)) * 10,
                  ) / 10,
                ),
              );
        v.setZoomFactor(zoom);
        if (type === "page") {
          pop.querySelector("[data-do=reset]").textContent =
            Math.round(zoom * 100) + "%";
          return;
        }
        toast(Math.round(zoom * 100) + " %");
      }
      break;
    case "reader": {
      if (!$("reader").hidden) {
        $("reader").hidden = true;
        break;
      }
      if (!v) return;
      dismiss();
      const articleURL = t.url;
      const article = await call("reader", v.getWebContentsId()).catch(
        () => null,
      );
      if (t !== active || t.view !== v || t.url !== articleURL) return;
      if (!article?.text)
        return toast("Для этой страницы режим чтения недоступен");
      readArticle(article, t.url);
      break;
    }
  }
  dismiss();
}
document.addEventListener("pointerdown", (e) => {
  if (!$("find").hidden && !$("find").contains(e.target)) closeFind();
  if (
    !pop.contains(e.target) &&
    !$("field").contains(e.target) &&
    (!anchor?.button || anchor.button !== e.target.closest("button"))
  )
    dismiss();
});
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-do]");
  if (el && !el.disabled) act(el.dataset.do, el);
  else if (e.target.closest("[data-tab]")) act("selectTab", e.target);
});
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Enter" &&
    e.target.tagName === "INPUT" &&
    !e.isComposing &&
    e.target.closest("#popover") &&
    ["addGroup", "renameSpace", "addProfile", "edit"].includes(type)
  )
    act(type === "edit" ? "saveBookmark" : "create");
});
document.addEventListener("auxclick", (e) => {
  if (e.button !== 1) return;
  const el = e.target.closest("[data-tab]");
  if (el) act("x", el);
  else if (e.target.closest(".favorite[data-do=fav]"))
    addTab(
      bookmarks.filter((x) => x.fav)[
        Number(e.target.closest(".favorite").dataset.index)
      ].url,
      true,
    );
});
const point = (e) => ({
  left: e.clientX,
  top: e.clientY,
  bottom: e.clientY,
  x: e.clientX,
});
document.addEventListener("contextmenu", (e) => {
  const tab = e.target.closest("[data-tab]"),
    fav = e.target.closest("[data-do=fav]");
  if (
    tab ||
    (e.target.closest("#field") &&
      prefs.layout === "compact" &&
      e.target !== address)
  ) {
    selected = tab ? tabs.find((x) => x.id === +tab.dataset.tab) : active;
    panel("tabmenu", point(e));
  }
  if (fav) {
    editTarget = bookmarks.filter((x) => x.fav)[+fav.dataset.index];
    panel("edit", point(e));
  }
});
document.addEventListener("dragstart", (e) => {
  const tab = e.target.closest("[data-tab]");
  if (!tab) return;
  drag = +tab.dataset.tab;
  $("hover").hidden = true;
  tab.classList.add("dragging");
  e.dataTransfer.setData("text/plain", String(drag));
  e.dataTransfer.effectAllowed = "move";
});
document.addEventListener("dragover", (e) => {
  const candidate = e.target.closest("[data-tab]");
  if (drag && candidate) {
    e.preventDefault();
    for (const n of document.querySelectorAll(".target"))
      if (n !== candidate) n.classList.remove("target");
    if (+candidate.dataset.tab !== drag) candidate.classList.add("target");
  }
});
document.addEventListener("drop", (e) => {
  const node = e.target.closest("[data-tab]");
  if (!drag || !node) return;
  e.preventDefault();
  const i = tabs.findIndex((t) => t.id === drag),
    j = tabs.findIndex((t) => t.id === +node.dataset.tab);
  if (i !== j && i >= 0 && j >= 0) {
    const pinned = tabs[j].pinned;
    const [from] = tabs.splice(i, 1);
    setPinned(from, pinned);
    tabs.splice(j, 0, from);
    renderTabs();
    remember();
  }
  drag = null;
});
document.addEventListener("dragend", () => {
  drag = null;
  for (const n of document.querySelectorAll(".dragging,.target"))
    n.classList.remove("dragging", "target");
});
$("resize").onpointerdown = (e) => {
  const bar = e.currentTarget;
  bar.setPointerCapture(e.pointerId);
  body.classList.add("resizing");
  side.selectTab();
  renderTabs();
  bar.onpointermove = (ev) => {
    prefs.width = Math.max(84, Math.min(390, ev.clientX));
    body.style.setProperty("--rail", prefs.width + "px");
    body.classList.toggle("wide", prefs.width >= 144);
    fitWindow();
  };
  bar.onlostpointercapture = () => {
    body.classList.remove("resizing");
    bar.onpointermove = null;
    setSize(nearestSize(prefs.width));
  };
};
document.addEventListener("mouseover", (e) => {
  const tab = e.target.closest("[data-tab]");
  if (!tab || !prefs.hoverCards || tab.contains(e.relatedTarget)) return;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(async () => {
    const t = tabs.find((x) => x.id === +tab.dataset.tab);
    if (!t || !tab.matches(":hover") || drag || type || !prefs.hoverCards)
      return;
    if (t.ready && !t.preview && t === active) await rememberPreview(t);
    if (!tab.matches(":hover") || type || !prefs.hoverCards) return;
    const r = tab.getBoundingClientRect(),
      h = $("hover");
    h.innerHTML =
      (t.preview ? '<img src="' + t.preview + '">' : "") +
      "<strong>" +
      esc(t.title) +
      "</strong><small>" +
      esc(host(t.url)) +
      "</small>";
    h.hidden = false;
    h.style.left =
      Math.min(
        innerWidth - 260,
        prefs.layout === "vertical"
          ? $("list").getBoundingClientRect().right + 8
          : r.left,
      ) + "px";
    h.style.top =
      Math.min(
        innerHeight - h.offsetHeight - 10,
        prefs.layout === "vertical" ? r.top : r.bottom + 4,
      ) + "px";
  }, 390);
});
document.addEventListener("mouseout", (e) => {
  const tab = e.target.closest("[data-tab]");
  if (tab && !tab.contains(e.relatedTarget)) {
    $("hover").hidden = true;
    clearTimeout(hoverTimer);
  }
});
window.addEventListener("resize", () => {
  position();
  fitWindow();
});
function fitWindow() {
  const constrained =
    innerWidth < 1030 &&
    prefs.layout === "vertical" &&
    prefs.width > innerWidth - 650;
  body.classList.toggle("constrained", constrained);
}
for (const node of [$("row"), $("center")])
  node.addEventListener(
    "wheel",
    (e) => {
      if (
        node.scrollWidth > node.clientWidth &&
        Math.abs(e.deltaY) > Math.abs(e.deltaX)
      ) {
        node.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    },
    { passive: false },
  );
window.addEventListener("beforeunload", snapshot);
function events(a, ...args) {
  const [x, y] = args;
  if (a === "update") return updates.receive(x);
  if (a === "nativePanel") {
    body.classList.toggle("nativePanel", x);
    return;
  }
  if (a === "systemTheme") {
    env.systemDark = x;
    theme();
    return;
  }
  if (a === "activate") {
    const tab = tabs.find((t) => t.view?.id === x);
    if (tab && tab !== active) select(tab);
    return;
  }
  if (a === "external") return external(x);
  if (a === "clearPreviews") {
    for (const t of tabs) clearTimeout(t.previewTimer);
    updatePreviews(false);
    renderTabs();
    return;
  }
  if (["site", "siteClosed", "adopt", "dirty"].includes(a))
    return sites.event(a, x, y);
  if (a === "sync") {
    if (x === "bookmarks" || x === "later") side.invalidate();
    if (x === "bookmarks") bookmarks = y;
    if (x === "later") later = y;
    if (x === "history") historyList = y;
    if (x === "prefs") {
      const old = prefs;
      prefs = getPrefs(y);
      if (prefs.previews !== old.previews) updatePreviews();
      if (prefs.pageZoom !== old.pageZoom) applyZoom();
      if (type === "settings") preferences.refresh();
      remember();
    }
    if (x === "stats") stats = y;
    render();
  } else if (a === "profiles") {
    env.profiles = x;
    render();
  } else if (a === "open") addTab(x, y || prefs.newBackground);
  else if (a === "search") addTab(searchURL(x));
  else if (a === "video") {
    body.classList.toggle("video", x);
    edges.refresh();
    if (x) toast(host(active.url) + " • Esc — выйти из полноэкранного режима");
  } else if (a === "blocked") {
    stats[x] = (stats[x] || 0) + 1;
    clearTimeout(sleepTimer);
    sleepTimer = setTimeout(() => save("stats"), 500);
  } else if (a === "download") {
    downloadPanel.update(x, y);
  } else if (a === "downloadRemoved") {
    downloadPanel.remove(x);
  } else act(a);
}
function external(url) {
  if (!http(url)) return;
  if (!active.url) navigate(url);
  else addTab(url);
}
async function boot() {
  env = await call("init");
  const s = env.state;
  bookmarks = s.bookmarks ?? structuredClone(presets);
  historyList = s.history || [];
  later = s.later || [];
  stats = s.stats || {};
  prefs = getPrefs(s.prefs);
  const old = prefs.restore ? s.session : null;
  const restored = Array.isArray(old?.items)
    ? old.items.filter((t) => {
        if (!Number.isSafeInteger(t?.id)) return false;
        if (t.url === "") return true;
        const parsed = http(t.url) && URL.parse(t.url);
        return parsed && !parsed.username && !parsed.password;
      })
    : [];
  window.desktop.listen(events);
  spaces.restore(old, s.spaces);
  if (restored.length) {
    // Sessions saved before 2.4 know only the last visited address.
    for (const t of restored) {
      if (!t.pinned) {
        delete t.pinURL;
        continue;
      }
      if (t.pinURL === "") continue;
      const u = http(t.pinURL) && URL.parse(t.pinURL);
      if (!u || u.username || u.password) t.pinURL = t.url;
    }
    const homeIds = new Map();
    for (const t of restored)
      if (!groups.includes(t.group)) t.group = groups[0];
    for (const t of restored)
      if (!t.url && (!homeIds.has(t.group) || t.id === old.active))
        homeIds.set(t.group, t.id);
    tabs = restored
      .filter((t) => t.url || homeIds.get(t.group) === t.id)
      .map((t) => ({
        ...t,
        group: groups.includes(t.group) ? t.group : groups[0],
        preview: env.cached[t.id] || null,
        restoring: !!env.cached[t.id],
        visited: Date.now(),
      }));
    seq = Math.max(...tabs.map((t) => t.id));
    select(tabs.find((t) => t.id === old.active) || tabs[0]);
    if (env.initial) external(env.initial);
  } else addTab(env.initial || "");
  delete env.cached;
  call("ready");

  setInterval(() => {
    if (!prefs.sleep) return;
    for (const t of tabs)
      if (
        t.ready &&
        http(t.url) &&
        t !== active &&
        !t.sound &&
        (!t.pinned || prefs.sleepPinned) &&
        Date.now() - t.visited > prefs.sleep * 60000
      ) {
        release(t);
      }
  }, 60000);
}
window.addEventListener("DOMContentLoaded", boot);
