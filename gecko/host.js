// This script is part of Firefox's browser.xhtml, never a website's DOM.
(() => {
  const base = "chrome://browser/content/lume/";
  const version = "@LUME_VERSION@";
  const valid = (url) => {
    if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return false;
    const u = URL.parse(url);
    return !!u && !u.username && !u.password;
  };
  const html = (tag) =>
    document.createElementNS("http://www.w3.org/1999/xhtml", tag);
  const log = (e) => console.error("Lume", String(e), e?.stack || "");
  // Prevent a flash of the stock toolbars while Gecko initializes. The
  // fallback keeps the window usable if the packaged UI fails to start.
  const startup = html("style");
  startup.textContent = `
    #navigator-toolbox, #browser {opacity:0!important; pointer-events:none!important}
    :root {background-color:Canvas!important}
  `;
  document.head.appendChild(startup);
  const fallback = setTimeout(() => startup.remove(), 30000);
  Services.obs.addObserver(function start(win) {
    if (win !== window) return;
    Services.obs.removeObserver(start, "browser-delayed-startup-finished");
    const frame = html("iframe");
    frame.id = "lume-shell";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("title", "Lume");
    frame.src = base + "index.html";
    frame.style.cssText =
      "position:fixed;inset:0;width:100%;height:100%;border:none;z-index:4;";
    document.body.appendChild(frame);
    // Only this packaged, sandboxed UI gets the other end of the channel.
    // Wait for its deferred scripts, not an untrusted message from a page.
    const timer = setInterval(() => {
      const doc = frame.contentDocument;
      if (
        doc?.readyState !== "complete" ||
        doc.documentURI !== frame.src ||
        !doc.nodePrincipal.isNullPrincipal
      )
        return;
      clearInterval(timer);
      const { port1, port2 } = new MessageChannel();
      startWindow(frame, port1);
      frame.contentWindow.postMessage("Lume", "*", [port2]);
    }, 15);
    window.addEventListener("unload", () => clearInterval(timer), {
      once: true,
    });
  }, "browser-delayed-startup-finished");
  function startWindow(shell, port) {
    let live = true,
      ready = false,
      serial = 0,
      mutating = 0,
      shown = null,
      overlay = false;
    const privateMode = PrivateBrowsingUtils.isWindowPrivate(window);
    if (AppConstants.platform === "win") {
      // Make the taskbar and Alt+Tab use the same icon as the shortcut,
      // even when Gecko assigns a special icon to private windows.
      try {
        const exe = Services.dirsvc.get("XREExeF", Ci.nsIFile);
        Cc["@mozilla.org/windows-ui-utils;1"]
          .getService(Ci.nsIWindowsUIUtils)
          .setWindowIconFromExe(window, exe.path, 0);
      } catch (e) {
        log(e);
      }
    }
    const send = (...event) => {
      if (event[0] === "sync" && event[1] === "prefs") panelTheme(event[2]);
      if (live) port.postMessage({ event });
    };
    const { allOptions, setOption, internalPage } = ChromeUtils.importESModule(
      base + "options.sys.mjs",
    );
    const tabs = new Map(),
      ids = new WeakMap();
    const pane = document.getElementById("browser");
    const style = html("style");
    // Keep Firefox's security prompts, dialogs, content menus and permission
    // anchors in the original browser window. Only replace the visual chrome.
    style.textContent = `
   #navigator-toolbox {position:fixed!important;inset:0 0 auto 0!important;opacity:0!important;pointer-events:none!important;z-index:0!important}
   #TabsToolbar,#toolbar-menubar,#PersonalToolbar,#sidebar-main,#sidebar-box,#sidebar-splitter,#vertical-tabs {visibility:collapse!important;min-height:0!important;height:0!important}
   #browser {position:fixed!important;min-width:0!important;min-height:0!important;right:0;bottom:0;}
   .lume-grip {position:fixed;z-index:6;-moz-window-dragging:drag;user-select:none}
   :root:is([inDOMFullscreen],[inFullscreen]) .lume-grip {display:none!important}
   :root[inDOMFullscreen] #lume-shell { display:none!important }
   :root[inDOMFullscreen] #browser {inset:0!important;width:auto!important;height:auto!important;visibility:visible!important}
   :root {min-width:760px!important;min-height:490px!important}
   `;
    const attach = (tab) => {
      const id = ++serial;
      tabs.set(id, tab);
      applyScheme(tab.linkedBrowser);
      ids.set(tab, id);
      return id;
    };
    const tabId = (b) => ids.get(gBrowser.getTabForBrowser(b));
    const spec = (b) => b?.currentURI?.spec || "about:blank";
    const initialTab = gBrowser.selectedTab;
    const isHome = (t) =>
      [
        "about:blank",
        "about:newtab",
        "about:home",
        "about:privatebrowsing",
      ].includes(spec(t.linkedBrowser));
    let home = [...gBrowser.tabs].find(isHome) || null;
    function guarded(fn) {
      mutating++;
      try {
        return fn();
      } finally {
        mutating--;
      }
    }
    function blank() {
      return guarded(() =>
        gBrowser.addWebTab("about:blank", {
          inBackground: true,
          skipAnimation: true,
        }),
      );
    }
    const anchor = html("div");
    anchor.id = "lume-panel-anchor";
    anchor.setAttribute("aria-hidden", "true");
    anchor.style.cssText =
      "position:fixed;width:1px;height:1px;pointer-events:none";
    document.body.appendChild(anchor);
    let source;
    // Keep the original permission notification, principal, delays, focus
    // and event handlers. Only replace its otherwise hidden URL-bar anchor.
    const notification = document.getElementById("notification-popup");
    if (notification) {
      const open = notification.openPopup;
      notification.openPopup = function (original, options, ...args) {
        if (!source || document.documentElement.hasAttribute("inDOMFullscreen"))
          return open.call(this, original, options, ...args);
        const placement = "bottomright topright";
        return open.call(
          this,
          anchor,
          options && typeof options === "object"
            ? { ...options, position: placement }
            : placement,
          ...args,
        );
      };
    }
    const anchored = (panel) =>
      panel === notification || panel.id === "full-page-translations-panel";
    window.addEventListener(
      "popupshowing",
      ({ target }) => {
        if (!anchored(target) || !source) return;
        send("nativePanel", true);
        target.setAttribute("animate", "false");
        target.ensureInitialized();
        const root = document.documentElement;
        LumeLiquid.open(target.panelContent, source, {
          dark: root.getAttribute("lume-theme") === "dark",
          glow: root.hasAttribute("lume-glow"),
          glass: root.hasAttribute("lume-glass"),
          native: true,
        });
      },
      true,
    );
    window.addEventListener("popuphiding", ({ target }) => {
      if (anchored(target)) {
        LumeLiquid.cancel();
        send("nativePanel", false);
      }
    });
    // Native caption hit testing preserves snapping and maximized-window drags.
    const grips = [];
    function updateTitleBar(regions) {
      let used = 0;
      for (const region of regions.slice(0, 16)) {
        if (
          !Array.isArray(region) ||
          region.length !== 4 ||
          !region.every(Number.isInteger)
        )
          continue;
        const [x, y, w, h] = region;
        if (
          x < 0 ||
          y < 0 ||
          w <= 0 ||
          h <= 0 ||
          x + w > window.innerWidth ||
          y + h > 64
        )
          continue;
        if (!grips[used]) {
          const grip = html("div");
          grip.className = "lume-grip";
          grip.setAttribute("aria-hidden", "true");
          grips.push(document.body.appendChild(grip));
        }
        grips[used++].style.cssText =
          `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
      }
      while (grips.length > used) grips.pop().remove();
    }
    function layout(id, rect, onTop) {
      updateTitleBar(rect.titleBar);
      if ([rect.menuX, rect.menuY, rect.panelTop].every(Number.isFinite)) {
        source = { x: rect.menuX, y: rect.menuY };
        anchor.style.left = Math.min(innerWidth - 11, source.x + 17) + "px";
        anchor.style.top = rect.panelTop - 1 + "px";
      } else source = null;
      if (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite))
        return;
      const tab = tabs.get(id);
      if (peek.active && (onTop || tab !== shown)) peek.finish();
      overlay = onTop;
      shown = tab || null;
      if (tab && !tab.closing) {
        if (!peek.active && gBrowser.selectedTab !== tab)
          guarded(() => (gBrowser.selectedTab = tab));
      } else {
        if (!home || home.closing || !home.isConnected) home = blank();
        if (gBrowser.selectedTab !== home)
          guarded(() => (gBrowser.selectedTab = home));
      }
      Object.assign(pane.style, {
        left: rect.x + "px",
        top: rect.y + "px",
        width: rect.width + "px",
        height: rect.height + "px",
        visibility: tab ? "visible" : "hidden",
        zIndex: onTop ? "2" : "5",
      });
    }
    function emit(tab, name, props = {}) {
      const b = tab?.linkedBrowser,
        id = ids.get(tab);
      if (!b || !id || !tabs.has(id)) return;
      const url = spec(b);
      send("site", id, {
        name,
        props,
        url,
        title: b.contentTitle || tab.label || "",
        back: b.canGoBack,
        forward: b.canGoForward,
        zoom: b.fullZoom || 1,
      });
    }
    function adopt(tab, background) {
      if (!tab?.linkedBrowser || tab === home || ids.has(tab) || tab.closing)
        return;
      const opener = ids.get(shown) || ids.get(tab.openerTab);
      const id = attach(tab);
      send("adopt", { id, opener, url: spec(tab.linkedBrowser), background });
      if (!tab.hasAttribute("busy")) {
        emit(tab, "dom-ready");
        emit(tab, "did-stop-loading");
      }
    }
    const peek = createLumePeek({
      pane,
      html,
      valid,
      guarded,
      adopt,
      applyScheme,
      log,
      source: () => (ready && !overlay ? shown : null),
      prefs: () => appearance,
    });
    window.lumePreviewLink = peek.open;
    gBrowser.tabContainer.addEventListener("TabOpen", (e) => {
      const tab = e.target;
      if (mutating || !ready) return;
      // Firefox owns the target browsing context, including its opener,
      // redirects, COOP isolation, POST body and login callback.
      setTimeout(() => {
        if (!tab.isConnected || tab.closing) return;
        if (store.state.prefs?.popupPolicy === "block" && tab.openerTab) {
          gBrowser.removeTab(tab, { animate: false });
          return;
        }
        adopt(
          tab,
          tab !== gBrowser.selectedTab || !!store.state.prefs?.newBackground,
        );
      });
    });
    gBrowser.tabContainer.addEventListener("TabSelect", (e) => {
      const tab = e.target;
      if (mutating || !ready || peek.owns(tab)) return;
      if (peek.active) peek.finish();
      if (tab === shown || tab === home) return;
      setTimeout(() => {
        if (
          !live ||
          tab !== gBrowser.selectedTab ||
          tab === home ||
          tab === shown ||
          tab.closing
        )
          return;
        if (!ids.has(tab)) adopt(tab, false);
        else send("activate", ids.get(tab));
      }, 0);
    });
    gBrowser.tabContainer.addEventListener("TabClose", (e) => {
      const tab = e.target,
        id = ids.get(tab);
      peek.closing(tab);
      if (tab === home) home = null;
      if (!tabs.delete(id)) return;
      ids.delete(tab);
      if (tab === shown) shown = null;
      send("siteClosed", id);
    });
    gBrowser.tabContainer.addEventListener("TabAttrModified", (e) => {
      const t = e.target,
        b = t.linkedBrowser,
        changes = e.detail.changed;
      if (!b || !ids.has(t)) return;
      if (changes.includes("label"))
        emit(t, "page-title-updated", {
          title: b.contentTitle || t.label || "",
        });
      if (changes.includes("soundplaying"))
        emit(t, t.soundPlaying ? "media-started-playing" : "media-paused");
      if (changes.includes("image") && t.image)
        emit(t, "page-favicon-updated", { favicons: [t.image] });
    });
    const W = Ci.nsIWebProgressListener;
    const blockedOnPage = new WeakSet();
    const progress = {
      onContentBlockingEvent(b, p, _r, flags) {
        if (
          !p.isTopLevel ||
          !(flags & W.STATE_BLOCKED_TRACKING_CONTENT) ||
          blockedOnPage.has(b) ||
          !tabId(b) ||
          !valid(spec(b))
        )
          return;
        blockedOnPage.add(b);
        send("blocked", new URL(spec(b)).hostname);
      },
      onLocationChange(b, p, _r, uri, flags) {
        if (!p?.isTopLevel || !uri) return;
        peek.location(b);
        if (ready && home?.linkedBrowser === b && valid(uri.spec)) {
          const newTab = home;
          home = null;
          adopt(newTab, false);
        }
        const tab = tabs.get(tabId(b));
        if (!tab) return;
        applyScheme(b, uri.spec);
        const inplace = flags & W.LOCATION_CHANGE_SAME_DOCUMENT;
        if (!inplace) blockedOnPage.delete(b);
        emit(tab, inplace ? "did-navigate-in-page" : "did-navigate", {
          url: uri.spec,
          isMainFrame: true,
        });
        if (!inplace) emit(tab, "dom-ready");
        if (!p.isLoadingDocument) emit(tab, "did-stop-loading");
      },
      onStateChange(b, p, req, flags) {
        if (!p?.isTopLevel || !(flags & W.STATE_IS_NETWORK)) return;
        if (flags & W.STATE_STOP) peek.loaded(b);
        const tab = tabs.get(tabId(b));
        if (!tab) return;
        if (flags & W.STATE_START) {
          emit(tab, "did-start-navigation", {
            url: spec(b),
            isMainFrame: true,
            isInPlace: false,
          });
          emit(tab, "did-start-loading");
        }
        if (flags & W.STATE_STOP) {
          emit(tab, "dom-ready");
          emit(tab, "did-stop-loading");
        }
      },
    };
    gBrowser.addTabsProgressListener(progress);
    let edgeTimer,
      sampleUntil = 0;
    function dirty() {
      const id = ids.get(shown);
      if (id && !document.hidden && !overlay) send("dirty", id);
    }
    // Keep sampling through inertial scrolling. Coalesce wheel events and
    // let the renderer discard stale frames when focus changes mid-capture.
    function edgeBurst() {
      if (!shown || overlay || document.hidden || peek.active) return;
      sampleUntil = performance.now() + 360;
      if (edgeTimer) return;
      function tick() {
        dirty();
        edgeTimer = performance.now() < sampleUntil ? setTimeout(tick, 40) : 0;
      }
      tick();
    }
    for (const name of [
      "wheel",
      "scroll",
      "keyup",
      "mouseup",
      "touchend",
      "resize",
    ])
      window.addEventListener(name, edgeBurst, {
        capture: true,
        passive: true,
      });
    const settle = setInterval(() => {
      if (shown && document.hasFocus()) dirty();
    }, 900);
    async function capture(tab, edges) {
      const b = tab?.linkedBrowser;
      if (
        !b ||
        !valid(spec(b)) ||
        !b.browsingContext?.currentWindowGlobal ||
        new URL(spec(b)).hostname === "accounts.google.com"
      )
        return;
      const url = spec(b);
      const source = b.browsingContext.currentWindowGlobal;
      const w = b.clientWidth,
        h = b.clientHeight;
      if (w < 4 || h < 4) return;
      // Explicit rectangles in Gecko are document-relative. Full viewport
      // includes APZ scrolling, sticky headers and nested scrolling surfaces.
      // Both strips must come from the same frame.
      const scale = Math.min(1, (edges ? 196 : 380) / w) * (b.fullZoom || 1);
      const shot = await b.drawSnapshot(0, 0, 0, 0, scale, "white", true);
      if (!shot) return;
      try {
        if (
          tab.linkedBrowser !== b ||
          source !== b.browsingContext?.currentWindowGlobal ||
          spec(b) !== url ||
          (edges && shown !== tab)
        )
          return;
        function image(cw, ch, dw, dh) {
          const canvas = html("canvas");
          canvas.width = dw;
          canvas.height = dh;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(shot, 0, 0, cw, ch, 0, 0, dw, dh);
          return edges
            ? ctx.getImageData(0, 0, dw, dh).data
            : canvas.toDataURL("image/jpeg", 0.74);
        }
        const { width, height } = shot;
        if (!edges)
          return image(
            width,
            height,
            380,
            Math.min(620, Math.round((380 * height) / width)),
          );
        return [
          image(width, Math.min(height, Math.max(1, (55 * height) / h)), 80, 5),
          edges[2]
            ? image(
                Math.min(width, Math.max(1, (115 * width) / w)),
                height,
                9,
                80,
              )
            : null,
        ];
      } finally {
        shot.close();
      }
    }
    function command(id, cmd, arg, options) {
      const t = tabs.get(id),
        b = t?.linkedBrowser;
      if (!b) return;
      switch (cmd) {
        case "loadURL":
          if (valid(arg)) {
            applyScheme(b, arg);
            b.loadURI(Services.io.newURI(arg), {
              triggeringPrincipal:
                Services.scriptSecurityManager.createNullPrincipal({}),
            });
          }
          break;
        case "remove":
          tabs.delete(id);
          ids.delete(t);
          if (shown === t) shown = null;
          guarded(() => {
            if (!home && gBrowser.tabs.length === 1) home = blank();
            gBrowser.removeTab(t, { animate: false, skipSessionStore: true });
          });
          break;
        case "focus":
          if (t === shown && !overlay) b.focus();
          break;
        case "stop":
          b.stop();
          break;
        case "goBack":
          if (b.canGoBack) b.goBack();
          break;
        case "goForward":
          if (b.canGoForward) b.goForward();
          break;
        case "reload":
          b.reload();
          break;
        case "reloadIgnoringCache":
          b.reloadWithFlags(Ci.nsIWebNavigation.LOAD_FLAGS_BYPASS_CACHE);
          break;
        case "setAudioMuted":
          if (!!t.muted !== !!arg) t.toggleMuteAudio();
          break;
        case "setZoomFactor":
          if (Number.isFinite(arg) && arg >= 0.3 && arg <= 3) b.fullZoom = arg;
          break;
        case "print":
          if (t === shown) PrintUtils.startPrintWindow(b.browsingContext);
          break;
        case "openDevTools":
          document.getElementById("menu_devToolbox")?.doCommand();
          break;
        case "findInPage":
          findInPage(t, arg, options);
          break;
        case "stopFindInPage":
          b.finder.removeSelection();
          break;
      }
    }
    const finds = new WeakMap();
    function findInPage(tab, text, opts) {
      const finder = tab.linkedBrowser.finder;
      if (!finds.has(tab)) {
        const listener = {
          onFindResult() {
            finder.requestMatchesCount(finds.get(tab).text, {});
          },
          onMatchesCountResult({ current, total }) {
            emit(tab, "found-in-page", {
              result: { activeMatchOrdinal: current, matches: total },
            });
          },
        };
        finds.set(tab, listener);
        finder.addResultListener(listener);
      }
      const l = finds.get(tab);
      if (l.text === text && opts?.findNext)
        finder.findAgain(text, !opts.forward, false, false);
      else {
        l.text = text;
        finder.fastFind(text, false, false);
      }
    }
    function key(e) {
      if (
        !ready ||
        e.isComposing ||
        document.fullscreenElement ||
        document.documentElement.hasAttribute("inDOMFullscreen")
      )
        return;
      if (
        document.querySelector(".dialogOverlay[topmost]") ||
        document.querySelector("panel[panelopen=true]")
      )
        return;
      if (peek.key(e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      const k = e.code.replace(/^(Key|Digit)/, "");
      const a =
        e.ctrlKey && e.altKey
          ? { ArrowLeft: "spacePrev", ArrowRight: "spaceNext" }[k]
          : e.ctrlKey
            ? (e.shiftKey
                ? {
                    U: "translatePage",
                    Comma: "allSettings",
                    E: "groups",
                    T: "undo",
                    N: "private",
                    P: "private",
                    Tab: "prev",
                    R: "hard",
                    D: "later",
                    B: "bar",
                    Delete: "clear",
                    Backslash: "overview",
                  }
                : {
                    T: "new",
                    W: "close",
                    N: "window",
                    L: "address",
                    K: "quickSearch",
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
                  })[k] || (/^[1-9]$/.test(k) ? k : null)
            : e.altKey
              ? {
                  ArrowLeft: "back",
                  ArrowRight: "forward",
                  D: "address",
                  Home: "home",
                }[k]
              : {
                  F5: e.shiftKey ? "hard" : "reload",
                  F9: "reader",
                  F6: "address",
                  F3: "findNext",
                  Escape: "escape",
                }[k];
      if (!a) return;
      if (peek.active) peek.finish();
      if (a !== "escape" || overlay || !shown) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      if (!e.repeat || ["plus", "minus", "next", "prev"].includes(a)) send(a);
    }
    window.addEventListener("keydown", key, true);
    const { connect } = ChromeUtils.importESModule(base + "storage.sys.mjs");
    const connection = connect(privateMode, send);
    let store;
    const { watchDownloads } = ChromeUtils.importESModule(
      base + "downloads.sys.mjs",
    );
    let downloadView, updateView;
    async function filePicker(mode, content) {
      const fp = Cc["@mozilla.org/filepicker;1"].createInstance(
        Ci.nsIFilePicker,
      );
      const image = mode === "wallpaper",
        writing = mode === "export";
      const ns = Ci.nsIFilePicker;
      fp.init(
        window.browsingContext,
        image ? "Фон Lume" : "Закладки Lume",
        writing ? ns.modeSave : ns.modeOpen,
      );
      if (writing) fp.defaultString = "Lume.html";
      if (image)
        fp.appendFilter("PNG, JPEG, WebP", "*.jpg;*.jpeg;*.png;*.webp");
      else fp.appendFilters(ns.filterHTML);
      const result = await new Promise((resolve) => fp.open(resolve));
      if (result === ns.returnCancel || !fp.file) return;
      const path = fp.file.path;
      if (writing) {
        if (!/\.html?$/i.test(path)) return false;
        await IOUtils.writeUTF8(path, content);
        return true;
      }
      if (fp.file.fileSize > 10000000) return;
      if (!image) return IOUtils.readUTF8(path);
      const type = /\.(jpe?g|png|webp)$/i.exec(path)?.[1].toLowerCase();
      if (!type) return;
      const data = await IOUtils.read(path);
      return (
        "data:image/" +
        (type === "jpg" ? "jpeg" : type) +
        ";base64," +
        ChromeUtils.base64URLEncode(data, { pad: true })
          .replaceAll("-", "+")
          .replaceAll("_", "/")
      );
    }
    function launch(args) {
      const exe = Services.dirsvc.get("XREExeF", Ci.nsIFile).parent.parent;
      exe.append("Lume.exe");
      const proc = Cc["@mozilla.org/process/util;1"].createInstance(
        Ci.nsIProcess,
      );
      proc.init(exe);
      proc.runw(false, args, args.length);
    }
    async function clearData(action) {
      const C = Ci.nsIClearDataService;
      const flags =
        action === "revoke"
          ? C.CLEAR_SITE_PERMISSIONS
          : action === "clearCache"
            ? C.CLEAR_ALL_CACHES
            : C.CLEAR_COOKIES_AND_SITE_DATA |
              C.CLEAR_ALL_CACHES |
              C.CLEAR_HISTORY |
              C.CLEAR_AUTH_CACHE |
              C.CLEAR_SITE_PERMISSIONS |
              C.CLEAR_DOM_PUSH_NOTIFICATIONS;
      if (privateMode) throw new Error("Clear data from a regular window");
      if (action === "clear") store.clear();
      const failed = await new Promise((resolve) =>
        Services.clearData.deleteData(flags, resolve),
      );
      if (failed) throw new Error("Could not clear all requested data");
    }
    // The sandboxed shell can inherit a Gecko theme that differs from
    // Windows' app mode. Resolve that once here for the UI and the web tabs.
    const schemeMedia = window.matchMedia("(prefers-color-scheme: dark)");
    function readSystemDark() {
      if (AppConstants.platform === "win") {
        let key;
        try {
          key = Cc["@mozilla.org/windows-registry-key;1"].createInstance(
            Ci.nsIWindowsRegKey,
          );
          key.open(
            key.ROOT_KEY_CURRENT_USER,
            "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
            key.ACCESS_READ,
          );
          if (key.hasValue("AppsUseLightTheme"))
            return key.readIntValue("AppsUseLightTheme") === 0;
        } catch {
          // The key can be absent or inaccessible on managed devices.
        } finally {
          key?.close();
        }
      }
      return schemeMedia.matches;
    }
    let systemDark = readSystemDark(),
      appearance = {},
      themeKey;
    function resolvedDark() {
      return (
        privateMode ||
        appearance.theme === "dark" ||
        (appearance.theme !== "light" && systemDark)
      );
    }
    function applyScheme(browser, url = spec(browser)) {
      const context = browser?.browsingContext;
      if (!context) return;
      let dark = resolvedDark();
      if (valid(url) && appearance.dark) {
        const host = new URL(url).hostname.replace(/^www\./, "");
        dark = !appearance.exceptions?.includes(host);
      }
      const mode = dark ? "dark" : "light";
      if (context.prefersColorSchemeOverride !== mode)
        context.prefersColorSchemeOverride = mode;
    }
    function panelTheme(prefs = {}) {
      appearance = prefs;
      const automatic = prefs.linkPreview !== false && !prefs.newBackground;
      if (
        Services.prefs.getBoolPref("browser.lume.preview", true) !== automatic
      )
        Services.prefs.setBoolPref("browser.lume.preview", automatic);
      const root = document.documentElement;
      root.setAttribute("lume-theme", resolvedDark() ? "dark" : "light");
      root.toggleAttribute("lume-glow", prefs.glow !== false);
      root.toggleAttribute("lume-glass", prefs.glass !== false);
      const key = JSON.stringify([
        resolvedDark(),
        prefs.dark,
        prefs.exceptions,
      ]);
      if (themeKey === key) return;
      themeKey = key;
      for (const tab of tabs.values()) applyScheme(tab.linkedBrowser);
      setTimeout(() => {
        if (live) dirty();
      }, 210);
    }
    function refreshSystem() {
      const dark = readSystemDark();
      if (systemDark === dark) return;
      systemDark = dark;
      panelTheme(appearance);
      send("systemTheme", dark);
    }
    schemeMedia.addEventListener("change", refreshSystem);
    window.addEventListener("activate", refreshSystem);
    // Also catch app-mode changes that Gecko's custom theme masks.
    const checkTheme =
      AppConstants.platform === "win" && !privateMode
        ? setInterval(() => {
            if (
              !document.hidden &&
              (!appearance.theme || appearance.theme === "system")
            )
              refreshSystem();
          }, 1800)
        : null;
    async function handle({ action, args }) {
      const [a, b, c] = args;
      switch (action) {
        case "init":
          store = await connection;
          panelTheme(store.state.prefs);
          return {
            ...(await store.data()),
            initial: window.lumeInitial,
            version,
            gecko: Services.appinfo.platformVersion,
            systemDark,
            options: allOptions(),
            windows: AppConstants.platform === "win",
            private: privateMode,
          };
        case "ready":
          document.head.appendChild(style);
          clearTimeout(fallback);
          startup.remove();
          // The initial navigation can commit while the shell is reading
          // its profile. Such a tab has outgrown its blank placeholder.
          if (home && !isHome(home)) home = null;
          ready = true;
          downloadView = watchDownloads(window, privateMode, send);
          downloadView.ready.catch(log);
          if (AppConstants.platform === "win" && !privateMode) {
            const { watchUpdates } = ChromeUtils.importESModule(
              base + "updates.sys.mjs",
            );
            updateView = watchUpdates(window, send, () => store.state.prefs);
          }
          for (const tab of [...gBrowser.tabs])
            if (tab !== home && !ids.has(tab)) adopt(tab, tab !== initialTab);
          break;
        case "update": {
          if (!updateView) return "unavailable";
          if (a !== "restart") return updateView.command(a);
          const check = await updateView.canRestart();
          if (check !== "ok") return check;
          // A cancelled beforeunload prompt must leave the current session running.
          const restart = () => launch(["--update-restart"]);
          window.addEventListener("unload", restart, { once: true });
          window.close();
          if (!window.closed) window.removeEventListener("unload", restart);
          return "ok";
        }
        case "save":
          if (a === "prefs") {
            if (b.theme === "system" && appearance.theme !== "system")
              refreshSystem();
            panelTheme(b);
          }
          return store.save(a, b);
        case "storePreview":
          return store.preview(a, b, c);
        case "clear":
        case "clearCache":
        case "revoke":
          return clearData(action);
        case "options":
          return allOptions();
        case "setOption":
          if (privateMode) throw Error("Regular profile only");
          return setOption(a, b);
        case "translatePage":
          if (!shown || !valid(spec(shown.linkedBrowser))) return false;
          await FullPageTranslationsPanel.open(new Event("command"));
          return true;
        case "licenses":
        case "internalPage": {
          const target = internalPage(action === "licenses" ? "licenses" : a);
          if (!target) return;
          const existing = [...tabs.values()].find(
            (t) => !t.closing && spec(t.linkedBrowser) === target,
          );
          if (existing) send("activate", ids.get(existing));
          else {
            const tab = gBrowser.addTrustedTab(target, { skipAnimation: true });
            gBrowser.selectedTab = tab;
          }
          break;
        }
        case "defaultBrowser":
          if (AppConstants.platform === "win") {
            launch(["--defaults"]);
            return true;
          }
          return false;
        case "createProfile":
        case "profile": {
          if (privateMode) return;
          const chosen = await store.changeProfile(
            a,
            action === "createProfile",
          );
          if (chosen === store.id) OpenBrowserWindow();
          else if (chosen && AppConstants.platform === "win")
            launch(["--profile", chosen]);
          break;
        }
        case "import":
        case "export":
        case "wallpaper":
          return filePicker(action, a);
        case "reader": {
          const browser = tabs.get(a)?.linkedBrowser;
          if (browser && valid(spec(browser)))
            return browser.browsingContext.currentWindowGlobal
              .getActor("AboutReader")
              .sendQuery("Lume:Article");
          break;
        }
        case "download":
          return downloadView?.command(a, b);
        case "createPage":
          return attach(blank());
        case "layout":
          layout(a, b, c);
          break;
        case "pageCommand":
          if (
            peek.active &&
            tabs.get(a) === shown &&
            [
              "loadURL",
              "goBack",
              "goForward",
              "reload",
              "focus",
              "remove",
              "stop",
            ].includes(b[0])
          )
            peek.finish();
          return command(a, ...b);
        case "focusUI":
          shell.focus();
          break;
        case "preview":
          return capture(tabs.get(a));
        case "edges":
          return capture(tabs.get(a), b);
        case "icon":
          if (
            /^data:image\/(png|webp|jpeg|x-icon|gif|vnd\.microsoft\.icon);base64,/i.test(
              b,
            ) &&
            b.length < 250000
          )
            return b;
          break;
        case "copy":
          Cc["@mozilla.org/widget/clipboardhelper;1"]
            .getService(Ci.nsIClipboardHelper)
            .copyString(String(a));
          break;
        case "min":
          window.minimize();
          break;
        case "max":
          window.windowState === window.STATE_MAXIMIZED
            ? window.restore()
            : window.maximize();
          break;
        case "quit":
          window.close();
          break;
        case "full":
          window.fullScreen = !window.fullScreen;
          break;
        case "window":
        case "private": {
          const win = OpenBrowserWindow({
            private: action === "private" || privateMode,
          });
          if (valid(a)) win.lumeInitial = a;
          break;
        }
      }
    }
    port.onmessage = async ({ data }) => {
      try {
        const result = await handle(data);
        if (live) port.postMessage({ id: data.id, result });
      } catch (e) {
        log(e);
        if (live) port.postMessage({ id: data.id, error: String(e) });
      }
    };
    window.addEventListener(
      "unload",
      () => {
        live = false;
        clearInterval(settle);
        clearInterval(checkTheme);
        schemeMedia.removeEventListener("change", refreshSystem);
        window.removeEventListener("activate", refreshSystem);
        clearTimeout(edgeTimer);
        port.close();
        store?.close();
        downloadView?.close();
        updateView?.close();
        gBrowser.removeTabsProgressListener(progress);
      },
      { once: true },
    );
  }
})();
