// Small, disposable per-profile cache. No URLs or pictures in browser.json.
// Only the session-owning window may add files. Windows uses the user's DPAPI key.
const { safeStorage } = require("electron");
const fs = require("node:fs"),
  path = require("node:path");
const hash = (value) =>
  require("node:crypto").createHash("sha256").update(value).digest("hex");
const enabled = (ctx) =>
  !ctx.private &&
  ["restore", "previews", "savePreviews"].every(
    (k) => ctx.state.prefs?.[k] !== false,
  );
const key = (id, url) => hash(String(id) + "\n" + url);
const MAX = 80;
const jpg = "data:image/jpeg;base64,";
module.exports = function previews(root) {
  const pending = new Map();
  function directory(ctx) {
    return path.join(root, "Previews", hash(ctx.id));
  }
  function clear(ctx) {
    if (ctx.private) return;
    pending.delete(ctx.id);
    fs.rmSync(directory(ctx), { force: true, recursive: true });
  }
  function entries(ctx) {
    const dir = directory(ctx);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((s) => /^[0-9a-f]{64}$/.test(s));
  }
  function prune(ctx) {
    if (!enabled(ctx)) return clear(ctx);
    if (!ctx.primary) return;
    const current = new Set(
      (ctx.state.session?.items || [])
        .filter((t) => t.url)
        .map((t) => key(t.id, t.url)),
    );
    for (const name of pending.get(ctx.id)?.keys() || [])
      if (!current.has(name)) pending.get(ctx.id).delete(name);
    for (const name of entries(ctx))
      if (!current.has(name))
        fs.rmSync(path.join(directory(ctx), name), { force: true });
  }
  async function restore(ctx) {
    const out = {};
    if (
      !ctx.primary ||
      !enabled(ctx) ||
      !(await safeStorage.isAsyncEncryptionAvailable())
    )
      return out;
    prune(ctx);
    const files = new Set(entries(ctx));
    for (const t of ctx.state.session?.items || []) {
      if (!t.url) continue;
      const name = key(t.id, t.url);
      if (!files.has(name)) continue;
      try {
        const { result: pic } = await safeStorage.decryptStringAsync(
          await fs.promises.readFile(path.join(directory(ctx), name)),
        );
        if (pic.startsWith(jpg) && pic.length <= 240000) out[t.id] = pic;
      } catch {
        /* A corrupted or expired cache entry must not prevent startup. */
      }
    }
    return out;
  }
  async function put(ctx, id, url, pic) {
    if (
      !ctx.primary ||
      !enabled(ctx) ||
      !Number.isSafeInteger(id) ||
      !/^https?:\/\//i.test(url) ||
      !pic?.startsWith(jpg) ||
      pic.length > 240000
    )
      return;
    const dir = directory(ctx),
      name = key(id, url);
    const ticket = Symbol();
    if (!pending.has(ctx.id)) pending.set(ctx.id, new Map());
    const writes = pending.get(ctx.id);
    writes.set(name, ticket);
    try {
      if (!(await safeStorage.isAsyncEncryptionAvailable())) return;
      const encrypted = await safeStorage.encryptStringAsync(pic);
      if (!enabled(ctx) || pending.get(ctx.id)?.get(name) !== ticket) return;
      fs.mkdirSync(dir, { recursive: true });
      const list = entries(ctx);
      if (!list.includes(name) && list.length >= MAX) {
        const oldest = list
          .map((n) => [n, fs.statSync(path.join(dir, n)).mtimeMs])
          .sort((a, b) => a[1] - b[1]);
        for (const [n] of oldest.slice(0, list.length - MAX + 1))
          fs.rmSync(path.join(dir, n), { force: true });
      }
      fs.writeFileSync(path.join(dir, name), encrypted, { mode: 0o600 });
    } finally {
      if (writes.get(name) === ticket) writes.delete(name);
      if (!writes.size && pending.get(ctx.id) === writes)
        pending.delete(ctx.id);
    }
  }
  return Object.fromEntries(
    Object.entries({ clear, prune, put, restore }).map(([k, f]) => [
      k,
      async (...args) => {
        try {
          return await f(...args);
        } catch (e) {
          console.warn("Preview cache", e.code);
          return k === "restore" ? {} : undefined;
        }
      },
    ]),
  );
};
