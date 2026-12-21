// Only a version and progress reach the shell. The updater owns all files.
const updates = (() => {
  let state = { status: "idle" },
    hiddenVersion = "",
    warning = "";
  const note = $("updateNote");
  const enabled = () => env.windows && !env.private;
  function label() {
    const v = state.version;
    return (
      {
        available: "Доступна Lume " + v,
        ready: "Lume " + v + " готова к установке",
        checking: "Проверяем обновления…",
        downloading: "Загрузка Lume " + v + " · " + (state.percent || 0) + " %",
        current: "Установлена последняя версия",
        offline: "Не удалось подключиться к GitHub",
        limited: "Лимит запросов GitHub. Попробуйте позже",
        invalid: "Проверка обновления не пройдена",
        storage: "Не удалось сохранить установщик",
        error: "Проверка временно недоступна",
      }[state.status] || "Lume " + env.version
    );
  }
  function offered() {
    return ["available", "ready", "downloading"].includes(state.status);
  }
  function receive(data) {
    if (!enabled()) return;
    const progress =
      state.status === "downloading" && data.status === "downloading";
    state = data;
    warning = "";
    const visible = offered() && state.version !== hiddenVersion;
    body.classList.toggle("hasUpdate", visible);
    note.hidden = !visible;
    if (visible) {
      note.innerHTML =
        '<button class="updateLink" data-do="update:show" title="' +
        esc(label()) +
        '">' +
        ico(state.status === "ready" ? "BadgeCheck" : "CircleArrowDown", 21) +
        "<span>" +
        esc(label()) +
        "</span></button>" +
        button("update:later", "X", "Напомнить при следующем запуске", "", 14);
    }
    if (progress && $("updateMeter")) {
      $("updateMeter").value = state.percent || 0;
      $("updateText").textContent = label();
    } else if (
      $("updateText") ||
      (type === "settings" && state.status === "available")
    )
      preferences.refresh();
  }
  function menu() {
    if (!enabled() || !offered()) return "";
    return item("update:show", "CircleArrowDown", label());
  }
  function section(groupBox, sw) {
    if (!enabled()) return "";
    const status = state.status;
    const loading = status === "downloading";
    const ready = status === "ready";
    const busy = loading || status === "checking";
    const portable = state.installed === false;
    const download = status === "available" && !portable;
    const description =
      warning ||
      (ready
        ? "Установим при следующем запуске. Можно перезапустить Lume сейчас."
        : loading
          ? "После загрузки Lume проверит файл и предложит перезапуск."
          : portable
            ? "Версия из ZIP. Скачайте новый архив на странице релиза."
            : download
              ? "Установщик для Windows x64 будет проверен перед запуском."
              : status === "invalid"
                ? "Установка отменена. Проверьте выпуск на GitHub."
                : status === "storage"
                  ? "Проверьте свободное место и права доступа к папке программы."
                  : "Стабильные выпуски с GitHub · Windows x64");
    const action = ready
      ? "restart"
      : download
        ? "download"
        : status === "available"
          ? "release"
          : "check";
    const text = ready
      ? "Перезапустить"
      : download
        ? "Загрузить"
        : status === "available"
          ? "Открыть релиз"
          : "Проверить";
    return groupBox(
      "Обновления",
      '<div class="prefRow releaseRow"><div><b id="updateText" role="status">' +
        esc(label()) +
        "</b><small>" +
        esc(description) +
        "</small>" +
        (loading
          ? '<progress id="updateMeter" value="' +
            (state.percent || 0) +
            '" max="100" aria-label="Загрузка обновления"></progress>'
          : "") +
        "</div>" +
        (busy
          ? ico("RefreshCw", 18)
          : '<button class="blue" data-do="update:' +
            action +
            '">' +
            text +
            "</button>") +
        "</div>",
      ready ? item("update:cancel", "X", "Отменить установку") : "",
      sw(
        "checkUpdates",
        "Проверять обновления",
        "При открытии Lume и затем каждые 6 часов.",
      ),
      portable
        ? ""
        : sw(
            "autoUpdate",
            "Обновлять автоматически при запуске",
            "Перед открытием первого окна. Загрузка может занять несколько минут.",
          ),
      item("update:release", "ExternalLink", "Все выпуски на GitHub"),
    );
  }
  async function action(key) {
    if (!enabled()) return;
    if (key === "show") return preferences.open("about");
    if (key === "later") {
      hiddenVersion = state.version;
      receive(state);
      return;
    }
    if (key === "release") {
      dismiss();
      addTab(
        "https://github.com/Aferon-08/safari-like-browser/releases/latest",
      );
      return;
    }
    if (key === "restart") await snapshot();
    hiddenVersion = "";
    const reason = await call("update", key).catch(() => "error");
    if (reason && reason !== "ok") {
      warning =
        reason === "windows"
          ? "Сначала закройте остальные окна Lume."
          : reason === "downloads"
            ? "Дождитесь завершения загрузок."
            : "Повторите попытку или откройте Lume заново.";
      preferences.refresh();
    }
  }
  return { receive, action, section, menu };
})();
