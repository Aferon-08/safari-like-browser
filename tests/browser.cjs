const { _electron } = require("playwright"),
  assert = require("node:assert/strict"),
  http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const out = path.resolve("test-output");
fs.mkdirSync(out, { recursive: true });
const userDir = fs.mkdtempSync(out + "/data-");
let requests = [];
const server = http.createServer((req, res) => {
  requests.push({ path: req.url, gpc: req.headers["sec-gpc"] });
  if (req.url === "/file") {
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="lume-test.txt"',
    );
    return res.end("Lume Download");
  }
  if (req.url === "/favicon.ico") {
    res.writeHead(404);
    return res.end();
  }
  const title = req.url === "/two" ? "Вторая" : "Первая";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    "<!DOCTYPE html><title>" +
      title +
      '</title><style>body{background:#fff;color:#1b2539;margin:0;font:18px/1.6 Arial}nav{background:#cedff6;padding:15px}a{margin:15px}article{margin:auto;width:75%}input{padding:9px}</style><nav><a id="next" href="/two">Далее</a><a id="popup" target="_blank" href="/three">Новое окно</a><a id="file" href="/file">Скачать</a><input></nav><article><h1>' +
      title +
      "</h1>" +
      "<p>В этой статье мы проверяем работу браузера. Текст можно искать на странице, читать в специальном режиме, увеличивать и уменьшать масштаб. Проверка переходов между страницами и локальных данных.</p>".repeat(
        18,
      ) +
      "</article>",
  );
});
let app,
  page,
  base,
  errors = [],
  passed = 0;
function ok(title) {
  console.log("PASS", ++passed, title);
}
async function launch() {
  const start = performance.now();
  app = await _electron.launch({
    args: ["--user-data-dir=" + userDir, process.argv[2] || "."],
    timeout: 20000,
  });
  app.process().stdout.on("data", (b) => console.log(String(b)));
  app.process().stderr.on("data", (b) => {
    if (
      !/dbus|DevTools listening|GPU process|Autofill|WARNING:|SharedImageManager/.test(
        b.toString(),
      )
    )
      console.log("stderr", b.toString().slice(0, 400));
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(6500);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("JS", e.stack);
  });
  page.on("requestfailed", (r) => console.log("failed", r.url().slice(0, 120)));
  page.on("console", (m) => {
    if (m.type() === "error") console.log("console", m.text().slice(0, 400));
  });
  await page.waitForSelector(".chosen");
  console.log(
    "Launch to first tab (ms):",
    Math.round(performance.now() - start),
  );
}
const ui = (fn, ...a) => page.evaluate(fn, ...a);
const click = async (action) =>
  page
    .locator('[data-do="' + action + '"]:visible')
    .first()
    .click();
const key = (s) =>
  app.evaluate(({ BrowserWindow }, combo) => {
    const parts = combo.toLowerCase().split("+"),
      keyCode = parts.pop(),
      modifiers = parts.map((x) => (x === "control" ? "ctrl" : x));
    const wc = BrowserWindow.getFocusedWindow().webContents;
    wc.sendInputEvent({ type: "keyDown", keyCode, modifiers });
    wc.sendInputEvent({ type: "keyUp", keyCode, modifiers });
  }, s);
const wait = (fn) => page.waitForFunction(fn);
const shot = (name) =>
  process.env.QUICK && name !== "failed"
    ? Promise.resolve()
    : page.screenshot({ path: out + "/" + name + ".png" });
async function navigate(url) {
  await clickAddress(url);
  await wait(() => active.ready && !active.loading && !active.error);
}
async function clickAddress(url) {
  await page.locator("#address").click();
  await page.locator("#address").fill(url);
  await page.keyboard.press("Enter");
}
const js = (script) =>
  ui((s) => active.view.executeJavaScript(s, true), script);
