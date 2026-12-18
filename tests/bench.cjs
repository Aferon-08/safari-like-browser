const { _electron } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path");
const out = path.resolve("test-output");
fs.mkdirSync(out, { recursive: true });
async function run() {
  const args = ["--user-data-dir=" + fs.mkdtempSync(out + "/bench-")];
  if (process.env.HTTPS_PROXY)
    args.push("--proxy-server=" + new URL(process.env.HTTPS_PROXY).origin);
  const app = await _electron.launch({ args: [...args, "."] });
  try {
    const page = await app.firstWindow();
    page.on("pageerror", (e) => console.log(e.stack));
    await page.waitForSelector(".chosen");
    await page.waitForTimeout(950);
    console.log(
      "GPU",
      await app.evaluate(
        ({ app }) => app.getGPUFeatureStatus().gpu_compositing,
      ),
    );
    await page.screenshot({ path: out + "/lens.png" });
    await page.evaluate(() =>
      document
        .querySelectorAll(".glass")
        .forEach((n) => n.style.setProperty("--lens", "blur(0px)")),
    );
    await page.waitForTimeout(200);
    await page.screenshot({ path: out + "/flat.png" });
    await page.evaluate(() =>
      document.querySelectorAll(".glass").forEach(lens),
    );
    console.log(
      "glass",
      await page.evaluate(
        () =>
          getComputedStyle(document.querySelector(".report")).backdropFilter,
      ),
    );
    const metrics = await page.evaluate(async () => {
      const bench = (fn, duration = 3500) =>
        new Promise((resolve) => {
          let first,
            last,
            frames = [];
          function frame(t) {
            first ??= t;
            if (last) frames.push(t - last);
            last = t;
            fn(t - first);
            if (t - first < duration) requestAnimationFrame(frame);
            else
              resolve([
                Number(((1000 * frames.length) / (t - first)).toFixed(1)),
                Math.round(
                  frames.sort((a, b) => a - b)[
                    Math.floor(frames.length * 0.95)
                  ],
                ),
              ]);
          }
          requestAnimationFrame(frame);
        });
      const report = document.querySelector(".report");
      const glass = await bench((t) => {
        report.style.setProperty("--x", 300 + 260 * Math.sin(t / 500) + "px");
        report.style.setProperty("--y", "36px");
      });
      const motion = await bench((t) => {
        document.querySelector(".homeinner").style.transform =
          "translateY(" + Math.sin(t / 500) * 35 + "px)";
      });
      return { glass, motion };
    });
    console.log("Frame rate, p95 interval (ms)", metrics);
    for (const url of [
      "https://example.com/",
      "https://www.wikipedia.org/",
      "https://github.com/",
    ]) {
      await page.evaluate((url) => addTab(url) && null, url);
      await page
        .waitForFunction(
          () => active.error || (active.ready && !active.loading),
          null,
          { timeout: 18000 },
        )
        .catch(() => {});
      console.log(
        url,
        await page.evaluate(() => [
          active.title,
          active.error,
          active.loading,
          active.ready,
        ]),
      );
    }
    await page.screenshot({ path: out + "/internet.png" });
  } finally {
    await app.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
