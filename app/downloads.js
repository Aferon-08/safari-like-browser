"use strict";

// Gecko reports bytes, not kilobytes. Keep the same thresholds for the
// transferred amount, the total size and the measured bytes per second.
const downloadUnits = (() => {
  const units = ["Б", "КБ", "МБ", "ГБ", "ТБ"];
  const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
  function size(bytes) {
    let i = 0,
      value = Math.max(0, Number(bytes) || 0);
    while (value >= 1024 && i < units.length - 1) {
      value /= 1024;
      i++;
    }
    return number.format(value) + " " + units[i];
  }
  function remaining(bytes, speed) {
    if (!(speed > 0)) return "Оценка времени…";
    const s = Math.ceil(bytes / speed);
    if (s <= 0) return "Завершение…";
    const h = Math.floor(s / 3600),
      m = Math.floor(s / 60) % 60;
    if (h) return "Осталось " + h + " ч" + (m ? " " + m + " мин" : "");
    if (m)
      return "Осталось " + m + " мин" + (s % 60 ? " " + (s % 60) + " с" : "");
    return "Осталось " + s + " с";
  }
  return { size, remaining };
})();

const downloadPanel = (() => {
  const { size, remaining } = downloadUnits;
  const files = new Map();
  const pending = new Set();
  const stallTimers = new Map();
  const active = (d) => d.status === "progressing" || d.status === "starting";
  const labels = {
    completed: "Загружено",
    interrupted: "Не удалось загрузить",
    cancelled: "Отменено",
    missing: "Файл перемещён или удалён",
    blocked: "Загрузка заблокирована",
    paused: "На паузе",
    starting: "Подключение…",
    progressing: "Загрузка",
  };
  function busy() {
    for (const d of files.values()) if (active(d)) return true;
    return false;
  }
  function buttonFor(action, icon, title, d) {
    return button("file:" + action + ":" + d.id, icon, title, "fileAction", 16);
  }
  function actions(d) {
    const btn = (...args) => buttonFor(...args, d);
    if (active(d) || d.status === "paused") {
      const toggle =
        d.status === "paused"
          ? btn("resume", "Play", "Продолжить")
          : btn(
              "pause",
              "Pause",
              d.canPause
                ? "Приостановить"
                : "Пауза недоступна для этой загрузки",
            );
      return toggle + btn("cancel", "X", "Отменить загрузку");
    }
    if (d.status === "completed")
      return (
        btn("open", "ArrowUpRight", "Открыть файл") +
        btn("show", "FolderOpen", "Показать в папке") +
        btn("remove", "Trash2", "Убрать из списка или удалить файл")
      );
    if (d.status === "blocked") return "";
    return (
      (d.canRetry && ["interrupted", "cancelled"].includes(d.status)
        ? btn("retry", "RotateCw", "Загрузить снова")
        : "") + btn("forget", "Trash2", "Убрать из списка")
    );
  }
  function rowFor(d) {
    const row = document.createElement("article");
    row.className = "fileRow";
    row.id = "transfer-" + d.id;
    row.innerHTML =
      '<div class="fileLine"><div class="fileIcon"></div>' +
      '<div class="fileInfo"><bdi class="fileName"></bdi><small class="fileAmount"></small></div>' +
      '<div class="fileActions"></div></div>' +
      '<div class="fileProgress"><progress max="100"></progress>' +
      '<div class="fileStats"><span></span><span></span><span></span></div></div>';
    const name = row.querySelector(".fileName");
    name.title = name.textContent = d.name;
    row.querySelector("progress").setAttribute("aria-label", d.name);
    return row;
  }
  function patch(d) {
    if (type !== "downloads") return;
    const list = $("fileList");
    let row = $("transfer-" + d.id);
    if (!row) {
      row = rowFor(d);
      list.prepend(row);
    }
    const live = active(d),
      paused = d.status === "paused",
      done = d.status === "completed";
    const amount = row.querySelector(".fileAmount");
    const stat = row.querySelector(".fileStats").children;
    const bar = row.querySelector("progress");
    const controls = row.querySelector(".fileActions");
    // Keep controls mounted during progress updates, including between
    // pointerdown and click or while a keyboard user is tabbing through them.
    if (row.dataset.state !== d.status) {
      row.dataset.state = d.status;
      row.querySelector(".fileIcon").innerHTML = ico(
        done
          ? "FileText"
          : paused
            ? "Pause"
            : live
              ? "ArrowDown"
              : d.status === "blocked"
                ? "ShieldAlert"
                : "CircleAlert",
        19,
      );
      controls.innerHTML = actions(d);
      row.querySelector(".fileProgress").hidden = !live && !paused;
      row.querySelector(".filePrompt")?.remove();
    }
    const known = d.total > 0;
    if (live || paused) {
      const ratio = known ? Math.min(100, (100 * d.received) / d.total) : null;
      amount.textContent =
        size(d.received) + (known ? " из " + size(d.total) : " скачано");
      if (known) bar.value = ratio;
      else bar.removeAttribute("value");
      stat[0].textContent = paused
        ? "На паузе"
        : d.speed > 0
          ? size(d.speed) + "/с"
          : d.status === "starting"
            ? "Подключение…"
            : "Ожидание данных…";
      stat[1].textContent = paused
        ? ""
        : known
          ? remaining(d.total - d.received, d.speed)
          : "Размер неизвестен";
      stat[2].textContent = known ? Math.floor(ratio) + "%" : "";
    } else {
      amount.textContent =
        labels[d.status] + (done ? " · " + size(d.received) : "");
    }
    for (const btn of controls.children) {
      const pause = btn.dataset.do.startsWith("file:pause:");
      btn.disabled = pending.has(d.id) || (pause && !d.canPause);
      if (pause)
        btn.title = d.canPause
          ? "Приостановить"
          : "Пауза недоступна для этой загрузки";
    }
  }
  function summary() {
    document.querySelector(".dl")?.classList.toggle("busy", busy());
    if (type === "downloads") {
      $("noFiles").hidden = files.size !== 0;
      $("fileCount").textContent = files.size || "";
      position();
    }
  }
  function open(el) {
    const html =
      '<div class="heading"><strong>Загрузки</strong><small id="fileCount"></small>' +
      button("file:folder", "FolderOpen", "Открыть папку загрузок", "", 17) +
      button("dismiss", "X", "Закрыть", "", 16) +
      '</div><div id="fileList"></div><div id="noFiles">' +
      empty("Загрузок пока нет") +
      "</div>";
    show("downloads", el, html, "filePanel");
    for (const d of files.values()) patch(d);
    summary();
  }
  function update(d, started) {
    const old = files.get(d.id);
    files.set(d.id, d);
    // A connection can go quiet without an intervening Gecko state update.
    // Do not keep predicting a finish time from a stale transfer rate.
    clearTimeout(stallTimers.get(d.id));
    stallTimers.delete(d.id);
    if (active(d) && d.speed > 0)
      stallTimers.set(
        d.id,
        setTimeout(() => {
          stallTimers.delete(d.id);
          d.speed = 0;
          patch(d);
        }, 5000),
      );
    if (
      started &&
      prefs.autoDownloads &&
      (!type || type === "suggest") &&
      $("overview").hidden &&
      !body.classList.contains("video")
    )
      open(document.querySelector(".dl"));
    else patch(d);
    if (!old || old.status !== d.status) summary();
    if (
      old &&
      old.status !== "completed" &&
      d.status === "completed" &&
      prefs.notifyDownload &&
      type !== "downloads"
    )
      toast("Загружено · " + d.name);
  }
  function remove(id) {
    clearTimeout(stallTimers.get(id));
    stallTimers.delete(id);
    files.delete(id);
    $("transfer-" + id)?.remove();
    summary();
  }
  async function act(action, id) {
    const row = $("transfer-" + id);
    if (action === "remove" || action === "keep") {
      const prompt = row.querySelector(".filePrompt");
      pop.querySelector(".filePrompt")?.remove();
      if (!prompt && action === "remove") {
        const option = (a, title) =>
          '<button data-do="file:' + a + ":" + id + '">' + title + "</button>";
        row.insertAdjacentHTML(
          "beforeend",
          '<div class="filePrompt"><small>Удаление с диска нельзя отменить.</small><div>' +
            option("keep", "Отмена") +
            option("forget", "Убрать из списка") +
            option("delete", "Удалить с диска") +
            "</div></div>",
        );
        row.querySelector(".filePrompt button").focus();
      }
      position();
      return;
    }
    if (pending.has(id)) return;
    pending.add(id);
    if (row) patch(files.get(id));
    try {
      await call("download", action, id);
    } catch {
      toast(
        action === "delete"
          ? "Не удалось удалить файл. Возможно, он открыт."
          : "Не удалось выполнить действие с загрузкой",
      );
    } finally {
      pending.delete(id);
      if (files.has(id)) patch(files.get(id));
    }
  }
  return { open, act, busy, update, remove };
})();
