// This bridge contains no JavaScript evaluation or generic Electron IPC.
const sites = (() => {
  const handles = new Map();
  let lastLayout = "";
  function layout() {
    const id = active?.view?.id;
    const show =
      id && !active.error && $("reader").hidden && $("overview").hidden;
    const r = stage.getBoundingClientRect();
    const field = $("field").getBoundingClientRect();
    const rect = {
      fieldRight: Math.round(field.right),
      fieldBottom: Math.round(field.bottom),
      x: Math.round(r.left),
      y: Math.round(r.top),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
    const overlay =
      !pop.hidden ||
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
  new ResizeObserver(layout).observe(stage);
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
