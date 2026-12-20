"use strict";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const easeOut = "cubic-bezier(.2,.82,.22,1)";
function motion(node, frames, ms = 200, easing = easeOut) {
  if (!node || reduced.matches || body.classList.contains("resizing")) return;
  return node.animate(frames, { duration: ms, easing });
}
const side = (() => {
  const list = $("list"),
    shelf = $("shelf"),
    sideHeading = $("sideHead"),
    search = $("sideSearch");
  let books = false,
    folder = "",
    folders = [],
    lastGroup,
    lastQuery = "",
    activeId,
    renderedBooks;
  let wasWide,
    filter = "";
  const nodes = new Map();
  sideHeading.innerHTML = '<div class="sideTitle"></div>';
  search.innerHTML =
    ico("Search", 13) +
    '<input type="search" autocomplete="off" id="sideQuery" spellcheck="false">' +
    button("resetSearch", "CircleX", "Очистить поиск", "", 14);
  const field = $("sideQuery"),
    title = sideHeading.lastElementChild;
  const selection = document.createElement("div");
  selection.id = "selection";
  const add = document.createElement("button");
  add.className = "add";
  add.dataset.do = "new";
  add.title = "Новая вкладка";
  add.innerHTML = ico("Plus", 16) + "<span>Новая вкладка</span>";
  const divider = document.createElement("div");
  divider.className = "pinRule";
  divider.setAttribute("role", "separator");
  list.append(selection, add);
  function reset() {
    field.value = filter = "";
    search.lastElementChild.hidden = true;
  }
  reset();
  function filterRows() {
    filter = field.value.trim().toLowerCase();
    search.lastElementChild.hidden = !field.value;
    renderedBooks = null;
    renderTabs();
    if (!shelf.hidden) shelf.scrollTop = 0;
    else ensureVisible();
  }
  field.addEventListener("input", filterRows);
  field.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !shelf.hidden)
      shelf.querySelector(".bookRow button")?.click();
  });
  const matches = (x) =>
    !filter || (x.title + " " + x.url).toLowerCase().includes(filter);
  function reveal(node, dir = 1) {
    motion(
      node,
      [
        { opacity: 0, transform: "translateX(" + dir * 19 + "px)" },
        { opacity: 1, transform: "none" },
      ],
      230,
    );
  }
  function change(show) {
    books = show;
    folder = "";
    reset();
    renderedBooks = null;
    if (books && prefs.width < 144) {
      setSize(prefs.expanded);
    } else renderTabs();
    reveal(books ? shelf : list, books ? 1 : -1);
    reveal(title, books ? 1 : -1);
    if (!books) ensureVisible();
  }
  function caption(count) {
    const place = "Поиск по закладкам";
    if (field.placeholder !== place) {
      field.placeholder = place;
      field.setAttribute("aria-label", place);
    }
    const label = books
      ? button("sideBack", "ChevronLeft", "Назад", "round", 14) +
        "<strong>" +
        esc(folder || "Закладки") +
        "</strong>" +
        button("bookTools", "Ellipsis", "Действия с закладками", "round", 15)
      : '<button class="groupname" title="Рабочие пространства (Ctrl+Shift+E)" data-do="groups">' +
        spaces.badge() +
        "<strong>" +
        esc(group) +
        "</strong>" +
        ico("ChevronDown", 12) +
        "</button><small>" +
        count +
        "</small>" +
        button(
          "tabTools",
          "SlidersHorizontal",
          "Размер боковой панели",
          "round",
          15,
        );
    if (title.dataset.label !== label) {
      title.innerHTML = label;
      title.dataset.label = label;
    }
    $("rail")
      .querySelector('[data-do="bookmarks"]')
      ?.classList.toggle("on", books);
  }
  document.querySelector("aside").addEventListener("transitionend", (e) => {
    if (e.target === e.currentTarget && e.propertyName === "width")
      ensureVisible();
  });
  function ensureVisible() {
    const el = nodes.get(active.id);
    if (books || filter || !el) return;
    const top = el.offsetTop,
      bottom = top + el.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }
  // When the list overflows, move the add command to the toolbar.
  function checkOverflow() {
    const overflow = list.scrollHeight > list.clientHeight + 1;
    list.classList.toggle("full", overflow);
  }
  let watched;
  function alignSelection() {
    const el = nodes.get(active?.id);
    if (!el || list.hidden) return;
    selection.style.width = el.offsetWidth + "px";
    selection.style.height = el.offsetHeight + "px";
    selection.style.transform =
      "translate(" + el.offsetLeft + "px," + el.offsetTop + "px)";
    selection.classList.toggle("cardChoice", el.classList.contains("panorama"));
  }
  const geometry = new ResizeObserver(() => {
    alignSelection();
    checkOverflow();
  });
  geometry.observe(list);
  function refreshPreview(t) {
    const el = nodes.get(t.id);
    const box = el?.querySelector(".snapshot");
    if (!box) return;
    const src = t.url ? t.preview : "home";
    if (box._source === src && box._url === t.url && box._error === t.error)
      return;
    box._source = src;
    box._url = t.url;
    box._error = t.error;
    box.replaceChildren();
    box.classList.toggle("wallThumb", !t.url);
    if (!t.url) return;
    if (t.url.startsWith("about:") && !t.error) {
      const mark = document.createElement("span");
      mark.className = "systemPage";
      mark.innerHTML = ico(
        t.url.startsWith("about:logins")
          ? "LockKeyhole"
          : t.url.startsWith("about:addons")
            ? "Layers"
            : "Settings",
        26,
      );
      box.append(mark);
    } else if (t.preview && !t.error) {
      const img = document.createElement("img");
      img.alt = "";
      img.draggable = false;
      img.src = t.preview;
      box.append(img);
    } else if (!t.loading) {
      const msg = document.createElement("small");
      msg.textContent = t.error ? "Нет соединения" : host(t.url);
      box.append(msg);
    }
  }
  function present(arr, mode) {
    if (mode !== "vertical") {
      for (const row of nodes.values()) row.remove();
      nodes.clear();
      if (watched) geometry.unobserve(watched);
      watched = null;
      lastGroup = undefined;
      books = false;
      reset();
      list.hidden = true;
      shelf.hidden = true;
      return;
    }
    const wide = prefs.width >= 144;
    if (!wide && (books || filter)) {
      books = false;
      reset();
    }
    if (lastGroup !== group) reset();
    list.hidden = books || !!filter;
    shelf.hidden = !list.hidden;
    caption(arr.length);
    const changedGroup = lastGroup !== group;
    const changingWidth = wide !== wasWide;
    wasWide = wide;
    if (!shelf.hidden) {
      if (renderedBooks !== bookmarks) renderBooks();
      return;
    }
    const items = arr;
    const showMotion =
      !!lastGroup &&
      !changedGroup &&
      !changingWidth &&
      lastQuery === filter &&
      !reduced.matches;
    const old = new Map();
    const order = items.map((x) => x.id + (x.pinned ? "p" : "")).join(",");
    const moved = order !== list.dataset.order;
    if (showMotion && moved)
      for (const el of [...nodes.values(), add])
        old.set(el, el.getBoundingClientRect());
    const ids = new Set(items.map((t) => t.id));
    for (const [id, el] of nodes)
      if (!ids.has(id)) {
        if (showMotion) {
          const ghost = el.cloneNode(true);
          ghost.classList.remove("chosen");
          ghost.classList.add("leaving");
          ghost.style.left = el.offsetLeft + "px";
          ghost.style.width = el.offsetWidth + "px";
          ghost.style.height = el.offsetHeight + "px";
          ghost.removeAttribute("data-tab");
          ghost.inert = true;
          ghost.style.top = el.offsetTop + "px";
          ghost.querySelectorAll("button").forEach((n) => n.remove());
          list.append(ghost);
          const anim = motion(
            ghost,
            [
              { opacity: 1 },
              { opacity: 0, transform: "translateX(-22px) scale(.96)" },
            ],
            130,
          );
          if (anim) anim.onfinish = () => ghost.remove();
          else ghost.remove();
        }
        el.remove();
        nodes.delete(id);
      }

    let before = add;
    const boundary = items.findIndex((t) => !t.pinned);
    if (boundary < 1) divider.remove();
    for (let i = items.length - 1; i >= 0; i--) {
      const t = items[i];
      if (i === boundary - 1) {
        if (divider.nextElementSibling !== before)
          list.insertBefore(divider, before);
        before = divider;
      }
      const panorama = wide && !t.pinned && prefs.previews;
      let el = nodes.get(t.id);
      if (!el) {
        el = document.createElement("div");
        el.dataset.tab = t.id;
        el.draggable = true;
        el.tabIndex = 0;
        el.setAttribute("role", "button");
        el.onkeydown = (e) => {
          if (e.target === el && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            select(t);
          }
        };
        nodes.set(t.id, el);
      }
      if (el.nextElementSibling !== before) list.insertBefore(el, before);
      before = el;
      el.className =
        "tab" +
        (panorama ? " panorama" : "") +
        (active === t ? " chosen" : "") +
        (t.pinned ? " pinned" : "") +
        (t.loading ? " loading" : "");
      el.setAttribute("aria-label", t.title);
      el.setAttribute("aria-current", String(t === active));
      if (
        el._title !== t.title ||
        el._icon !== t.icon ||
        el._url !== t.url ||
        el._flags !== [t.muted, t.sound, t.loading, t.pinned, panorama].join()
      ) {
        el._title = t.title;
        el._icon = t.icon;
        el._url = t.url;
        el._flags = [t.muted, t.sound, t.loading, t.pinned, panorama].join();
        // Keep the return button mounted across title, icon and load events
        // so that navigation does not restart its depth transition.
        for (const child of [...el.children])
          if (child !== el._return) child.remove();
        el.insertAdjacentHTML(
          "beforeend",
          (panorama
            ? '<span class="snapshot"></span>'
            : '<span class="tabIcon">' +
              (t.loading ? '<i class="spinner"></i>' : mark(t, 16)) +
              "</span>") +
            '<span class="tabTitle">' +
            esc(t.title) +
            "</span>" +
            (t.pinned ? ico("Pin", 12) : "") +
            (t.sound || t.muted
              ? button(
                  "mute",
                  t.muted ? "VolumeX" : "Volume2",
                  t.muted ? "Включить звук" : "Выключить звук",
                  "audio",
                  13,
                )
              : "") +
            button("x", "X", "Закрыть вкладку", "close", 12),
        );
      }
      if (t.pinned) {
        if (!el._return) {
          el.insertAdjacentHTML("afterbegin", pinControl());
          el._return = el.firstElementChild;
        }
        updatePinControl(el._return, t);
      } else if (el._return) {
        el._return.remove();
        el._return = null;
      }
      if (panorama) refreshPreview(t);
    }
    list.classList.toggle("tiles", wide && prefs.previews);
    list.dataset.order = order;
    const chosen = nodes.get(active.id);
    selection.hidden = !chosen;
    if (watched !== chosen) {
      if (watched) geometry.unobserve(watched);
      watched = chosen;
      if (chosen) geometry.observe(chosen);
    }
    if (chosen) {
      alignSelection();
      if (active.id !== activeId && showMotion)
        motion(
          chosen.firstElementChild,
          [{ scale: ".95" }, { scale: "1.015", offset: 0.6 }, { scale: "1" }],
          220,
        );
    }
    if (moved && showMotion) {
      const rows = [...nodes.values(), add];
      for (const el of rows)
        for (const animation of el.getAnimations())
          if (!(animation instanceof CSSTransition)) animation.cancel();
      const positions = new Map(
        rows.map((el) => [el, el.getBoundingClientRect()]),
      );
      for (const el of rows) {
        const previous = old.get(el);
        if (previous == null)
          motion(
            el,
            [
              { opacity: 0, transform: "translateY(-9px) scale(.95)" },
              { opacity: 1, transform: "none" },
            ],
            235,
          );
        else {
          const y = previous.top - positions.get(el).top,
            x = previous.left - positions.get(el).left;
          if (x || y)
            motion(
              el,
              [{ translate: x + "px " + y + "px" }, { translate: "0 0" }],
              215,
            );
        }
      }
    }
    checkOverflow();
    if (lastGroup && changedGroup) reveal(list);
    if (moved && showMotion && chosen) ensureVisible();
    activeId = active.id;
    lastGroup = group;
    lastQuery = filter;
  }
  function renderBooks() {
    renderedBooks = bookmarks;
    const indexed = bookmarks.map((x, i) => ({ x, i })).reverse();
    const fav = "Избранное",
      laterName = "Список для чтения";
    folders = [
      fav,
      laterName,
      ...new Set(bookmarks.map((b) => b.folder).filter(Boolean)),
    ];
    function thumb(x) {
      const t = tabs.find((t) => t.url === x.url);
      if (prefs.previews && t?.preview)
        return '<img class="thumb" src="' + esc(t.preview) + '" alt="">';
      return mark(t || x, 24);
    }
    const foldersHtml = folders
      .map((name, i) => {
        const count =
          i === 0
            ? bookmarks.filter((b) => b.fav).length
            : i === 1
              ? later.length
              : bookmarks.filter((b) => b.folder === name).length;
        return (
          '<button class="folder" data-do="folder:' +
          i +
          '">' +
          ico(i === 0 ? "Star" : i === 1 ? "Glasses" : "Folder", 15) +
          "<span>" +
          esc(name) +
          "</span><small>" +
          count +
          "</small>" +
          ico("ChevronRight", 12) +
          "</button>"
        );
      })
      .join("");
    const recent = indexed
      .slice(0, 5)
      .map(
        ({ x, i }) =>
          '<button data-do="goBook:' +
          i +
          '" title="' +
          esc(x.title) +
          '"><span>' +
          thumb(x) +
          "</span><strong>" +
          esc(x.title) +
          "</strong><small>" +
          esc(host(x.url)) +
          "</small></button>",
      )
      .join("");
    let rows = folder === laterName ? later.map((x, i) => ({ x, i })) : indexed;
    if (folder && folder !== laterName)
      rows = rows.filter(({ x }) =>
        folder === fav ? x.fav : x.folder === folder,
      );
    rows = rows.filter(({ x }) => matches(x));
    const links = rows
      .slice(0, 200)
      .map(
        ({ x, i }) =>
          '<div class="bookRow"><button title="' +
          esc(x.title) +
          '" data-do="' +
          (folder === laterName ? "sideLater:" : "goBook:") +
          i +
          '">' +
          thumb(x) +
          "<span><strong>" +
          esc(x.title) +
          "</strong><small>" +
          esc(host(x.url)) +
          "</small></span></button>" +
          (folder === laterName
            ? x.article
              ? button(
                  "offline:" + i,
                  "BookOpenText",
                  "Читать без сети",
                  "",
                  15,
                )
              : ""
            : button("edit:" + i, "Pencil", "Изменить", "", 13)) +
          "</div>",
      )
      .join("");
    shelf.innerHTML =
      (!filter && !folder
        ? (recent
            ? sub("Недавно сохранённые") +
              '<div class="recentBooks">' +
              recent +
              "</div>"
            : "") +
          sub("Папки") +
          foldersHtml +
          sub("Закладки")
        : "") +
      (links || empty(filter ? "Нет совпадений" : "Здесь пока пусто")) +
      (rows.length > 200 ? empty("Для остальных записей уточните поиск") : "");
  }
  shelf.addEventListener(
    "wheel",
    (e) => {
      const scroller = e.target.closest(".recentBooks");
      if (!scroller || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      const start = scroller.scrollLeft;
      scroller.scrollLeft += e.deltaY;
      if (start !== scroller.scrollLeft) e.preventDefault();
    },
    { passive: false },
  );
  function selectTab() {
    if (books) {
      books = false;
      folder = "";
      renderedBooks = null;
    }
    reset();
  }
  function actHere(a, k, el) {
    if (a === "bookmarks" && prefs.layout === "vertical") {
      dismiss();
      change(!books);
      return true;
    }
    if (a === "tabTools") {
      if (type === "tabTools") {
        dismiss();
        return true;
      }
      const glyphs = [
        "PanelLeftClose",
        "RectangleVertical",
        "Columns2",
        "Columns3",
      ];
      show(
        a,
        el,
        head("Размер панели") +
          Object.keys(sizes)
            .map((id, i) =>
              item(
                "set:size:" + id,
                glyphs[i],
                sizeNames[id],
                prefs.size === id
                  ? "✓"
                  : i === 0
                    ? "Значки"
                    : i === 1
                      ? "1 столбец"
                      : i + " столбца",
              ),
            )
            .join("") +
          line +
          toggle("previews", "Images", "Миниатюры страниц"),
      );
      return true;
    }
    if (a === "bookTools") {
      show(
        "bookTools",
        el,
        item("addFav", "Plus", "Добавить закладку") +
          item("import", "Download", "Импорт из HTML…") +
          item("export", "Share", "Экспорт в HTML…"),
      );
      return true;
    }
    if (a === "sideBack" || a === "folder") {
      if (a === "sideBack" && !folder) change(false);
      else {
        folder = folders[k] || "";
        reset();
        caption();
        renderBooks();
        shelf.scrollTop = 0;
        reveal(shelf, folder ? 1 : -1);
      }
      return true;
    }
    if (a === "resetSearch") {
      reset();
      filterRows();
      field.focus();
      return true;
    }
    if (a === "escape" && pop.hidden && document.activeElement === field) {
      if (field.value) {
        reset();
        filterRows();
      } else field.blur();
      return true;
    }
    if (a === "goBook" || a === "sideLater") {
      const record = (a === "goBook" ? bookmarks : later)[k];
      if (record) {
        change(false);
        openBookmark(record.url);
      }
      return true;
    }
    return false;
  }
  return {
    present,
    refreshPreview,
    actHere,
    selectTab,
    ensureVisible,
    invalidate: () => {
      renderedBooks = null;
    },
  };
})();
