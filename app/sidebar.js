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
    head = $("sideHead"),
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
  head.innerHTML =
    '<div class="sideTools">' +
    button("overview", "Copy", "Обзор вкладок", "", 15) +
    button("sideFold", "PanelLeft", "Свернуть панель", "", 16) +
    '</div><div class="sideTitle"></div>';
  search.innerHTML =
    ico("Search", 13) +
    '<input type="search" autocomplete="off" id="sideQuery" spellcheck="false">' +
    button("resetSearch", "CircleX", "Очистить поиск", "", 14);
  const field = $("sideQuery"),
    title = head.lastElementChild;
  const selection = document.createElement("div");
  selection.id = "selection";
  const add = document.createElement("button");
  add.className = "add";
  add.dataset.do = "new";
  add.title = "Новая вкладка";
  add.innerHTML = ico("Plus", 16) + "<span>Новая вкладка</span>";
  const noHits = document.createElement("p");
  noHits.className = "empty";
  noHits.textContent = "Нет совпадений";
  list.append(selection, noHits, add);
  function reset() {
    field.value = filter = "";
    search.lastElementChild.hidden = true;
  }
  reset();
  function filterRows() {
    filter = field.value.trim().toLowerCase();
    search.lastElementChild.hidden = !field.value;
    if (books) renderBooks();
    else renderTabs();
    (books ? shelf : list).scrollTop = 0;
  }
  field.addEventListener("input", filterRows);
  field.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const row = books
        ? shelf.querySelector("[data-do^='goBook:']")
        : list.querySelector(".tab");
      if (row) {
        reset();
        row.click();
      }
    }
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
      prefs.width = prefs.wideWidth || 236;
      apply();
    } else renderTabs();
    reveal(books ? shelf : list, books ? 1 : -1);
    reveal(title, books ? 1 : -1);
    if (!books) ensureVisible();
  }
  function caption(count) {
    const place = books ? "Поиск в закладках" : "Поиск по вкладкам";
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
      : '<button class="groupname" data-do="groups"><strong>' +
        esc(group) +
        "</strong>" +
        ico("ChevronDown", 12) +
        "</button><small>" +
        count +
        "</small>" +
        button("tabTools", "Ellipsis", "Действия с вкладками", "round", 15);
    if (title.dataset.label !== label) {
      title.innerHTML = label;
      title.dataset.label = label;
    }
    $("rail")
      .querySelector('[data-do="bookmarks"]')
      ?.classList.toggle("on", books);
  }
  function ensureVisible() {
    const el = nodes.get(active.id);
    if (books || filter || !el) return;
    const top = el.offsetTop,
      bottom = top + el.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }
  function present(arr, mode) {
    if (mode !== "vertical") {
      for (const row of nodes.values()) row.remove();
      nodes.clear();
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
    list.hidden = books;
    shelf.hidden = !books;
    if (lastGroup !== group) reset();
    caption(arr.length);
    const changedGroup = lastGroup !== group;
    const changingWidth = wide !== wasWide;
    wasWide = wide;
    if (books) {
      if (renderedBooks !== bookmarks) renderBooks();
      return;
    }
    const items = filter ? arr.filter(matches) : arr;
    const showMotion =
      !!lastGroup &&
      !changedGroup &&
      !changingWidth &&
      lastQuery === filter &&
      !reduced.matches;
    const old = new Map();
    const order = items.map((x) => x.id).join(",");
    const moved = order !== list.dataset.order;
    if (showMotion && moved)
      for (const el of [...nodes.values(), add])
        old.set(el, el.getBoundingClientRect().top);
    const ids = new Set(items.map((t) => t.id));
    for (const [id, el] of nodes)
      if (!ids.has(id)) {
        if (showMotion) {
          const ghost = el.cloneNode(true);
          ghost.className = "tab leaving";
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
    noHits.hidden = items.length > 0;
    let before = add;
    for (let i = items.length - 1; i >= 0; i--) {
      const t = items[i];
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
        (active === t ? " chosen" : "") +
        (t.pinned ? " pinned" : "") +
        (t.loading ? " loading" : "");
      el.setAttribute("aria-label", t.title);
      el.setAttribute("aria-current", String(t === active));
      if (
        el._title !== t.title ||
        el._icon !== t.icon ||
        el._url !== t.url ||
        el._flags !== [t.muted, t.sound, t.loading, t.pinned].join()
      ) {
        el._title = t.title;
        el._icon = t.icon;
        el._url = t.url;
        el._flags = [t.muted, t.sound, t.loading, t.pinned].join();
        el.innerHTML =
          '<span class="tabIcon">' +
          (t.loading ? '<i class="spinner"></i>' : mark(t, 16)) +
          '</span><span class="tabTitle">' +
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
          button("x", "X", "Закрыть вкладку", "close", 12);
      }
    }
    list.dataset.order = order;
    const chosen = nodes.get(active.id);
    selection.hidden = !chosen;
    if (chosen) {
      const offset = chosen.offsetTop;
      selection.style.transform = "translateY(" + offset + "px)";
      if (active.id !== activeId && showMotion)
        motion(
          chosen.firstElementChild,
          [{ scale: ".84" }, { scale: "1.09", offset: 0.6 }, { scale: "1" }],
          220,
        );
    }
    if (moved && showMotion) {
      const rows = [...nodes.values(), add];
      for (const el of rows)
        for (const animation of el.getAnimations())
          if (!(animation instanceof CSSTransition)) animation.cancel();
      const positions = new Map(
        rows.map((el) => [el, el.getBoundingClientRect().top]),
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
          const y = previous - positions.get(el);
          if (y)
            motion(
              el,
              [{ translate: "0 " + y + "px" }, { translate: "0 0" }],
              215,
            );
        }
      }
    }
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
      if (t?.preview)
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
  const rail = document.querySelector("aside");
  rail.addEventListener(
    "pointermove",
    (e) => {
      if (
        !prefs.glass ||
        reduced.matches ||
        body.classList.contains("resizing")
      )
        return;
      rail.style.setProperty("--sx", e.clientX + "px");
      rail.style.setProperty("--sy", e.clientY + "px");
    },
    { passive: true },
  );
  rail.addEventListener("pointerleave", () =>
    rail.style.removeProperty("--sx"),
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
    if (a === "sideFold") {
      act("sidebar", el);
      return true;
    }
    if (a === "tabTools") {
      show(
        "tabTools",
        el,
        item("new", "Plus", "Новая вкладка", "Ctrl+T") +
          item("addGroup", "FolderPlus", "Новая группа") +
          item(
            "undo",
            "RotateCw",
            "Вернуть вкладку",
            "Ctrl+Shift+T",
            !closed.length,
          ) +
          item("overview", "Copy", "Обзор вкладок"),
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
        navigate(record.url);
      }
      return true;
    }
    return false;
  }
  return {
    present,
    actHere,
    selectTab,
    ensureVisible,
    invalidate: () => {
      renderedBooks = null;
    },
  };
})();
