// The engine and front end come from the same pinned Firefox release.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const version = "162.0.1";
const packages = {
  win64: [
    "Firefox%20Setup%20162.0.1.exe",
    "73ae50c46a4ead31996bf4cad13807e416d8ab87ac3c80aadaa61c39db2c0479d7b8ec91311b558972cfd564793264911f6b821a62ee04c1846020a52577c137",
  ],
  "linux-x86_64": [
    "firefox-162.0.1.tar.xz",
    "a9e4991627abcb32dae326d3f2c69816f31f067605fb9bf5bffdafd125015866be8c23498245d0e1fc5e54eb9455fd5782a162675bebdc2ff085a9967b6f66ca",
  ],
};
function prepare(target, out, dev = false) {
  const [name, expected] = packages[target];
  const url =
    "https://archive.mozilla.org/pub/firefox/releases/" +
    version +
    "/" +
    target +
    "/ru/" +
    name;
  const cache = path.resolve("dist/cache", version, target);
  fs.mkdirSync(cache, { recursive: true });
  const file = path.join(cache, decodeURIComponent(name));
  if (!fs.existsSync(file)) {
    execFileSync(
      "curl",
      [
        "--fail",
        "--show-error",
        "--location",
        "--retry",
        "3",
        "--output",
        file + ".part",
        url,
      ],
      { stdio: "inherit" },
    );
    fs.renameSync(file + ".part", file);
  }
  const hash = crypto
    .createHash("sha512")
    .update(fs.readFileSync(file))
    .digest("hex");
  if (hash !== expected)
    throw Error(
      "Firefox SHA-512 mismatch. Remove the incomplete download: " + file,
    );
  console.log("Firefox", version, target, "SHA-512 OK");
  const windows = target === "win64";
  const source = path.join(cache, windows ? "core" : "firefox");
  fs.rmSync(source, { force: true, recursive: true });
  if (windows) {
    const archive = require("7zip-bin").path7za;
    if (process.platform !== "win32") fs.chmodSync(archive, 0o755);
    execFileSync(archive, ["x", file, "-o" + cache, "-y", "core/*"], {
      stdio: "inherit",
    });
  } else execFileSync("tar", ["-xJf", file, "-C", cache]);
  execFileSync(
    process.env.PYTHON || "python",
    ["scripts/firefox.py", source, out, ...(dev ? ["--dev"] : [])],
    { stdio: "inherit" },
  );
  return windows
    ? require("./brand.cjs").brandWindows(out)
    : path.join(out, "firefox");
}
module.exports = { prepare };
