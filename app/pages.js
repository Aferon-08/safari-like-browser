// This bridge contains no JavaScript evaluation or generic Electron IPC.
const sites = (() => {
  const handles = new Map();
  let lastLayout = "";
  // Only the parent browser window can register native title-bar regions.
  // Measure the gaps, leaving the controls, tab strip and splitter untouched.
  const header = document.querySelector("main > header");
  function titleBar() {
    if (
      !pop.hidden ||
      !$("overview").hidden ||
      body.classList.contains("resizing")
    )
      return [];
    const h = header.getBoundingClientRect();
    if (!h.height) return [];
    const lights = $("lights").getBoundingClientRect();
    const boxes = [...header.querySelectorAll("#left > *, #center, #right > *")]
      .map((node) => node.getBoundingClientRect())
      .filter((box) => box.width && box.height)
      .sort((a, b) => a.left - b.left);
    const regions = [];
    function add(left, top, right, bottom) {
      const x = Math.ceil(left),
        y = Math.ceil(top);
      const w = Math.floor(right) - x,
        height = Math.floor(bottom) - y;
      if (w > 2 && height > 1) regions.push([x, y, w, height]);
    }
    const start = Math.max(h.left + 5, lights.right + 5);
    const end = h.right - 5;
    const top = Math.min(h.bottom, ...boxes.map((b) => b.top)) - 1;
    const bottom = Math.max(h.top, ...boxes.map((b) => b.bottom)) + 1;
    add(
      lights.right + 5,
      4,
      h.left - 5,
      $("sideHead").getBoundingClientRect().top,
    );
    add(start, 4, end, top);
    add(start, bottom, end, h.bottom);
    let left = start;
    for (const box of boxes) {
      add(left, top, box.left - 1, bottom);
      left = Math.max(left, box.right + 1);
    }
    add(left, top, end, bottom);
    return regions;
  }
  function layout() {
    const id = active?.view?.id;
    const show =
      id && !active.error && $("reader").hidden && $("overview").hidden;
    const r = stage.getBoundingClientRect();
    const menu = menuOrigin();
    const rect = {
      titleBar: titleBar(),
      menuX: menu?.x,
      menuY: menu?.y,
      panelTop: menu?.top,
      x: Math.round(r.left),
      y: Math.round(r.top),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
    const overlay =
      !pop.hidden ||
      !!document.querySelector(".exitMenu.retract") ||
      !$("hover").hidden ||
      !$("find").hidden ||
      body.classList.contains("resizing");
    const state = [show ? id : null, rect, overlay];
    const key = JSON.stringify(state);
    if (lastLayout !== key) {
      lastLayout = key;
      call("layout", ...state);
      if (!pop.hidden || !$("find").hidden) call("focusUI");
    }
  }
  const observe = new MutationObserver(layout);
  for (const el of [
    pop,
    $("reader"),
    $("overview"),
    $("hover"),
    $("error"),
    $("find"),
  ])
    observe.observe(el, { attributeFilter: ["hidden"] });
  observe.observe(body, { attributeFilter: ["class"] });
  const resize = new ResizeObserver(layout);
  for (const el of [stage, header, $("center"), $("left"), $("right")])
    resize.observe(el);
  for (const el of [$("left"), $("right")])
    observe.observe(el, { childList: true });
  class Page {
    constructor(tab, adopted) {
      this.tab = tab;
      this.url = tab.url;
      this.title = tab.title;
      this.zoom = 1;
      this.listeners = new Map();
      this.isConnected = true;
      if (adopted) this.connect(adopted);
    }
    connect(id) {
      if (!this.isConnected) return call("pageCommand", id, ["remove"]);
      this.id = id;
      handles.set(id, this);
    }
    async start() {
      const id = await call("createPage");
      this.connect(id);
      if (!this.isConnected) return;
      layout();
      await this.loadURL(this.url);
    }
    addEventListener(name, fn) {
      this.listeners.set(name, fn);
    }
    get clientWidth() {
      return stage.clientWidth;
    }
    get clientHeight() {
      return stage.clientHeight;
    }
    getWebContentsId() {
      return this.id;
    }
    getURL() {
      return this.url;
    }
    getTitle() {
      return this.title;
    }
    canGoBack() {
      return this.back;
    }
    canGoForward() {
      return this.forward;
    }
    getZoomFactor() {
      return this.zoom;
    }
    setZoomFactor(v) {
      this.zoom = v;
      this.run("setZoomFactor", v);
    }
    remove() {
      this.isConnected = false;
      if (this.id) {
        handles.delete(this.id);
        this.run("remove");
      }
    }
    run(...args) {
      return call("pageCommand", this.id, args);
    }
  }
  for (const name of [
    "send",
    "loadURL",
    "goBack",
    "goForward",
    "setAudioMuted",
    "stop",
    "focus",
    "reload",
    "reloadIgnoringCache",
    "print",
    "openDevTools",
    "findInPage",
    "stopFindInPage",
  ])
    Page.prototype[name] = function (...args) {
      return this.run(name, ...args);
    };
  function event(action, id, details) {
    if (action === "adopt") {
      const opener = handles.get(id.opener);
      if (!opener && !active) return call("pageCommand", id.id, ["remove"]);
      const target = opener?.tab.group || group;
      addTab(id.url, id.background || target !== group, {
        group: target,
        adopted: id.id,
        returnTo: opener?.tab.id,
      });
      return;
    }
    const handle = handles.get(id);
    if (!handle) return;
    if (action === "siteClosed") return closeTab(handle.tab, false);
    if (action === "dirty") {
      if (handle.tab === active) edges.request();
      return;
    }
    const { name, props, ...info } = details;
    Object.assign(handle, info);
    handle.listeners.get(name)?.(props);
  }
  return { Page, event, layout };
})();
