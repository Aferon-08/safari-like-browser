const { _electron } = require("playwright");
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
const assert = require("node:assert/strict");
const dir = path.resolve("test-output");
fs.mkdirSync(dir, { recursive: true });
const scale = Number(process.env.LUME_SCALE || 1);
const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (req.url === "/other")
    return res.end(
      '<title>Северное сияние</title><body style="background:#04bb41">',
    );
  if (req.url === "/image") {
    res.setHeader("Content-Type", "image/svg+xml");
    return res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="500"><rect width="100%" height="100%" fill="#dd22cc"/></svg>',
    );
  }
  res.end(`<!doctype html><title>Бирюзовый берег и скалы</title><style>
    body{margin:0;background:#f8f8f8;height:450vh}
    header{height:100px;background:linear-gradient(to right,#db2112 50%, #fac500 50%)}
    section{height:45vh;background:#113fee}footer{height:100vh;background:#998cf1}
    img{display:block;width:160px;height:40vh}
    main{position:absolute;inset:0 20% 0 auto;width:55%;top:140px;height:400vh;background:repeating-linear-gradient(#136971 0 24px,#15517e 24px 48px)}
    </style><header></header><section></section><img><footer></footer><main></main>`);
});
let app,
  page,
  passed = 0;
const errors = [];
const ui = (fn, a) => page.evaluate(fn, a);
const js = async (script, target = page) =>
  app.evaluate(
    ({ webContents }, { id, script }) =>
      webContents.fromId(id).executeJavaScript(script, true),
    { id: await target.evaluate(() => active.view.id), script },
  );
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (msg) => console.log("PASS", ++passed, msg);
const click = (selector) =>
  page
    .locator(selector + ":visible")
    .first()
    .click();
const pixel = ([id, x, y]) =>
  Array.from(
    document.getElementById(id).getContext("2d").getImageData(x, y, 1, 1).data,
  );
const samples = async () =>
  Promise.all(
    [
      ["edgeTop", 15, 2],
      ["edgeTop", 66, 2],
      ["edgeLeft", 4, 24],
      ["edgeLeft", 4, 58],
    ].map((v) => ui(pixel, v)),
  );
async function color(point, rgb) {
  const started = Date.now();
  do {
    const c = await ui(pixel, point);
    if (rgb.every((n, i) => Math.abs(n - c[i]) < 15)) return;
    await pause(40);
  } while (Date.now() - started < 3500);
  throw Error(
    "Unexpected edge " +
      point +
      " wanted " +
      rgb +
      " got " +
      JSON.stringify(await samples()),
  );
}
const red = [219, 33, 18, 255],
  blue = [17, 63, 238, 255],
  green = [4, 187, 65, 255],
  clear = [0, 0, 0, 0];
const A = ["edgeTop", 15, 2],
  B = ["edgeTop", 66, 2],
  C = ["edgeLeft", 4, 24],
  D = ["edgeLeft", 4, 58];
