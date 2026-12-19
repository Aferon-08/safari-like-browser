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
  if (req.url === "/auth-return") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      res.setHeader("Content-Type", "text/html");
      res.end(
        "<title>Confirmation</title><script>if(window.opener)opener.postMessage(" +
          JSON.stringify(req.method + ":" + body) +
          ",location.origin)</script>",
      );
    });
    return;
  }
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
    args: [
      "--user-data-dir=" + userDir,
      ...(process.env.LUME_SOFTWARE ? ["--disable-gpu"] : []),
      process.argv[2] || ".",
    ],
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
  app.evaluate(({ BaseWindow }, combo) => {
    const parts = combo.toLowerCase().split("+"),
      keyCode = parts.pop(),
      modifiers = parts.map((x) => (x === "control" ? "ctrl" : x));
    const wc = BaseWindow.getFocusedWindow().webContents;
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
const js = async (script, target = page) =>
  app.evaluate(
    ({ webContents }, { id, script }) =>
      webContents.fromId(id).executeJavaScript(script, true),
    { id: await target.evaluate(() => active.view.id), script },
  );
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
  const homeId = await ui(() => active.id);
  await click("new");
  assert.deepEqual(await ui(() => [tabs.length, active.id]), [2, homeId]);
  await shot("wide");
  ok("only one start page in the workspace");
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
  const openerId = await ui(() => active.view.id);
  await js(`window.addEventListener('message',e=>{if(e.origin===location.origin)document.body.dataset.reply=e.data});
  const form=document.createElement('form'); form.action='/auth-return'; form.method='post';form.target='identity';
  form.innerHTML='<input name="step" value="one">'; document.body.append(form); form.submit();`);
  await wait(() => active.url.endsWith("/auth-return") && active.ready);
  assert(await js("!!window.opener"));
  assert.equal(
    await app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows().length),
    1,
  );
  await js("window.close()");
  await page.waitForFunction(
    (id) => active.view?.id === id && tabs.length === 2,
    openerId,
  );
  assert.equal(await js("document.body.dataset.reply"), "POST:step=one");
  ok("native named tab retains form POST, opener, message and self-close");
  const identity = http.createServer((req, res) => {
    res.setHeader("Content-Type", "text/html");
    res.end(
      `<title>Identity</title><script>opener.postMessage("signed", ${JSON.stringify(base)});window.close()</script>`,
    );
  });
  await new Promise((resolve) => identity.listen(0, "127.0.0.1", resolve));
  try {
    const origin = "http://127.0.0.1:" + identity.address().port;
    await js(`window.addEventListener('message',e=>{if(e.origin===${JSON.stringify(origin)})document.body.dataset.result=e.data});
      const login=window.open('about:blank','account');
      setTimeout(()=>login.location=${JSON.stringify(origin)},120); true`);
    await app.evaluate(
      ({ webContents }, id) =>
        webContents
          .fromId(id)
          .executeJavaScript(
            "new Promise(resolve=>{const timer=setInterval(()=>{if(document.body.dataset.result){clearInterval(timer);resolve(true)}},30);setTimeout(()=>{clearInterval(timer);resolve(false)},3500)})",
          ),
      openerId,
    );
    await page.waitForFunction(
      (id) => active.view?.id === id && tabs.length === 2,
      openerId,
    );
    assert.equal(await js("document.body.dataset.result"), "signed");
    assert.equal(
      await app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows().length),
      1,
    );
    ok(
      "cross-origin sign-in via about:blank and postMessage stays inside Lume",
    );
  } finally {
    identity.close();
  }
  await click("settings");
  await click("prefCategory:home");
  const toggle = page.locator('[data-do="toggle:startPage"]');
  const buttonRect = await toggle.boundingBox();
  await page.mouse.move(buttonRect.x + 30, buttonRect.y + 15);
  await page.mouse.down();
  await page.waitForTimeout(170);
  assert.deepEqual(await toggle.boundingBox(), buttonRect);
  await page.mouse.up();
  await click("dismiss");
  await key("Control+t");
  await page.waitForSelector("#quick");
  await page.locator("#quick").fill("test");
  await key("Escape");
  await wait(() => !type);
  assert.equal(await ui(() => tabs.length), 2);
  await key("Control+t");
  await page.locator("#quick").fill(base + "/quick");
  await page.keyboard.press("Enter");
  await wait(() => active.url.endsWith("/quick") && active.ready);
  await key("Control+w");
  await page.waitForFunction((id) => active.view?.id === id, openerId);
  await click("settings");
  await click("prefCategory:home");
  await click("toggle:startPage");
  await click("dismiss");
  ok(
    "stable switch rows, quick search opens on Enter and cancels without a tab",
  );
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
  await click("prefCategory:tabs");
  for (const layout of ["separate", "compact", "vertical"]) {
    await click("set:layout:" + layout);
    await page.waitForTimeout(250);
    assert.equal(await ui(() => body.dataset.layout), layout);
    await shot(layout);
  }
  ok("overview and 3 tab layouts");
  await click("prefCategory:security");
  await click("toggle:gpc");
  await click("dismiss");
  await navigate(base + "/privacy");
  assert(requests.some((x) => x.path === "/privacy" && x.gpc === "1"));
  await click("settings");
  await click("prefCategory:security");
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
  assert.equal(await ui(() => active.url), base + "/no-gpc");
  ok("workspace remembers its last active tab");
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
  assert.equal(await js("localStorage.getItem('check')", priv), null);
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
  await wait(() => active.ready && active.pinned && active.muted);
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
  await app.evaluate(({ BaseWindow }) =>
    BaseWindow.getFocusedWindow().setSize(760, 530),
  );
  await page.waitForTimeout(380);
  assert(
    await ui(() => $("right").getBoundingClientRect().right <= innerWidth + 1),
  );
  await shot("small");
  await app.evaluate(({ BaseWindow }) =>
    BaseWindow.getFocusedWindow().setSize(1340, 870),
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
  await page.waitForTimeout(600);
  const cacheId = await ui(() => active.id);
  await ui(() => addTab("", false));
  await page.waitForTimeout(500);
  assert(await ui((id) => !!tabs.find((t) => t.id === id).preview, cacheId));
  await app.close();
  await launch();
  assert(
    await ui(
      (id) =>
        tabs.some(
          (t) =>
            t.id === id &&
            !t.view &&
            t.preview?.startsWith("data:image/jpeg;base64,"),
        ),
      cacheId,
    ),
  );
  await ui((id) => select(tabs.find((t) => t.id === id)), cacheId);
  await wait(() => active.ready && !active.loading);
  assert.equal(await ui(() => active.url), base + "/two");
  ok("cold restore shows an inactive tab preview before the page loads");
  assert.equal(await ui(() => later.length), 1);
  ok("restart and persistence");
  await click("settings");
  await click("toggle:restore");
  assert.equal(fs.readdirSync(userDir + "/Previews").length, 0);
  ok("disabling session restore erases preview files");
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
  await ui((base) => {
    for (let i = 0; i < 35; i++)
      tabs.push({
        id: ++seq,
        title: "Example",
        group,
        url: base + "/" + i,
        pinned: false,
        muted: false,
      });
    select(tabs.at(-1));
  }, base);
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
  assert(
    await ui(() => {
      const cards = Array.from(document.querySelectorAll("#list .panorama"));
      return cards.every(
        (el, i) =>
          !cards[i + 2] ||
          el.offsetTop + el.offsetHeight <= cards[i + 2].offsetTop,
      );
    }),
  );
  ok(
    "36 tabs, non-overlapping rows, vertical scrolling and keyboard switching",
  );
  await app.close();
  const names = ["Вкладки", "Работа"];
  const items = Array.from({ length: 6 }, (_, i) => ({
    id: i + 1,
    title: "Проверка " + i,
    url: i === 2 ? base + "/two" : i === 5 ? "" : base + "/item" + i,
    group: names[+(i === 5)],
    pinned: i === 0,
    muted: false,
  }));
  fs.writeFileSync(
    userDir + "/browser.json",
    JSON.stringify({
      last: "home",
      profiles: [{ id: "home", name: "Тест" }],
      home: {
        prefs: { width: 236 },
        session: { items, active: 3, groups: names },
      },
    }),
  );
  await launch();
  await wait(() => active.ready && !active.loading);
  assert.deepEqual(
    await ui(() => [group, groups, active.id, current().length]),
    ["Личное", ["Личное", "Работа"], 3, 5],
  );
  const count = (selector) => page.locator(selector + ":visible").count();
  for (const action of ["overview", "sidebar", "new"])
    assert.equal(await count('[data-do="' + action + '"]'), 1);
  assert.equal(await count("#list .pinned + .pinRule + .panorama"), 1);
  ok("1.1 group migration, unique controls and pinned separator");
  for (const [size, width, columns] of [
    ["medium", 280, 2],
    ["large", 390, 3],
    ["small", 182, 1],
    ["compact", 84, 0],
    ["small", 182, 1],
  ]) {
    if (size === "compact" || (await ui(() => prefs.size === "compact")))
      await click("sidebar");
    else if (size !== "medium") {
      await click("tabTools");
      await click("set:size:" + size);
    }
    await page.waitForTimeout(430);
    assert.deepEqual(
      await ui(() => {
        const cards = [...document.querySelectorAll("#list .panorama")];
        const rail = document.querySelector("aside").getBoundingClientRect();
        return [
          prefs.size,
          rail.width,
          rail.left,
          rail.top,
          innerHeight - rail.height,
          cards.filter((c) => c.offsetTop === cards[0].offsetTop).length,
        ];
      }),
      [size, width, 0, 0, 0, columns],
    );
  }
  ok("flush sidebar, four sizes, grid columns and last expanded size");
  await click("settings");
  assert.equal(await count("#popover .settingsNav .item"), 9);
  await page.locator("#prefSearch").fill("масштаб");
  await page.selectOption('[data-pref="pageZoom"]', "125");
  await wait(() => active.view.getZoomFactor() > 1.2);
  await click("prefCategory:permissions");
  await click("toggle:noNotifications");
  await click("prefCategory:tabs");
  await click("toggle:previews");
  assert.equal(await count("#list .panorama"), 0);
  assert(await ui(() => !tabs.some((t) => t.preview)));
  await click("toggle:previews");
  await click("set:size:large");
  await click("prefCategory:web");
  await page.selectOption('[data-pref="popupPolicy"]', "block");
  await click("dismiss");
  assert.equal(await js("Notification.requestPermission()"), "denied");
  await js('window.open("/ignored")');
  await page.waitForTimeout(300);
  assert.equal(await ui(() => tabs.length), 6);
  ok(
    "settings search, zoom, preview privacy and blocked notifications and popups",
  );
  await key("Control+Shift+e");
  await click("group:1");
  await wait(() => group === "Работа" && active.id === 6);
  await click("groups");
  await click("renameSpace");
  await page.locator("#name").fill("Учёба");
  await click("spaceColor:4");
  await click("spaceMark:3");
  await click("create");
  await wait(() => group === "Учёба");
  await key("Control+Alt+Left");
  await wait(() => active.id === 3);
  await page.locator('#list [data-tab="1"]').click({ button: "right" });
  await click("move:1");
  await key("Control+Alt+Right");
  await wait(() => group === "Учёба");
  assert.deepEqual(
    await ui(() => [
      active.id,
      current().map((t) => t.id),
      current()[0].pinned,
    ]),
    [6, [1, 6], true],
  );
  ok("workspace shortcuts, rename, move a pinned tab, preserve active tab");
  await page.waitForTimeout(380);
  await app.close();
  const saved = JSON.parse(
    fs.readFileSync(userDir + "/browser.json", "utf8"),
  ).home;
  assert(!JSON.stringify(saved.session).includes("data:image/"));
  await launch();
  assert.deepEqual(
    await ui(() => [
      group,
      active.id,
      prefs.size,
      prefs.pageZoom,
      prefs.noNotifications,
      spaces.serialize()[1],
    ]),
    [
      "Учёба",
      6,
      "large",
      125,
      true,
      { name: "Учёба", color: 4, mark: 3, last: 6 },
    ],
  );
  await click("groups");
  await click("group:0");
  await wait(() => active.id === 3 && active.ready);
  assert.equal(await ui(() => active.url), base + "/two");
  await click("groups");
  await click("mergeSpace");
  await click("mergeInto:1");
  assert.deepEqual(
    await ui(() => [group, groups.length, current().length, active.id]),
    ["Учёба", 1, 6, 3],
  );
  ok(
    "settings and workspace persistence, restore and merge without losing tabs",
  );
  const external = async (url) => {
    const run = require("node:util").promisify(
      require("node:child_process").execFile,
    );
    await run(
      require("electron"),
      [
        "--user-data-dir=" + userDir,
        process.argv[2] || ".",
        "--open-url",
        "--",
        url,
      ],
      { timeout: 12000 },
    );
  };
  const original = await app.evaluate(({ BaseWindow }) =>
    BaseWindow.getAllWindows().map((w) => w.id),
  );
  await external(base + "/external?q=1&b=2");
  await wait(() => active.ready && active.url.endsWith("/external?q=1&b=2"));
  await external("file:///tmp/local");
  assert.equal(await ui(() => tabs.length), 7);
  assert.deepEqual(
    await app.evaluate(({ BaseWindow }) =>
      BaseWindow.getAllWindows().map((w) => w.id),
    ),
    original,
  );
  ok("external HTTP link reuses the existing window, local file ignored");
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
