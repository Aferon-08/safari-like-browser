ChromeUtils.importESModule("chrome://browser/content/lume/preview.sys.mjs");
// One transient Gecko tab per window. It is never added to Lume's session
// until expansion. The visible document keeps its real browsing context.
function createLumePeek({
  pane,
  html,
  valid,
  guarded,
  adopt,
  applyScheme,
  source,
  prefs,
  log,
}) {
  const box = document.getElementById("tabbrowser-tabbox");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const motion = (el, frames, duration, easing = "cubic-bezier(.2,.8,.2,1)") =>
    el.animate(frames, {
      duration: reduced.matches ? 0 : duration,
      easing,
      fill: "both",
    });
  const path = {
    close: "M6 6l12 12M18 6 6 18",
    expand: "M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5",
    back: "M15 5l-7 7 7 7",
    next: "M9 5l7 7-7 7",
    reload: "M20 11a8 8 0 1 0-2 6M20 5v6h-6",
  };
  let current;
  function part(tag, parent, cl) {
    const node = html(tag);
    node.className = cl;
    parent.appendChild(node);
    return node;
  }
  function control(parent, icon, title, click) {
    const button = part("button", parent, "lp-" + icon);
    button.title = title;
    button.setAttribute("aria-label", title);
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg"),
      line = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    line.setAttribute("d", path[icon]);
    svg.appendChild(line);
    button.appendChild(svg);
    button.addEventListener("click", click);
    return button;
  }
  // Capture only the original viewport. Never send pixels to the preview,
  // the UI frame, or the on-disk thumbnail store.
  async function backdrop(s, b) {
    if (new URL(b.currentURI.spec).hostname === "accounts.google.com") return;
    const global = b.browsingContext.currentWindowGlobal;
    const shot = await b.drawSnapshot(
      0,
      0,
      0,
      0,
      Math.min(1, 740 / b.clientWidth) * (b.fullZoom || 1),
      "white",
      true,
    );
    if (!shot) return;
    try {
      if (current !== s || global !== b.browsingContext?.currentWindowGlobal)
        return;
      s.canvas.width = shot.width;
      s.canvas.height = shot.height;
      s.canvas.getContext("2d").drawImage(shot, 0, 0);
    } finally {
      shot.close();
    }
  }
  function origin(s) {
    const { x, y, width, height } = s.rect;
    const r = s.frame.getBoundingClientRect(),
      p = pane.getBoundingClientRect();
    const cx = Math.max(0, Math.min(p.width, (x + width / 2) * s.zoom)),
      cy = Math.max(0, Math.min(p.height, (y + height / 2) * s.zoom));
    const dx = cx - p.width / 2,
      dy = cy - p.height / 2;
    return (
      "translate(" +
      dx +
      "px," +
      dy +
      "px) scale(" +
      Math.max(0.035, Math.min(0.85, (width * s.zoom) / r.width)) +
      "," +
      Math.max(0.024, Math.min(0.8, (height * s.zoom) / r.height)) +
      ")"
    );
  }
  function location(b) {
    const s = current;
    if (!s || b !== s.browser) return;
    const url = b.currentURI.spec;
    const shown = url === "about:blank" && !s.loaded ? s.url : url;
    const u = URL.parse(shown);
    s.label.textContent = u?.host || "Страница";
    s.label.title = shown;
    s.label.classList.toggle("lp-insecure", u?.protocol === "http:");
    s.back.disabled = !b.canGoBack;
    s.next.disabled = !b.canGoForward;
    applyScheme(b, shown);
    // A slow subresource must not hide an otherwise interactive document.
    if (!s.loaded && url !== "about:blank" && !s.watchdog)
      s.watchdog = setTimeout(() => loaded(b), 850);
  }
  function loaded(b) {
    const s = current;
    if (!s || s.browser !== b || s.ending) return;
    location(b);
    if (s.loaded || b.currentURI.spec === "about:blank") return;
    s.loaded = true;
    reveal(s);
  }
  function reveal(s) {
    if (s !== current || !s.open || !s.loaded || s.ending || s.revealed) return;
    s.revealed = true;
    pane.setAttribute("lume-visible", "true");
    s.frame.classList.remove("lp-loading");
    box.style.removeProperty("opacity");
    s.fade = motion(box, [{ opacity: 0 }, { opacity: 1 }], 235);
    s.fade.onfinish = () => {
      if (current === s && !s.ending) {
        s.fade.cancel();
        if (!s.bar.contains(document.activeElement)) s.browser.focus();
      }
    };
  }
  function finish(promote = false) {
    const s = current;
    if (!s) return;
    current = null;
    clearTimeout(s.watchdog);
    pane.removeAttribute("lume-visible");
    const { tab, parent } = s;
    if (
      !promote &&
      !parent.closing &&
      parent.isConnected &&
      gBrowser.selectedTab === tab
    )
      guarded(() => (gBrowser.selectedTab = parent));
    s.fade?.cancel();
    s.zoomOut?.cancel();
    box.style.removeProperty("opacity");
    pane.removeAttribute("lume-peek");
    pane.removeAttribute("lume-opening");
    s.layer.remove();
    if (promote && tab.isConnected && !tab.closing) {
      adopt(tab, false);
      s.browser.focus();
    } else {
      if (tab.isConnected && !tab.closing)
        guarded(() =>
          gBrowser.removeTab(tab, { animate: false, skipSessionStore: true }),
        );
      if (gBrowser.selectedTab === parent) parent.linkedBrowser?.focus();
    }
  }
  function end(promote = false) {
    const s = current;
    if (!s || s.ending) return;
    s.ending = true;
    if (promote && gBrowser.selectedTab !== s.tab)
      guarded(() => (gBrowser.selectedTab = s.tab));
    if (reduced.matches) return finish(promote);
    const ms = promote ? 385 : 390;
    const frame = s.frame;
    const easing = promote
      ? "cubic-bezier(.18,.78,.18,1)"
      : "cubic-bezier(.48,.04,.56,1)";
    const start = getComputedStyle(frame).transform;
    s.enter?.cancel();
    motion(s.shade, [{ opacity: 1 }, { opacity: 0 }], ms, easing);
    motion(s.bar, [{ opacity: 1 }, { opacity: 0 }], 125);
    s.frame.classList.remove("lp-loading");
    const opening = frame.getBoundingClientRect(),
      area = pane.getBoundingClientRect();
    const size =
      "scale(" +
      area.width / opening.width +
      "," +
      area.height / opening.height +
      ")";
    if (promote && s.revealed) {
      const r = box.getBoundingClientRect();
      const scale =
        "translateY(" +
        (area.top - r.top + (area.height - r.height) / 2) +
        "px) scale(" +
        area.width / r.width +
        "," +
        area.height / r.height +
        ")";
      s.zoomOut = motion(
        box,
        [{ transform: "none" }, { transform: scale, borderRadius: "0px" }],
        ms,
        easing,
      );
    } else if (s.revealed) {
      const pivot = "50% calc(50% - 23px)";
      s.zoomOut = motion(
        box,
        [
          {
            opacity: getComputedStyle(box).opacity,
            transformOrigin: pivot,
            transform: "none",
          },
          { opacity: 0, offset: 0.61 },
          { opacity: 0, transformOrigin: pivot, transform: origin(s) },
        ],
        ms,
        easing,
      );
    }
    const exit = motion(
      frame,
      [
        { transform: start, opacity: 1 },
        { opacity: 1, offset: 0.7 },
        {
          transform: promote ? size : origin(s),
          borderRadius: promote ? "0px" : "34px",
          opacity: promote ? 1 : 0,
        },
      ],
      ms,
      easing,
    );
    exit.onfinish = () => {
      if (current === s) finish(promote);
    };
  }
  function open(b, url, rect, params) {
    const parent = source();
    if (
      !parent ||
      parent !== gBrowser.selectedTab ||
      parent.linkedBrowser !== b ||
      current ||
      !valid(url) ||
      !valid(b.currentURI.spec) ||
      document.documentElement.hasAttribute("inDOMFullscreen") ||
      ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
      (!rect.manual && (prefs().linkPreview === false || prefs().newBackground))
    )
      return false;
    const tab = guarded(() =>
      gBrowser.addWebTab(url, {
        ...params,
        allowInheritPrincipal: false,
        inBackground: true,
        skipAnimation: true,
        skipBackgroundNotify: true,
      }),
    );
    const browser = tab.linkedBrowser;
    if (prefs().muteNew && !tab.muted) tab.toggleMuteAudio();
    const layer = part("div", pane, "lp-layer");
    const canvas = part("canvas", layer, "lp-background");
    const shade = part("div", layer, "lp-shade");
    const frame = part("section", layer, "lp-frame lp-loading");
    const bar = part("div", frame, "lp-bar");
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Предпросмотр ссылки");
    const s = (current = {
      parent,
      tab,
      browser,
      url,
      rect,
      layer,
      canvas,
      shade,
      frame,
      bar,
      zoom: b.fullZoom || 1,
    });
    s.back = control(bar, "back", "Назад", () => browser.goBack());
    s.next = control(bar, "next", "Вперёд", () => browser.goForward());
    control(bar, "reload", "Обновить", () => browser.reload());
    s.label = part("bdi", bar, "lp-host");
    control(bar, "expand", "Развернуть во вкладку (Ctrl+Enter)", () =>
      end(true),
    );
    control(bar, "close", "Закрыть предпросмотр (Esc)", () => end());
    shade.addEventListener("click", () => end());
    location(browser);
    // Paint the morph above the original live tab immediately. Only swap
    // the underlying tab once we have a frame to cover its first paint.
    pane.setAttribute("lume-opening", "true");
    motion(shade, [{ opacity: 0 }, { opacity: 1 }], 380);
    s.enter = motion(
      frame,
      [
        { opacity: 0.54, transform: origin(s), borderRadius: "38px" },
        {
          opacity: 1,
          offset: 0.85,
          transform: "scale(1.006)",
          borderRadius: "21px",
        },
        { opacity: 1, transform: "none", borderRadius: "22px" },
      ],
      485,
      "cubic-bezier(.33,.08,.14,1)",
    );
    motion(
      bar,
      [{ opacity: 0 }, { opacity: 0, offset: 0.48 }, { opacity: 1 }],
      435,
    );
    const snap = backdrop(s, b).catch(log);
    Promise.all([
      s.enter.finished,
      Promise.race([snap, new Promise((r) => setTimeout(r, 640))]),
    ])
      .then(() => {
        if (current !== s || s.ending) return;
        if (parent !== gBrowser.selectedTab) return finish();
        pane.setAttribute("lume-peek", "true");
        pane.removeAttribute("lume-opening");
        box.style.opacity = "0";
        guarded(() => (gBrowser.selectedTab = tab));
        s.open = true;
        if (
          browser.currentURI.spec !== "about:blank" &&
          !browser.webProgress.isLoadingDocument
        )
          loaded(browser);
        requestAnimationFrame(() => requestAnimationFrame(() => reveal(s)));
      })
      .catch((e) => {
        if (e.name !== "AbortError") {
          log(e);
          if (current === s) finish();
        }
      });
    return true;
  }
  function key(e) {
    if (!current) return false;
    const b = current.browser;
    const k = e.code;
    if (k === "Escape" || (e.ctrlKey && k === "KeyW")) end();
    else if (e.ctrlKey && k === "Enter") end(true);
    else if (k === "F5" || (e.ctrlKey && k === "KeyR")) b.reload();
    else if (e.altKey && k === "ArrowLeft") b.goBack();
    else if (e.altKey && k === "ArrowRight") b.goForward();
    else return false;
    return true;
  }
  return {
    open,
    location,
    loaded,
    finish,
    key,
    owns: (tab) => !!current && tab === current.tab,
    get active() {
      return !!current;
    },
    closing(tab) {
      if (current?.tab === tab) finish();
      else if (current?.parent === tab) finish(true);
    },
  };
}
