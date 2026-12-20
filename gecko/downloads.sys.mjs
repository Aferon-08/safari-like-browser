// Only the chrome process owns Download objects and file paths. A shell can
// issue commands for opaque IDs from its own normal or private download list.
import { Downloads } from "resource://gre/modules/Downloads.sys.mjs";

const pending = new WeakSet();
function state(d) {
  if (d.hasBlockedData || d.error?.becauseBlocked) return "blocked";
  if (d.succeeded)
    return d.deleted || !d.target.exists ? "missing" : "completed";
  if (d.error) return "interrupted";
  if (d.canceled) return d.hasPartialData ? "paused" : "cancelled";
  return d.stopped ? "starting" : "progressing";
}

export function watchDownloads(win, privateMode, send) {
  // Retire Gecko's first-use coach mark as well as its ordinary auto-panel.
  // Security, reputation and multiple-download prompts still belong to Gecko.
  for (const [pref, value] of [
    ["browser.download.panel.shown", true],
    ["browser.download.alwaysOpenPanel", false],
  ]) {
    if (
      !Services.prefs.prefIsLocked(pref) &&
      Services.prefs.getBoolPref(pref, !value) !== value
    )
      Services.prefs.setBoolPref(pref, value);
  }
  const byId = new Map(),
    ids = new WeakMap();
  let list,
    next = 0,
    live = true,
    restoring = true;
  function changed(d, added = false) {
    const id = ids.get(d);
    if (!live || !id) return;
    const status = state(d);
    const done = status === "completed";
    const total = d.hasProgress && d.totalBytes > 0 ? d.totalBytes : null;
    const received = done ? (d.target.size ?? d.currentBytes) : d.currentBytes;
    send(
      "download",
      {
        id,
        name: PathUtils.filename(d.target.path),
        status,
        received,
        total,
        speed: d.speed,
        canPause: !d.stopped && d.hasPartialData,
        canRetry: !d.source.isDataURICleared && !d.hasBlockedData,
      },
      added &&
        !restoring &&
        !d.succeeded &&
        !d.canceled &&
        !d.error &&
        !win.document.hidden &&
        Services.wm.getMostRecentWindow("navigator:browser") === win,
    );
  }
  const view = {
    onDownloadAdded(d) {
      if (ids.has(d)) return;
      const id = String(++next);
      byId.set(id, d);
      ids.set(d, id);
      changed(d, true);
    },
    onDownloadChanged(d) {
      changed(d);
    },
    onDownloadRemoved(d) {
      const id = ids.get(d);
      byId.delete(id);
      ids.delete(d);
      if (live && id) send("downloadRemoved", id);
    },
  };
  const ready = Downloads.getList(
    privateMode ? Downloads.PRIVATE : Downloads.PUBLIC,
  ).then(async (value) => {
    if (!live) return;
    list = value;
    await list.addView(view);
    restoring = false;
  });

  async function command(action, id) {
    await ready;
    if (!live) return;
    if (action === "folder") {
      const folder = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      folder.initWithPath(await Downloads.getPreferredDownloadsDirectory());
      folder.launch();
      return;
    }
    const d = byId.get(id);
    if (!d || pending.has(d)) return;
    pending.add(d);
    try {
      const status = state(d);
      switch (action) {
        case "pause":
          if (status === "progressing" && d.hasPartialData) await d.cancel();
          break;
        case "resume":
        case "retry":
          if (
            ["paused", "interrupted", "cancelled"].includes(status) &&
            !d.source.isDataURICleared
          ) {
            // start() settles only when the entire transfer ends. The view
            // reports failures, and must allow another pause immediately.
            d.start().catch(() => changed(d));
          }
          break;
        case "cancel":
          if (
            ["starting", "paused", "progressing", "interrupted"].includes(
              status,
            )
          ) {
            await d.cancel();
            await d.removePartialData();
          }
          break;
        case "open":
        case "show":
        case "delete":
          if (status !== "completed") break;
          await d.refresh();
          if (state(d) !== "completed") break;
          if (action === "open") await d.launch({ useSystemDefault: true });
          else if (action === "show") await d.showContainingDirectory();
          else {
            await d.manuallyRemoveData();
            await list.remove(d);
          }
          break;
        case "forget":
          if (
            !["completed", "missing", "interrupted", "cancelled"].includes(
              status,
            )
          )
            break;
          await d.finalize(!d.succeeded);
          await list.remove(d);
          break;
      }
    } finally {
      pending.delete(d);
      changed(d);
    }
  }
  return {
    ready,
    command,
    close() {
      live = false;
      list?.removeView(view);
      byId.clear();
    },
  };
}