async function test() {
  await launch();
  await page.waitForTimeout(300);
  await shot("home");
  assert.equal(await ui(() => prefs.layout), "vertical");
  ok("vertical layout");
  for (const input of [
    "https://user:password@example.com/",
    "user:password@example.com",
    "https://broken url",
    "file:///test",
    "javascript:alert(1)",
    "C:\\private\\file.txt",
  ]) {
    assert.equal(await ui((q) => parse(q), input), "");
  }
  await clickAddress("https://user:password@example.com/");
  await wait(() => !$("toast").hidden);
  assert(await ui(() => !active.url && !active.view && !choices.length));
  assert.equal(
    await ui(() => parse("пример.рф")),
    "https://xn--e1afmkfd.xn--p1ai/",
  );
  assert.equal(
    await ui(() => parse("https://example.org/a b")),
    "https://example.org/a%20b",
  );
  assert.equal(
    await ui(() => parse("поиск в сети")),
    "https://www.google.com/search?q=" + encodeURIComponent("поиск в сети"),
  );
  ok("reject credentials and local paths, accept IDNs, URL spaces and search");
  await navigate(base);
  assert(requests.some((x) => x.path === "/" && x.gpc === undefined));
  ok("GPC off until enabled");
  await page.waitForTimeout(500);
  await shot("site");
  assert.equal(await js("document.title"), "Первая");
  ok("HTTP navigation");
  assert.equal(
    await js('typeof require+" "+typeof process+" "+typeof desktop'),
    "undefined undefined undefined",
  );
  ok("isolated guest");
  await js("document.getElementById('next').click()");
  await wait(() => active.title === "Вторая" && !active.loading);
  await click("back");
  await wait(() => active.title === "Первая" && !active.loading);
  await click("forward");
  await wait(() => active.title === "Вторая" && !active.loading);
  ok("history back / forward");
  await page.bringToFront();
  await key("Control+l");
  await wait(() => document.activeElement.id === "address");
  await page.keyboard.type("abc");
  await wait(() => type === "suggest");
  await key("Escape");
  assert(await ui(() => prefs.width > 144));
  await click("sidebar");
  await wait(() => prefs.width === 84);
  await page.waitForTimeout(330);
  await click("sidebar");
  await wait(() => prefs.width > 144);
  ok("address shortcut and sidebar");
  await key("Control+t");
  await wait(() => tabs.length === 2);
  await click("new");
  await wait(() => tabs.length === 3);
  await shot("wide");
  await key("Control+w");
  await wait(() => tabs.length === 2);
  await key("Control+1");
  await wait(() => active.url.endsWith("/two"));
  await click("share");
  await click("bookmark");
  await click("saveBookmark");
  assert.equal(await ui(() => bookmarks.at(-1).title), "Вторая");
  ok("bookmarks");
  await click("page");
  await click("later");
  assert.equal(await ui(() => later.length), 1);
  ok("reading list");
  await key("Control+f");
  await page.locator("#query").fill("браузера");
  await wait(() => $("count").textContent.includes("18"));
  await page.locator("#query").fill("");
  await wait(() => $("count").textContent === "");
  await click("endFind");
  ok("find in page");
  await click("page");
  await click("reader");
  await page.waitForSelector("#reader article");
  await shot("read");
  await click("reader");
  ok("reader mode");
  await click("page");
  await click("toggle:dark");
  await page.waitForTimeout(800);
  await shot("dark");
  assert.equal(await js("!!document.querySelector('style.darkreader')"), true);
  await click("toggle:dark");
  await click("dismiss");
  ok("adaptive dark");
  await js("document.getElementById('popup').click()");
  await wait(() => active.url.endsWith("/three") && active.ready);
  ok("target blank");
  await key("Control+w");
  await wait(() => tabs.length === 2);
  await key("Control+Shift+t");
  await wait(() => active.ready && active.url.endsWith("/three"));
  ok("restore closed tab");
  await click("overview");
  await page.waitForSelector(".cards");
  await page.waitForTimeout(400);
  await shot("overview");
  await click("dismiss");
  await click("settings");
  await shot("settings");
  for (const layout of ["separate", "compact", "vertical"]) {
    await click("set:layout:" + layout);
    await page.waitForTimeout(250);
    assert.equal(await ui(() => body.dataset.layout), layout);
    await shot(layout);
  }
  ok("overview and 3 tab layouts");
  await click("privacy");
  await click("toggle:gpc");
  await click("dismiss");
  await navigate(base + "/privacy");
  assert(requests.some((x) => x.path === "/privacy" && x.gpc === "1"));
  await click("settings");
  await click("privacy");
  await click("toggle:gpc");
  await click("dismiss");
  await navigate(base + "/no-gpc");
  assert(requests.some((x) => x.path === "/no-gpc" && x.gpc === undefined));
  ok("GPC");
  await click("groups");
  await click("addGroup");
  await page.locator("#name").fill("Проект");
  await page.keyboard.press("Enter");
  await wait(() => group === "Проект");
  await click("groups");
  await click("group:0");
  await wait(() => group !== "Проект");
  ok("tab groups");
  await js("localStorage.setItem('check','public')");
  await key("Control+Shift+n");
  await page.waitForTimeout(1700);
  const priv = app
    .windows()
    .find((w) => w !== page && w.url().startsWith("file:"));
  assert(priv);
  await priv.waitForSelector(".privateintro");
  await priv.locator("#address").fill(base);
  await priv.keyboard.press("Enter");
  await priv.waitForFunction(() => active.ready && !active.loading);
  assert.equal(
    await priv.evaluate(() =>
      active.view.executeJavaScript("localStorage.getItem('check')"),
    ),
    null,
  );
  assert.equal(await priv.evaluate(() => historyList.length), 0);
  await priv.close();
  ok("private session isolated");
  await page.bringToFront();
  await app.evaluate(
    ({ session }, dir) =>
      session
        .fromPartition("persist:lume-home")
        .on("will-download", (_, item) =>
          item.setSavePath(dir + "/download.txt"),
        ),
    userDir,
  );
  await js("document.getElementById('file').click()");
  await wait(() => downloads[0]?.status === "completed");
  assert.equal(
    fs.readFileSync(userDir + "/download.txt", "utf8"),
    "Lume Download",
  );
  ok("download bytes");
  await click("menu");
  await click("laterList");
  await click("offline:0");
  await page.waitForSelector("#reader article");
  assert(
    (await page.locator("#reader").innerText()).includes("проверяем работу"),
  );
  await click("reader");
  ok("offline article");
  assert.equal(await ui(() => importBookmarks(exportBookmarks())), 0);
  assert.equal(
    await ui(() =>
      importBookmarks(
        '<a href="javascript:alert(1)">unsafe</a><a href="https://example.org/">A &amp; B</a>',
      ),
    ),
    1,
  );
  assert.equal(await ui(() => bookmarks.at(-1).title), "A & B");
  ok("HTML bookmark import, dedup, scheme guard");
  const before = await ui(() => active.id);
  await page.locator(".tab.chosen").click({ button: "right" });
  await click("pin");
  assert(await ui(() => active.pinned));
  ok("pin via context menu");
  await page.locator(".tab.chosen").click({ button: "right" });
  await click("toggleSound");
  await key("Control+w");
  await wait(() => closed[0]?.pinned && closed[0]?.muted);
  await key("Control+Shift+t");
  await wait(() => active.ready && active.pinned && active.view.isAudioMuted());
  ok("undo tab close preserves pin and mute");
  await page.locator(".tab.chosen").click({ button: "right" });
  await click("duplicate");
  await wait(() => active.ready);
  assert.notEqual(await ui(() => active.id), before);
  ok("duplicate");
  await click("page");
  await click("plus");
  await wait(() => active.view.getZoomFactor() > 1.05);
  await click("reset");
  await wait(() => active.view.getZoomFactor() === 1);
  await page.waitForTimeout(120);
  await click("dismiss");
  ok("zoom and reset");
  await js('fetch("https://www.google-analytics.com/trace").catch(()=>null)');
  await wait(() => stats["www.google-analytics.com"] > 0);
  ok("tracker filter");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getFocusedWindow().setSize(760, 530),
  );
  await page.waitForTimeout(380);
  assert(
    await ui(() => $("right").getBoundingClientRect().right <= innerWidth + 1),
  );
  await shot("small");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getFocusedWindow().setSize(1340, 870),
  );
  await page.waitForTimeout(350);
  ok("small window");
  await click("menu");
  await click("profiles");
  await click("addProfile");
  await page.locator("#name").fill("Работа");
  await page.keyboard.press("Enter");
  await wait(() => env.profiles.length === 2);
  const second = await app
    .waitForEvent("window", {
      predicate: (w) => w !== page && w.url().startsWith("file:"),
      timeout: 2800,
    })
    .catch(() =>
      app.windows().find((w) => w !== page && w.url().startsWith("file:")),
    );
  await second.waitForSelector("#home");
  assert.equal(await second.evaluate(() => historyList.length), 0);
  assert.notEqual(
    await second.evaluate(() => env.partition),
    await ui(() => env.partition),
  );
  await second.close();
  await page.bringToFront();
  await ui(() => call("profile", env.id));
  await page.waitForTimeout(500);
  for (const w of app.windows())
    if (w !== page && w.url().startsWith("file:")) await w.close();
  await page.bringToFront();
  ok("new profile and independent storage");
  await clickAddress("http://127.0.0.1:1/");
  await page.waitForSelector("#error:not([hidden])");
  ok("failed connection UI");
  assert.equal(await ui(() => active.url), "http://127.0.0.1:1/");
  await click("retry");
  await wait(() => active.error && !$("error").hidden);
  assert.equal(await ui(() => active.url), "http://127.0.0.1:1/");
  ok("retry targets the failed URL");
  await navigate(base + "/two");
  await page.waitForTimeout(500);
  await app.close();
  await launch();
  await wait(() => active.ready && !active.loading);
  assert.equal(await ui(() => active.url), base + "/two");
  assert.equal(await ui(() => later.length), 1);
  ok("restart and persistence");
  await click("settings");
  await click("toggle:restore");
  await click("dismiss");
  await navigate(base + "/no-restore");
  await wait(() => active.url.endsWith("/no-restore"));
  await key("Control+Shift+Delete");
  await click("confirmClear");
  await wait(() => type === "" && !historyList.length);
  assert.equal(await js("localStorage.getItem('check')"), null);
  ok("clear history and site data");
  await app.close();
  const persisted = JSON.parse(
    fs.readFileSync(userDir + "/browser.json", "utf8"),
  ).home;
  assert.equal(persisted.prefs.restore, false);
  assert.equal(persisted.session, undefined);
  assert.equal(persisted.history.length, 0);
  await launch();
  assert(await ui(() => tabs.length === 1 && !active.url && !prefs.restore));
  ok("disabled restore removes stored tabs and opens a clean start page");
  await ui(() => {
    for (let i = 0; i < 35; i++) addTab("", true);
    select(tabs.at(-1));
  });
  await wait(() => $("list").scrollTop > 0);
  await key("Control+1");
  await wait(() => active === tabs[0]);
  await key("Control+9");
  await wait(() => active === tabs.at(-1));
  assert(
    await ui(() => {
      const tab = document.querySelector(".chosen").getBoundingClientRect();
      const rail = $("list").getBoundingClientRect();
      return tab.top >= rail.top - 1 && tab.bottom <= rail.bottom + 1;
    }),
  );
  ok("36 tabs, vertical scrolling and keyboard switching");
  assert.deepEqual(errors, []);
  console.log("All checks passed", passed);
}
server.listen(0, "127.0.0.1", async () => {
  base = "http://127.0.0.1:" + server.address().port;
  try {
    await test();
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
    if (page && !page.isClosed()) {
      console.log(
        await ui(() => [
          type,
          active?.url,
          active?.ready,
          active?.loading,
          active?.error,
          document.activeElement.id,
          tabs.length,
        ]).catch(() => null),
      );
      await shot("failed").catch(() => {});
    }
  } finally {
    await app?.close().catch(() => {});
    server.close();
  }
});
