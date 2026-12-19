// Keep the original group keys on tabs so existing sessions and closed tabs
// can migrate without rewriting their URLs or changing their order.
const spaces = (() => {
  const colors = [
    "#2586ec",
    "#8e62e1",
    "#db4d81",
    "#e08625",
    "#25986b",
    "#139aac",
  ];
  const marks = [
    "Layers",
    "BriefcaseBusiness",
    "House",
    "GraduationCap",
    "CodeXml",
    "Coffee",
  ];
  const data = new Map();
  const get = (name = group) => data.get(name) || { color: 0, mark: 0 };
  const badge = (name = group) => {
    const { color, mark } = get(name);
    return (
      '<i class="spaceBadge" style="--space:' +
      colors[color] +
      '">' +
      ico(marks[mark], 15) +
      "</i>"
    );
  };
  function restore(old, saved) {
    const entries = old?.spaces || (!old && saved);
    if (Array.isArray(entries) && entries.length) {
      groups = [];
      for (const entry of entries) {
        if (
          !entry ||
          typeof entry.name !== "string" ||
          !entry.name.trim() ||
          groups.includes(entry.name)
        )
          continue;
        groups.push(entry.name);
        data.set(entry.name, {
          color: colors[entry.color] ? Number(entry.color) : 0,
          mark: marks[entry.mark] ? Number(entry.mark) : 0,
          last: entry.last,
        });
      }
    } else if (Array.isArray(old?.groups) && old.groups.length) {
      groups = [
        ...new Set(old.groups.filter((n) => typeof n === "string" && n.trim())),
      ];
    }
    if (!groups.length) groups = ["Личное"];
    if (!entries && groups[0] === "Вкладки" && !groups.includes("Личное"))
      groups[0] = "Личное";
    group = groups[0];
    groups.forEach((name, i) => {
      if (!data.has(name))
        data.set(name, { color: i % colors.length, mark: i % marks.length });
    });
  }
  const serialize = (includeLast = true) =>
    groups.map((name) => {
      const { color, mark, last } = get(name);
      return { name, color, mark, last: includeLast ? last : undefined };
    });
  function saveNames() {
    if (!env.private) call("save", "spaces", serialize(false));
    remember();
  }
  function track(t) {
    get(t.group).last = t.id;
  }
  function activate(name) {
    if (!groups.includes(name)) return;
    group = name;
    const list = current();
    select(
      list.find((t) => t.id === get().last) || list[0] || addTab("", true),
    );
  }
  function menu() {
    return (
      head("Рабочие пространства") +
      groups
        .map(
          (name, i) =>
            '<button class="item spaceItem" data-do="group:' +
            i +
            '">' +
            badge(name) +
            "<span>" +
            esc(name) +
            "</span><small>" +
            tabs.filter((t) => t.group === name).length +
            "</small>" +
            (group === name ? ico("Check", 15) : "") +
            "</button>",
        )
        .join("") +
      line +
      item("addGroup", "FolderPlus", "Новое пространство") +
      item("renameSpace", "Pencil", "Изменить пространство") +
      (groups.length > 1
        ? item("mergeSpace", "Layers", "Объединить с другим…")
        : "")
    );
  }
  let draft;
  function editor(renaming) {
    const i = groups.length % marks.length;
    draft = renaming ? { ...get() } : { color: i, mark: i };
    return (
      head(renaming ? "Изменить пространство" : "Новое пространство") +
      textField("name", renaming ? group : "", "Название пространства") +
      sub("Значок") +
      '<div class="spaceChoices">' +
      marks
        .map((m, j) =>
          button(
            "spaceMark:" + j,
            m,
            ["Слои", "Работа", "Дом", "Учёба", "Разработка", "Отдых"][j],
            draft.mark === j ? "on" : "",
          ),
        )
        .join("") +
      "</div>" +
      sub("Цвет") +
      '<div class="spaceChoices">' +
      colors
        .map(
          (c, j) =>
            '<button data-do="spaceColor:' +
            j +
            '" aria-label="' +
            [
              "Синий",
              "Фиолетовый",
              "Розовый",
              "Оранжевый",
              "Зелёный",
              "Бирюзовый",
            ][j] +
            '" style="--space:' +
            c +
            '" class="' +
            (draft.color === j ? "on" : "") +
            '">' +
            ico("Check", 14) +
            "</button>",
        )
        .join("") +
      "</div>" +
      '<div class="actions"><button data-do="groups">Отмена</button><button class="blue" data-do="create">' +
      (renaming ? "Сохранить" : "Создать") +
      "</button></div>"
    );
  }
  function create(name) {
    const rename = type === "renameSpace";
    if (
      groups.some(
        (x) =>
          x.toLowerCase() === name.toLowerCase() && (!rename || x !== group),
      )
    )
      return toast("Такое пространство уже есть");
    if (rename) {
      const old = group;
      groups[groups.indexOf(old)] = name;
      for (const t of [...tabs, ...closed]) if (t.group === old) t.group = name;
      data.delete(old);
    } else groups.push(name);
    data.set(name, draft);
    group = name;
    saveNames();
    if (rename) {
      dismiss();
      renderTabs();
    } else addTab();
  }
  function actHere(a, k, el) {
    if (a === "spaceColor" || a === "spaceMark") {
      draft[a === "spaceColor" ? "color" : "mark"] = Number(k);
      for (const b of el.parentElement.children)
        b.classList.toggle("on", b === el);
    } else if (a === "mergeSpace") {
      show(
        a,
        anchor,
        head("Объединить пространства") +
          empty(
            "Все вкладки из «" +
              group +
              "» будут перенесены в выбранное пространство. Исходное пространство исчезнет.",
          ) +
          groups
            .map((n, i) =>
              n !== group ? item("mergeInto:" + i, "Layers", n) : "",
            )
            .join("") +
          line +
          item("groups", "ChevronLeft", "Отмена"),
      );
    } else if (a === "mergeInto") {
      const name = groups[k];
      if (!name || name === group) return true;
      for (const t of [...tabs, ...closed])
        if (t.group === group) t.group = name;
      const home = tabs.find((t) => t.group === name && !t.url && t !== active);
      if (home && tabs.some((t) => t !== home && !t.url && t.group === name))
        tabs = tabs.filter((t) => t !== home);
      data.delete(group);
      groups = groups.filter((n) => n !== group);
      select(active);
      saveNames();
    } else if (a === "spaceNext" || a === "spacePrev") {
      if (groups.length > 1)
        activate(
          groups[
            (groups.indexOf(group) +
              (a === "spaceNext" ? 1 : -1) +
              groups.length) %
              groups.length
          ],
        );
    } else if (a === "group") {
      activate(groups[k]);
    } else if (a === "move") {
      if (!selected || !groups[k] || groups[k] === group) return true;
      if (!selected.url && tabs.some((t) => !t.url && t.group === groups[k])) {
        dismiss();
        toast("В этом пространстве уже есть начальная страница");
        return true;
      }
      selected.group = groups[k];
      if (selected === active) activate(group);
      else {
        dismiss();
        renderTabs();
        remember();
      }
      toast("Перенесено в «" + groups[k] + "»");
    } else return false;
    return true;
  }
  return { restore, serialize, track, badge, menu, editor, actHere, create };
})();