async function metrics(on) {
  await ui((on) => {
    prefs.glass = on;
    apply();
  }, on);
  await pause(1300);
  const cpu = () =>
    app.evaluate(({ app }) =>
      app.getAppMetrics().map((m) => [m.pid, m.cpu.cumulativeCPUUsage]),
    );
  const before = new Map(await cpu()),
    start = performance.now();
  const captures = () => app.evaluate(() => global.stripCaptures);
  const calls = await captures();
  await pause(3000);
  const after = await cpu();
  let time = 0;
  for (const [pid, t] of after)
    if (before.has(pid)) time += t - before.get(pid);
  const idle = (100000 * time) / (performance.now() - start);
  console.log("idle", on, {
    cpuPercentOfOneCore: +idle.toFixed(2),
    stripCaptures: (await captures()) - calls,
  });
  await ui(() => {
    window.framesMs = [];
    window.rafStart = performance.now();
    window.measure = true;
    const tick = (t) => {
      if (!window.measure) return;
      window.framesMs.push(t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await js(
    "new Promise(resolve=>{let start;function step(t){start??=t;scrollTo(0,480*(1-Math.cos((t-start)*Math.PI/1500)));if(t-start<3000)requestAnimationFrame(step);else resolve(true)} requestAnimationFrame(step)})",
  );
  const split = await ui(() => window.framesMs.length);
  for (let i = 0; i < 2; i++) {
    await ui(() => act("sidebar"));
    await pause(380);
    await ui(() => act("menu", document.querySelector('[data-do="menu"]')));
    await pause(250);
    await ui(() => dismiss());
    await pause(200);
    await ui(() => select(tabs[1]));
    await pause(330);
    await ui(() => select(tabs[0]));
    await pause(330);
  }
  const stamps = await ui(() => {
    window.measure = false;
    return window.framesMs;
  });
  function stats(s) {
    const d = s
      .slice(1)
      .map((t, i) => t - s[i])
      .sort((a, b) => a - b);
    return {
      rafPerSec: +((1000 * d.length) / (s.at(-1) - s[0])).toFixed(1),
      p95Ms: +d[Math.floor(d.length * 0.95)].toFixed(1),
      worstMs: +d.at(-1).toFixed(1),
    };
  }
  console.log(
    "glass",
    on,
    JSON.stringify({
      scroll: stats(stamps.slice(0, split)),
      controls: stats(stamps.slice(split)),
    }),
  );
}
async function run() {
  const url = "http://127.0.0.1:" + server.address().port;
  const user = fs.mkdtempSync(path.join(dir, "panels-"));
  app = await _electron.launch({
    args: [
      "--user-data-dir=" + user,
      "--force-device-scale-factor=" + scale,
      ...(process.env.LUME_SOFTWARE ? ["--disable-gpu"] : []),
      process.env.ENTRY || ".",
    ],
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(5800);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.waitForSelector("#list .chosen");
  await app.evaluate(({ BaseWindow }) =>
    BaseWindow.getAllWindows()[0].setBounds({
      x: 10,
      y: 15,
      width: 1040,
      height: 650,
    }),
  );
  await page.waitForTimeout(500);
  if (process.argv.includes("--bench")) {
    await app.evaluate(({ app }) => {
      global.stripCaptures = 0;
      app.on("web-contents-created", (_, wc) => {
        if (wc.getOwnerBrowserWindow()?.webContents === wc) return;
        const capture = wc.capturePage.bind(wc);
        wc.capturePage = (r, ...opts) => {
          if (r?.width === 112 || r?.height === 54) global.stripCaptures++;
          return capture(r, ...opts);
        };
      });
    });
  }
  await ui((url) => navigate(url), url);
  await page.waitForFunction(() => active.ready && !active.loading);
  console.log(
    "scale",
    await ui(() => devicePixelRatio),
    "GPU",
    await app.evaluate(({ app }) => app.getGPUFeatureStatus().gpu_compositing),
  );
  await color(A, red);
  await color(B, [250, 197, 0, 255]);
  await color(C, blue);
  await color(D, [248, 248, 248, 255]);
  await page.waitForFunction(
    () => document.querySelector("#list .snapshot img")?.naturalWidth > 0,
  );
  check(
    "initial site preview and independent spatial samples along top and left",
  );
  await js('document.querySelector("img").src="/image"');
  await color(D, [221, 34, 204, 255]);
  await color(A, red);
  check("image replaced without navigation");
  await js("scrollTo(0,130)");
  await color(A, blue);
  await color(D, [221, 34, 204, 255]);
  check("scroll updates edge positions");
  await js("scrollTo(0,0)");
  await color(A, red);
  await ui((url) => {
    addTab(url + "/other");
  }, url);
  await color(C, green);
  await color(A, green);
  await ui(() => {
    for (let i = 0; i < 7; i++) select(tabs[i % 2]);
  });
  await color(A, red);
  await color(C, blue);
  await pause(400);
  await color(A, red);
  check("rapid switches reject obsolete samples");
  for (
    let pass = 0;
    pass < Number(process.env.LUME_CAPTURE_PASSES || 2);
    pass++
  ) {
    await ui(() => rememberPreview(active));
    await js("scrollTo(0,130)");
    await color(A, blue);
    await ui(() => select(tabs[1]));
    await page.waitForFunction(
      () => {
        const img = document.querySelector(
          "#list .panorama:not(.chosen) .snapshot img",
        );
        if (!img?.naturalWidth) return false;
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.drawImage(img, 0, 0);
        const [r, g, b] = ctx.getImageData(12, 5, 1, 1).data;
        return b > 190 && r < 50;
      },
      null,
      { timeout: 4000 },
    );
    await ui(() => select(tabs[0]));
    await js("scrollTo(0,0)");
    await color(A, red);
  }
  check("the thumbnail contains the last scrolled viewport on exit");
  await ui(() => {
    prefs.tint = false;
    apply();
  });
  await color(A, clear);
  await color(C, clear);
  await ui(() => {
    prefs.tint = true;
    prefs.glass = false;
    apply();
  });
  await pause(200);
  await color(A, clear);
  check("effects disabled");
  await ui(() => {
    prefs.glass = true;
    apply();
  });
  await color(A, red);
  const input = page.locator("#sideQuery");
  await input.fill("СИЯНИЕ");
  assert.equal(await page.locator("#shelf .bookRow").count(), 0);
  assert(await page.locator("#list").isHidden());
  await input.press("Escape");
  await ui(() => select(tabs[1]));
  await color(A, green);
  await ui(() => act("bookmark"));
  await page.locator("#bookFolder").fill("Поездки");
  await click('[data-do="saveBookmark"]');
  await ui(() => select(tabs[0]));
  await color(A, red);
  await input.fill("СИЯНИЕ");
  assert.equal(await page.locator("#shelf .bookRow").count(), 1);
  await input.press("Enter");
  await color(A, green);
  assert.equal(await input.inputValue(), "");
  check("sidebar finds bookmarks and ignores unbookmarked tabs");
  await ui((url) => navigate(url), url);
  await color(A, red);
  await ui(() => select(tabs[1]));
  await color(A, green);
  await click('#rail [data-do="bookmarks"]');
  await click('[data-do="folder:2"]');
  assert.equal(await page.locator("#shelf .bookRow").count(), 1);
  await input.fill("несуществующая");
  assert.equal(await page.locator("#shelf .bookRow").count(), 0);
  await click('[data-do="resetSearch"]');
  await click('[data-do="sideBack"]');
  assert(await page.locator("#shelf .recentBooks").isVisible());
  await click('[data-do="sideBack"]');
  check("in-panel bookmarks, custom folder, search and return");
  await ui(() => {
    select(tabs[0]);
    window.oldRow = $("list").querySelector(".chosen");
    renderTabs();
  });
  assert(await ui(() => window.oldRow === $("list").querySelector(".chosen")));
  await pause(350);
  await ui(() => select(tabs[1]));
  await pause(50);
  assert(await ui(() => $("selection").getAnimations().length > 0));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await pause(100);
  await ui(() => select(tabs[0]));
  await pause(70);
  assert(await ui(() => $("selection").getAnimations().length === 0));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  check("stable nodes, moving selection and reduced motion");
  await ui(() => {
    prefs.theme = "dark";
    apply();
  });
  await color(A, red);
  await click('[data-do="sidebar"]');
  await pause(420);
  assert(
    await ui(
      () =>
        document.querySelector("aside").offsetWidth === 84 &&
        !document.querySelector("#sideQuery").matches(":focus"),
    ),
  );
  await click('[data-do="sidebar"]');
  await pause(420);
  await color(C, blue);
  check("theme, collapse, resize and expand");
  const handle = await page.locator("#resize").boundingBox();
  const grab = handle.x + handle.width / 2;
  for (const width of [185, 280]) {
    const x = await ui(() => document.querySelector("aside").offsetWidth);
    await page.mouse.move(x, handle.y + 80);
    await page.mouse.down();
    await page.mouse.move(width, handle.y + 80, { steps: 5 });
    assert(
      await ui(
        (w) =>
          document.body.classList.contains("resizing") &&
          Math.abs(document.querySelector("aside").offsetWidth - w) < 2,
        width,
      ),
    );
    await page.mouse.up();
    await page.waitForFunction(
      () => !document.body.classList.contains("resizing"),
    );
    await pause(370);
    assert.equal(
      await ui(() => document.querySelector("aside").offsetWidth),
      width === 185 ? 182 : 280,
    );
  }
  assert(Math.abs(grab - 280) < 3);
  assert.equal(await ui(() => prefs.width), 280);
  check("divider follows the pointer and saves its width");
  await ui(() => {
    addTab("", true);
  });
  assert.equal(await page.locator("#list [data-tab]").count(), 3);
  assert(
    await ui(() =>
      getComputedStyle(
        document.querySelector("#list .wallThumb"),
      ).backgroundImage.includes("coast.jpg"),
    ),
  );
  await pause(40);
  assert(
    await ui(
      () => $("list").querySelectorAll(".tab")[2].getAnimations().length > 0,
    ),
  );
  await ui(() => closeTab(tabs[2]));
  await pause(320);
  assert.equal(await page.locator("#list .tab").count(), 2);
  assert.equal(await page.locator("#list .leaving").count(), 0);
  await color(A, red);
  check("interrupt creation with a close and clean up animated rows");
  await ui(() => {
    act("sidebar");
  });
  await pause(90);
  await ui(() => {
    act("sidebar");
  });
  await pause(420);
  assert.equal(
    await ui(() => document.querySelector("aside").offsetWidth),
    280,
  );
  await color(A, red);
  check("reverse width transition without losing the active page");
  if (process.argv.includes("--bench")) {
    await metrics(true);
    await metrics(false);
  }
  assert.deepEqual(errors, []);
  console.log("All panel checks passed", passed);
}
server.listen(0, "127.0.0.1", async () => {
  try {
    await run();
  } catch (e) {
    console.error(e, errors);
    process.exitCode = 1;
  } finally {
    await app?.close();
    server.close();
  }
});
