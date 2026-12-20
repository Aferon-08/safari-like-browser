// A single writer per Gecko profile. Never write back into Electron's browser.json.
import { AsyncShutdown } from "resource://gre/modules/AsyncShutdown.sys.mjs";
import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
const dir = PathUtils.profileDir;
const path = (name) => PathUtils.join(dir, name);
const root =
  PathUtils.filename(PathUtils.parent(dir)) === "Gecko"
    ? PathUtils.parent(PathUtils.parent(dir))
    : dir;
const indexPath = PathUtils.join(root, "lume-profiles.json");
const id = root === dir ? "home" : PathUtils.filename(dir);
const listeners = new Set();
const allowed = /^(home|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/i;
let prefs,
  state,
  profiles,
  indexReady,
  sequence = Promise.resolve(),
  protectedImages = {},
  epoch = 0;
const keys = new Set([
  "session",
  "prefs",
  "spaces",
  "bookmarks",
  "history",
  "later",
  "stats",
]);
async function read(file, fallback) {
  if (!(await IOUtils.exists(file))) return fallback;
  try {
    return await IOUtils.readJSON(file);
  } catch {
    await IOUtils.copy(file, file + ".backup-" + Date.now());
    return fallback;
  }
}
function queue(file, value) {
  const snapshot = JSON.stringify(value);
  sequence = sequence
    .then(() => IOUtils.writeUTF8(file, snapshot, { tmpPath: file + ".tmp" }))
    .catch((e) => console.error("Lume storage", e.name));
  return sequence;
}
async function init() {
  const previous = await read(PathUtils.join(root, "browser.json"), {});
  const idx = await read(indexPath, previous);
  profiles = (idx.profiles || []).filter(
    (p) => allowed.test(p.id) && typeof p.name === "string",
  );
  if (!profiles.some((p) => p.id === id))
    profiles.unshift({ id, name: "Личный" });
  await queue(indexPath, { profiles, last: id });
  const imported = Object.fromEntries(
    Object.entries(previous[id] || {}).filter(([k]) => keys.has(k)),
  );
  // 1.x counted individual requests, Gecko counts pages with blocks.
  delete imported.stats;
  state = await read(path("lume.json"), imported);
  if (state.prefs?.restore === false) delete state.session;
  prefs = state.prefs || {};
  applyPreferences();
  protectedImages = await read(path("lume-previews.json"), {});
  prune();
  await queue(path("lume.json"), state);
  AsyncShutdown.profileBeforeChange.addBlocker(
    "Lume: finish saving browser state",
    () => sequence,
  );
}
function applyPreferences() {
  const p = Services.prefs;
  p.setBoolPref("privacy.trackingprotection.enabled", prefs.block !== false);
  p.setBoolPref("privacy.globalprivacycontrol.enabled", !!prefs.gpc);
  p.setBoolPref("places.history.enabled", prefs.saveHistory !== false);
  p.setBoolPref("browser.download.alwaysOpenPanel", false);
  p.setBoolPref("dom.disable_open_during_load", true);
  for (const [option, flag] of Object.entries({
    camera: "noMedia",
    microphone: "noMedia",
    geo: "noLocation",
    "desktop-notification": "noNotifications",
    clipboard: "noClipboard",
  })) {
    p.setIntPref("permissions.default." + option, prefs[flag] ? 2 : 0);
  }
}
function save(store, key, value) {
  if (!keys.has(key)) return;
  if (key === "session" || key === "spaces") {
    if (
      !store.primary ||
      (key === "session" && store.state.prefs?.restore === false)
    )
      return;
  }
  store.state[key] = value;
  if (store.private) return;
  if (key === "prefs") {
    prefs = value;
    if (!prefs.restore) delete state.session;
    applyPreferences();
  }
  if (key === "session" || key === "prefs") prune();
  queue(path("lume.json"), state);
  if (key !== "session")
    for (const s of listeners) if (s !== store) s.send("sync", key, value);
}
function keepImages() {
  return ["savePreviews", "restore", "previews"].every(
    (k) => prefs[k] !== false,
  );
}
function prune(removeAll = false) {
  const before = Object.keys(protectedImages).length;
  const items = new Map(
    state.session?.items?.map((t) => [String(t.id), t.url]),
  );
  if (!keepImages() || removeAll) {
    epoch++;
    protectedImages = {};
  }
  for (const [key, img] of Object.entries(protectedImages)) {
    if (!items.get(key) || items.get(key) !== img.url)
      delete protectedImages[key];
  }
  if (before !== Object.keys(protectedImages).length)
    queue(path("lume-previews.json"), protectedImages);
}
const LABEL = "Lume tab previews";
async function protect(value, decrypt) {
  if (AppConstants.platform === "win") {
    const vault = Cc["@mozilla.org/security/oskeystore;1"].getService(
      Ci.nsIOSKeyStore,
    );
    if (decrypt)
      return new TextDecoder().decode(
        Uint8Array.from(await vault.asyncDecryptBytes(LABEL, value)),
      );
    if (!(await vault.asyncSecretAvailable(LABEL)))
      await vault.asyncGenerateSecret(LABEL);
    return vault.asyncEncryptBytes(
      LABEL,
      Array.from(new TextEncoder().encode(value)),
    );
  }
  const sdr = Cc["@mozilla.org/security/sdr;1"].getService(
    Ci.nsISecretDecoderRing,
  );
  return decrypt ? sdr.decryptString(value) : sdr.encryptString(value);
}
async function put(store, key, url, pic) {
  if (
    !store.primary ||
    store.private ||
    !keepImages() ||
    !Number.isSafeInteger(key) ||
    !/^https?:\/\//.test(url) ||
    !pic?.startsWith("data:image/jpeg;base64,") ||
    pic.length > 200000
  )
    return;
  const token = epoch;
  const data = await protect(pic, false);
  if (token !== epoch || !keepImages() || !store.primary) return;
  protectedImages[key] = { data, url, time: Date.now() };
  const entries = Object.keys(protectedImages).sort(
    (a, b) => protectedImages[b].time - protectedImages[a].time,
  );
  for (const k of entries.slice(80)) delete protectedImages[k];
  return queue(path("lume-previews.json"), protectedImages);
}
async function recover() {
  const cached = {};
  for (const [key, entry] of Object.entries(protectedImages)) {
    try {
      const image = await protect(entry.data, true);
      if (image.startsWith("data:image/jpeg;base64,")) cached[key] = image;
    } catch {
      /* Stale keys never prevent profile startup. */
    }
  }
  return cached;
}
export async function connect(isPrivate, send) {
  await (indexReady ??= init());
  const client = {
    primary: !isPrivate && !listeners.size,
    private: isPrivate,
    send,
    id,
    get profiles() {
      return isPrivate ? [] : profiles;
    },
    state: isPrivate
      ? { prefs: { ...prefs }, bookmarks: [], history: [], later: [] }
      : state,
    save: (k, v) => save(client, k, v),
    preview: (...args) => put(client, ...args),
    async data() {
      return {
        profiles: client.profiles,
        id,
        state: {
          ...client.state,
          session: client.primary ? state.session : null,
        },
        cached: client.primary ? await recover() : {},
      };
    },
    clear() {
      if (!isPrivate) {
        prune(true);
        for (const s of listeners) s.send("clearPreviews");
      }
    },
    async changeProfile(key, create) {
      if (isPrivate) return;
      let idx = await read(indexPath, { profiles });
      if (create) {
        const name = String(key).trim().slice(0, 60);
        if (!name) return;
        key = Services.uuid.generateUUID().toString().slice(1, -1);
        idx.profiles.push({ id: key, name });
      }
      if (!allowed.test(key) || !idx.profiles.some((p) => p.id === key)) return;
      profiles = idx.profiles;
      await queue(indexPath, { profiles, last: key });
      for (const s of listeners) s.send("profiles", profiles);
      return key;
    },
    close() {
      if (listeners.delete(client) && client.primary) {
        client.primary = false;
        const next = [...listeners][0];
        if (next) next.primary = true;
      }
    },
  };
  if (!isPrivate) listeners.add(client);
  return client;
}
