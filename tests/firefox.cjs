// End-to-end tests use the native Firefox window on an isolated Linux X display.
// No WebDriver, remote debugging endpoint, privileged page API or Google account.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
const { spawn, execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { prepare } = require("../scripts/runtime.cjs");
const dir = path.resolve("test-output");
fs.mkdirSync(dir, { recursive: true });
const root = fs.mkdtempSync(path.join(dir, "gecko-")),
  profile = path.join(root, "Gecko", "home");
fs.mkdirSync(profile, { recursive: true });
const files = path.join(root, "downloads");
fs.mkdirSync(files);
// Simulate an existing profile with the native first-use popup enabled.
fs.writeFileSync(
  path.join(profile, "user.js"),
  `
user_pref("browser.download.folderList", 2);
user_pref("browser.download.dir", ${JSON.stringify(files)});
user_pref("browser.download.useDownloadDir", true);
user_pref("browser.download.always_ask_before_handling_new_types", false);
user_pref("browser.download.alwaysOpenPanel", true);
user_pref("browser.download.panel.shown", false);
`,
);
const app = path.resolve(process.env.LUME_RUNTIME || "dist/test-firefox");
const binary = process.env.LUME_RUNTIME
  ? path.join(app, "firefox")
  : prepare("linux-x86_64", app);
const params = [
  "-app",
  path.join(app, "browser/application.ini"),
  "-profile",
  profile,
];
let run,
  log,
  count = 0,
  origin,
  service,
  form,
  agent;
const sleep = (n) => new Promise((r) => setTimeout(r, n));
const ok = (title) => console.log("PASS", ++count, title);
async function wait(fn, label, timeout = 11500) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (run?.exitCode != null) throw Error("Firefox stopped " + run.exitCode);
    if (fn()) return;
    await sleep(125);
  }
  throw Error("Timeout: " + label);
}
function start(...args) {
  log = fs.openSync(path.join(root, "browser.log"), "a");
  run = spawn(binary, [...params, "-purgecaches", ...args], {
    stdio: ["ignore", log, log],
  });
}
function state() {
  try {
    return JSON.parse(fs.readFileSync(path.join(profile, "lume.json")));
  } catch {
    return {};
  }
}
function selected() {
  const s = state().session;
  return s?.items.find((x) => x.id === s.active);
}
function windows() {
  return execFileSync("xwininfo", ["-root", "-tree"], { encoding: "utf8" })
    .split("\n")
    .filter((x) => x.includes('"Navigator"') && x.includes("lume"));
}
function hit(...keys) {
  execFileSync("python", [path.resolve("tests/keys.py"), ...keys], {
    timeout: 15000,
  });
}
function show(n) {
  execFileSync("import", ["-window", "root", path.join(root, n + ".png")]);
}
async function stop() {
  if (!run || run.exitCode != null) return;
  hit("Alt_L+F4");
  const start = Date.now();
  while (run.exitCode == null && Date.now() - start < 9500) await sleep(150);
  if (run.exitCode == null) throw Error("Firefox did not close");
  fs.closeSync(log);
  run = null;
}
function listen(s) {
  return new Promise((resolve) =>
    s.listen(0, "127.0.0.1", () =>
      resolve("http://127.0.0.1:" + s.address().port),
    ),
  );
}
const identity = http.createServer((req, res) => {
  let body = "";
  req.on("data", (x) => (body += x));
  req.on("end", () => {
    if (req.url != "/signin") {
      res.writeHead(404);
      res.end();
      return;
    }
    form = [req.method, body, req.headers.origin];
    res.writeHead(303, {
      Location: origin + "/return",
      "Set-Cookie": "identity=ok; Path=/; HttpOnly; Max-Age=1800",
    });
    res.end();
  });
});
const offsets = [];
let stopped = 0;
function transfer(req, res) {
  const short = req.url === "/notes.txt";
  const total = short ? 1024 : 32 * 1024 * 1024;
  let offset = Number(req.headers.range?.match(/^bytes=(\d+)-/)?.[1] || 0);
  const headers = {
    "Content-Type": short ? "text/plain" : "application/octet-stream",
    "Content-Disposition": 'attachment; filename="' + req.url.slice(1) + '"',
    "Content-Length": total - offset,
    "Accept-Ranges": "bytes",
    ETag: '"demo"',
    "Cache-Control": "no-store",
  };
  if (offset)
    headers["Content-Range"] = `bytes ${offset}-${total - 1}/${total}`;
  res.writeHead(offset ? 206 : 200, headers);
  if (short) return res.end(Buffer.alloc(total, 65));
  offsets.push(offset);
  const block = Buffer.alloc(65536, 42);
  const timer = setInterval(() => {
    if (offset === total) return res.end();
    res.write(block);
    offset += block.length;
  }, 62);
  res.on("close", () => {
    clearInterval(timer);
    stopped++;
  });
}
let previewLoads = 0;
const pages = http.createServer((req, res) => {
  if (["/test.zip", "/notes.txt"].includes(req.url)) return transfer(req, res);
  agent = req.headers["user-agent"];
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (req.url === "/links") {
    return res.end(`<!doctype html><title>Source links</title>
      <style>a{position:fixed;inset:0 0 50%}a+a{inset:50% 0 0}</style>
      <a href="/two">Same site</a>
      <a target="_blank" href="${origin.replace("127.0.0.1", "localhost")}/article">External story</a>`);
  }
  if (req.url === "/article") {
    previewLoads++;
    res.setHeader("Cache-Control", "no-store");
    return setTimeout(
      () =>
        res.end(`<!doctype html><title>Floating article</title>
      <style>body{height:280vh}input{position:fixed;inset:10%;width:80%;height:80%}</style>
      <input oninput="document.title='Note '+this.value">
      <script>const update=()=>document.title=(scrollY>0?"Scrolled ":"At top ")+document.querySelector("input").value;
       addEventListener("scroll",update);
       addEventListener("resize",()=>{if(document.querySelector("input").value)update()})</script>`),
      650,
    );
  }
  if (req.url === "/return") {
    res.end(
      `<title>Callback</title><script>if(opener){opener.postMessage('done',location.origin);setTimeout(()=>close(),200)}</script>`,
    );
  } else if (req.url === "/login") {
    res.end(`<!doctype html><title>${req.headers.cookie?.includes("identity=ok") ? "Session restored" : "Sign in"}</title>
     <style>body{background:#115162;color:white;font:24px sans-serif}button{position:fixed;inset:0;border:none;background:#115162;color:white;font-size:48px}</style>
     <form action="${service}/signin" method="POST" target="identity"><input name="state" value="1234"><button>Continue</button></form>
     <script>addEventListener('message',e=>{if(e.origin===location.origin&&e.data==='done'){document.title="Authenticated";document.querySelector("button").innerText=document.title;localStorage.test="ok";}})</script>`);
  } else if (req.url === "/files")
    res.end(`<title>Transfers</title><style>body{background:#be2213}a{position:fixed;inset:0 0 50%}a+a{inset:50% 0 0}</style>
      <a download href="/test.zip">Slow</a><a download href="/notes.txt">Small</a>`);
  else if (req.url === "/two")
    res.end(
      "<title>Second page</title><style>body{background:#cd8545;color:white}</style><h1>New page</h1><article>" +
        "<p>Browser fixture. A small article for checking the selection, navigation, search, zoom and reader controls in this browser.</p>".repeat(
          35,
        ) +
        "</article>",
    );
  else if (req.url === "/theme")
    res.end(`<!doctype html><style>body{background:#be2213}</style>
      <script>const mode = matchMedia("(prefers-color-scheme:dark)");
      (mode.onchange = () => document.title = mode.matches ? "Dark site" : "Light site")();
      </script>`);
  else if (req.url === "/scroll")
    res.end(`<!doctype html><title>Warm region</title>
      <style>html,body{margin:0}section{height:180vh;background:#ef271b}section+section{background:#175add}</style>
      <section></section><section></section>
      <script>
        function region() {
          document.title = innerWidth !== document.documentElement.clientWidth ? "Scrollbar gutter" :
            scrollY>innerHeight*1.7 ? "Cool region" : "Warm region";
        }
        addEventListener("scroll",region);
        addEventListener("resize",region);
        region();
      </script>`);
  else if (req.url === "/private")
    res.end(
      "<title>" +
        (req.headers.cookie ? "Unexpected cookie" : "Private window") +
        "</title>",
    );
  else res.end("<title>External page</title><h1>External</h1>");
});
async function check() {
  console.log("Test profile", root);
  origin = await listen(pages);
  service = await listen(identity);
  const initial = {
    last: "home",
    profiles: [{ id: "home", name: "Личное" }],
    home: {
      bookmarks: [{ title: "Bookmark", url: origin + "/two", fav: true }],
      prefs: { theme: "light", size: "medium", pageZoom: 100 },
      session: {
        groups: ["Личное", "Работа"],
        active: 1,
        items: [
          {
            id: 1,
            group: "Личное",
            url: origin + "/login",
            title: "Login",
            pinned: true,
          },
          { id: 2, group: "Работа", url: origin + "/two", title: "Work" },
        ],
      },
    },
  };
  const legacy = path.join(root, "browser.json");
  fs.writeFileSync(legacy, JSON.stringify(initial));
  start();
  await wait(() => selected()?.title === "Sign in", "migration", 26000);
  assert.deepEqual(state().bookmarks, initial.home.bookmarks);
  assert.deepEqual(state().session.groups, initial.home.session.groups);
  assert.equal(fs.readFileSync(legacy, "utf8"), JSON.stringify(initial));
  assert.match(agent, /Gecko\/\d+ Lume\//);
  assert.doesNotMatch(agent, /Electron/);
  console.log("Runtime UA", agent);
  ok("Gecko navigation and migration without rewriting the 1.x profile");
  await sleep(600);
  show("before");
  const geometry = () =>
    windows()[0]?.match(/(\d+)x(\d+)\+\d+\+\d+\s+\+(\d+)\+(\d+)/);
  const rect = geometry();
  assert(rect, windows().join());
  hit(
    "@" +
      (Number(rect[3]) + Math.floor(rect[1] * 0.66)) +
      "," +
      (Number(rect[4]) + Math.floor(rect[2] * 0.55)),
  );
  await wait(() => form, "cross-origin POST");
  assert.deepEqual(form, ["POST", "state=1234", origin]);
  ok("cross-origin form body and Origin preserved");
  await wait(
    () =>
      selected()?.title === "Authenticated" &&
      state().session.items.length === 2,
    "callback and close",
  );
  assert.equal(windows().length, 1);
  ok(
    "redirect, opener.postMessage, self-close and return in one native window",
  );
  await sleep(750);
  hit("Control_L+t", "Control_L+t");
  await wait(
    () => !selected()?.url && state().session.items.length === 3,
    "one start page",
  );
  assert.equal(state().session.items.filter((t) => !t.url).length, 1);
  ok("Ctrl+T reuses the same start page");
  hit("Control_L+1");
  await wait(() => selected()?.id === 1, "switch to first tab");
  hit("Control_L+k", "!0.25", "#" + origin + "/two", "Return");
  await wait(() => selected()?.title === "Second page", "quick search");
  ok("quick search and real keyboard focus");
  hit("Control_L+f", "#fixture", "!0.6");
  show("find");
  hit("Escape");
  hit("Control_L+comma", "!0.6");
  show("settings");
  hit("Escape");
  hit("Control_L+w");
  await wait(
    () =>
      !state().session.items.some(
        (t) => t.group === "Личное" && t.url.endsWith("/two"),
      ),
    "close",
  );
  hit("Control_L+1");
  await wait(() => selected()?.id === 1, "return to first");
  const cache = path.join(profile, "lume-previews.json");
  await wait(
    () => fs.existsSync(cache) && JSON.parse(fs.readFileSync(cache))[1]?.data,
    "protected preview",
  );
  assert(!fs.readFileSync(cache, "utf8").includes("data:image"));
  ok("separate protected previews");
  await stop();
  start();
  await wait(
    () => selected()?.title === "Session restored",
    "restart and session cookie",
    24500,
  );
  ok("restored tab with persistent session cookie");
  // Gecko may render the restored page before registering its remote endpoint.
  await sleep(1200);
  const initialWindow = windows()[0].split('"')[0];
  execFileSync(binary, [...params, "-url", origin + "/external"], {
    timeout: 9000,
    stdio: "ignore",
  });
  await wait(() => selected()?.title === "External page", "external link");
  assert.equal(windows().length, 1);
  assert.equal(windows()[0].split('"')[0], initialWindow);
  ok("external URL received in the same profile and window");
  hit("Control_L+Shift_L+n");
  await wait(() => windows().length === 2, "private window");
  await sleep(1200);
  hit("Control_L+l", "#" + origin + "/private", "Return");
  await wait(
    () => windows().some((w) => w.includes("Private window")),
    "cookie isolation",
    14000,
  );
  assert(!JSON.stringify(state()).includes(origin + "/private"));
  hit("Alt_L+F4");
  await wait(() => windows().length === 1, "close private window");
  ok("private window cannot read regular cookies or persist its tabs");
  await stop();
  const before = state().session.items.length;
  start("-url", origin + "/two");
  await wait(
    () => selected()?.title === "Second page",
    "URL at startup",
    24500,
  );
  assert.equal(state().session.items.length, before + 1);
  assert.equal(windows().length, 1);
  ok("external URL at startup opens exactly one new foreground tab");
  // Let the native window activation finish before sending text through XTest.
  await sleep(900);
  hit("Control_L+l", "!0.45", "#" + origin + "/scroll", "!0.3", "Return");
  await wait(() => selected()?.title === "Warm region", "scroll fixture");
  const x = Number(rect[3]),
    y = Number(rect[4]);
  const readColor = (name, px, py) => {
    const rgb = execFileSync("convert", [
      path.join(root, name + ".png"),
      "-crop",
      "8x8+" + px + "+" + py,
      "+repage",
      "-resize",
      "1x1!",
      "-depth",
      "8",
      "rgb:-",
    ]);
    return rgb[0] - rgb[2];
  };
  await sleep(1100);
  show("warm");
  hit("@" + (x + 538) + "," + (y + 462), "End");
  await wait(() => selected()?.title === "Cool region", "native page scroll");
  await sleep(1150);
  show("cool");
  for (const [dx, dy] of [
    [112, Math.round(rect[2] * 0.75)],
    [410, 20],
  ]) {
    const warm = readColor("warm", x + dx, y + dy),
      cool = readColor("cool", x + dx, y + dy);
    console.log("Panel red minus blue", dx, dy, warm, cool);
    assert(
      warm > 20 && cool < -20,
      "both glass panels should follow the viewport",
    );
  }
  ok("overlay scrollbar takes no page width and glass follows scrolling");
  hit("Control_L+Shift_L+comma");
  await wait(
    () => windows().some((w) => w.includes("Настройки")),
    "native settings in Lume",
    18500,
  );
  assert.equal(windows().length, 1);
  await sleep(750);
  show("advanced");
  hit("Control_L+w");
  await wait(
    () => windows().some((w) => w.includes("Cool region")),
    "back from preferences",
  );
  ok("native settings open and close inside the same Lume window");

  // Test actual pointer motion, including the negative case in the URL field.
  const drag = (offset, distance) => {
    const [, , , left, top] = geometry().map(Number);
    const px = left + offset,
      py = top + 26;
    hit(`@${px},${py},${px + distance},${py}`);
    return Number(geometry()[3]) - left;
  };
  assert(drag(140, 110) > 50, "sidebar caption should move the window");
  assert(drag(450, -90) < -40, "toolbar gap should move the window");
  assert.equal(drag(760, 80), 0, "selecting address text moved the window");
  ok("native window dragging leaves the address field interactive");

  const [, width, height, left, top] = geometry().map(Number);
  const at = (dx, dy) =>
    "@" + Math.round(left + dx) + "," + Math.round(top + dy);
  hit("Control_L+l", "!0.3", "#" + origin + "/theme", "Return");
  await wait(() => selected()?.title === "Light site", "light site");
  hit(at(width - 29, 27), "!0.85");
  show("menu");
  const menuColor = readColor("menu", left + width - 40, top + 130);
  assert(menuColor < 45, "expected light menu at upper right");
  hit("Escape", "!0.48");
  show("dismissed");
  assert(
    readColor("dismissed", left + width - 40, top + 130) > 105,
    "panel did not retract",
  );
  ok("More opens at the upper right and retracts without covering the site");
  hit(
    "Control_L+comma",
    "!0.7",
    at(width / 2 - 360, height / 2 - 110),
    "!0.45",
    at(width / 2 + 300, height / 2 - 171),
  );
  await wait(
    () => selected()?.title === "Dark site",
    "theme switch without a reload",
  );
  show("dark-settings");
  hit(at(width / 2 + 120, height / 2 - 171));
  await wait(() => selected()?.title === "Light site", "return to light");
  hit("Escape");
  ok("a live site follows Lume's manual color scheme in both directions");
  hit("Control_L+l", "!0.25", "#" + origin + "/files", "Return");
  await wait(() => selected()?.title === "Transfers", "download page");
  hit(at(540, 300));
  const part = () => fs.readdirSync(files).some((f) => f.endsWith(".part"));
  await wait(part, "partial download");
  await sleep(1300);
  show("downloads");
  const pause = at(width - 82, 144),
    remove = at(width - 44, 144),
    close = at(width - 38, 84);
  hit(pause);
  await wait(() => stopped === 1, "pause in auto-opened Lume panel");
  assert(part());
  hit(pause);
  await wait(() => offsets.length === 2, "resume");
  assert(offsets[1] > 0, "must use a byte range on resume");
  await sleep(650);
  hit(remove);
  await wait(() => stopped === 2 && !part(), "cancel and remove partial data");
  ok("automatic Lume panel, pause, HTTP range resume and cancellation");
  hit(close, "Control_L+j", "!0.65");
  show("reopened");
  assert(
    readColor("reopened", left + width - 40, top + 130) < 45,
    "quick reopen",
  );
  hit(close, "!0.6");
  show("closed");
  assert(
    readColor("closed", left + width - 40, top + 130) > 105,
    "close button",
  );
  ok("fast reopen during retraction and dismissal with the close button");
  hit(at(540, height - 100));
  const notes = path.join(files, "notes.txt");
  await wait(
    () => fs.existsSync(notes) && fs.statSync(notes).size === 1024,
    "save small file",
  );
  await sleep(800);
  hit(remove);
  assert(fs.existsSync(notes), "trash icon must first ask for confirmation");
  hit(at(width - 95, 228));
  await wait(() => !fs.existsSync(notes), "confirmed deletion");
  ok("completed file remains on disk until explicit confirmation");
  hit("Escape", "!0.55");
  await stop();
  start();
  await wait(
    () => windows().some((w) => w.includes("Transfers")),
    "window after pinned session restore",
    25000,
  );
  await sleep(650);
  const [, w, h, x0, y0] = geometry().map(Number);
  const click = (x, y) => "@" + Math.round(x + x0) + "," + Math.round(y + y0);
  const showing = (title) => windows().some((win) => win.includes(title));
  hit(
    "Control_L+1",
    "!0.8",
    "Control_L+l",
    "!0.3",
    "#" + origin + "/links",
    "Return",
  );
  await wait(() => selected()?.title === "Source links", "leave pinned URL");
  assert.equal(selected().pinURL, origin + "/login");
  const countBefore = state().session.items.length;
  const external = click(w * 0.65, h * 0.8);
  hit(external);
  await wait(() => showing("Floating article"), "open live external preview");
  await sleep(950);
  assert.equal(state().session.items.length, countBefore);
  assert.equal(selected().title, "Source links");
  assert.equal(previewLoads, 1);
  show("floating");
  hit("Escape", "!0.65");
  await wait(() => showing("Source links"), "dismiss preview");
  assert.equal(state().session.items.length, countBefore);
  ok("external preview and Escape leave the original tab and tab count intact");
  const local = click(w * 0.66, h * 0.3);
  hit("Shift+" + local);
  await wait(() => showing("Second page"), "manual same-site preview");
  await sleep(850);
  assert.equal(selected().title, "Source links");
  hit("Escape", "!0.72", local);
  await wait(
    () => selected()?.title === "Second page",
    "normal same-site navigation",
  );
  assert.equal(selected().pinURL, origin + "/login");
  ok("Shift+click previews while normal site links stay in the pinned tab");
  await stop();
  start();
  await wait(
    () => showing("Second page"),
    "reopen pinned tab away from destination",
    25000,
  );
  await sleep(950);
  const bounds = geometry().map(Number);
  hit("@" + (bounds[3] + 232) + "," + (bounds[4] + 138));
  await wait(
    () => selected()?.url === origin + "/login",
    "return to saved pin across restart",
  );
  assert.equal(selected().id, 1);
  assert.equal(state().session.items.length, countBefore);
  ok("legacy pin retains the original target across navigation and restart");
  hit("Control_L+l", "!0.4", "#" + origin + "/links", "Return");
  await wait(() => selected()?.title === "Source links", "revisit links");
  hit(external);
  await wait(() => showing("Floating article"), "open for expansion");
  await sleep(920);
  hit(click(w * 0.62, h * 0.52), "#lume");
  await wait(() => showing("Note lume"), "type inside the preview");
  hit("Escape", "!0.62");
  await wait(() => showing("Source links"), "second dismissal");
  hit(external);
  await wait(() => showing("Floating article"), "preview again");
  await sleep(950);
  hit(
    click(w * 0.62, h * 0.52),
    "#kept",
    click(w * 0.63, h * 0.21),
    "wheelDown",
  );
  await wait(() => showing("Scrolled kept"), "scroll the preview");
  hit("Control_L+Return");
  await wait(
    () => selected()?.title === "Scrolled kept",
    "expand same live document",
  );
  assert.equal(previewLoads, 3);
  assert.equal(state().session.items.length, countBefore + 1);
  ok("expanding preserves input and scroll without another GET");
  await stop();
  // Reproduce competing Firefox and Lume restores. A matching URL is not
  // a tab identity: deliberate copies, pinned tabs and workspaces must survive.
  const same = origin + "/two";
  const session = {
    groups: ["Личное", "Работа"],
    active: 2,
    items: [1, 2, 3, 4, 5, 6].map((id) => ({
      id,
      group: id === 6 ? "Работа" : "Личное",
      pinned: id === 1,
      title: "Second page",
      url: id === 5 ? same + "?v=2" : same,
    })),
  };
  fs.writeFileSync(
    path.join(profile, "lume.json"),
    JSON.stringify({
      session,
      prefs: { theme: "dark", size: "medium", restore: true },
    }),
  );
  const identities = () =>
    state().session.items.map(({ id, group, url, pinned }) => [
      id,
      group,
      url,
      pinned,
    ]);
  const expected = identities();
  // Also exercise one-off restart requests independently of the normal setting.
  for (const page of [3, 0]) {
    fs.appendFileSync(
      path.join(profile, "user.js"),
      `
user_pref("browser.startup.page", ${page});
user_pref("browser.sessionstore.resume_session_once", ${page === 0});
`,
    );
    start();
    await wait(() => showing("Second page"), "resume existing tabs", 25000);
    await sleep(1400);
    assert.equal(windows().length, 1);
    assert.equal(state().session.active, 2);
    assert.deepEqual(identities(), expected);
    if (page === 3) await stop();
  }
  ok(
    "repeat startup keeps intentionally identical tabs, IDs, order and workspaces",
  );
  const [, , , ox, oy] = geometry().map(Number);
  hit("Right+@" + (ox + 68) + "," + (oy + 214), "!0.45");
  show("duplicates");
  hit("@" + (ox + 158) + "," + (oy + 469));
  await wait(
    () => state().session.items.length === 4,
    "remove matching unpinned copies",
  );
  assert.equal(state().session.active, 2);
  assert.deepEqual(
    identities(),
    expected.filter(([id]) => ![3, 4].includes(id)),
  );
  hit("Control_L+Shift_L+t");
  await wait(
    () => state().session.items.length === 5 && selected().url === same,
    "reopen removed copy",
  );
  ok(
    "cleanup protects the selected tab, pins, different URLs and other workspaces and supports undo",
  );
  await stop();
  console.log("All checks passed", count);
}
check()
  .catch((e) => {
    console.error(e);
    try {
      show("failed");
    } catch {}
    process.exitCode = 1;
  })
  .finally(() => {
    if (run && run.exitCode == null) run.kill("SIGTERM");
    pages.close();
    identity.close();
  });
