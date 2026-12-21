const { pipeline } = require("node:stream/promises");
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");

const { ZipFile } = require("yazl");
const res = require("resedit");
const { execFileSync } = require("node:child_process");
const { prepare } = require("./runtime.cjs");
async function build() {
  const appVersion = require("../package.json").version;
  const dir = path.resolve("dist/Lume");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  prepare("win64", path.join(dir, "engine"));
  const main = path.join(dir, "Lume.exe");
  execFileSync(
    "go",
    [
      "build",
      "-trimpath",
      `-ldflags=-s -w -H=windowsgui -X main.version=${appVersion}`,
      "-o",
      main,
      "launcher/main.go",
      "launcher/releases.go",
      "launcher/update_windows.go",
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        GOOS: "windows",
        GOARCH: "amd64",
        CGO_ENABLED: "0",
      },
    },
  );
  const exe = res.NtExecutable.from(fs.readFileSync(main));
  const store = res.NtExecutableResource.from(exe);
  res.Resource.IconGroupEntry.replaceIconsForResource(
    store.entries,
    1,
    1033,
    res.Data.IconFile.from(fs.readFileSync("app/assets/logo.ico")).icons.map(
      (i) => i.data,
    ),
  );
  const vi = res.Resource.VersionInfo.createEmpty();
  vi.setFileVersion(...appVersion.split(".").map(Number), 0, 1033);
  vi.setProductVersion(...appVersion.split(".").map(Number), 0, 1033);
  vi.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      FileDescription: "Lume",
      ProductName: "Lume",
      InternalName: "Lume",
      OriginalFilename: "Lume.exe",
      CompanyName: "Lume Browser",
    },
  );
  vi.outputToResourceEntries(store.entries);
  store.outputResource(exe);
  const output = dir + "/Lume.exe";
  fs.writeFileSync(output, Buffer.from(exe.generate()));

  fs.copyFileSync("app/vendor/lucide-LICENSE.txt", dir + "/lucide-LICENSE.txt");
  fs.copyFileSync("NOTICE.md", dir + "/NOTICE.txt");
  fs.copyFileSync("MPL-2.0.txt", dir + "/MPL-2.0.txt");
  fs.copyFileSync("README.md", dir + "/README.txt");
  console.log("Windows executable ready", output);
  const target = path.resolve("dist/Lume-Windows-x64.zip");
  const out = fs.createWriteStream(target),
    z = new ZipFile();
  const finished = pipeline(z.outputStream, out);
  for (const p of fs.readdirSync(dir, { recursive: true })) {
    const src = path.join(dir, p);
    if (fs.statSync(src).isFile())
      z.addFile(src, "Lume/" + p.split(path.sep).join("/"), {
        compressionLevel: 4,
      });
  }
  z.end();
  await finished;
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(target)) hash.update(chunk);
  const checksum = hash.digest("hex") + "  " + path.basename(target);
  fs.writeFileSync(path.resolve("dist/SHA256SUMS.txt"), checksum + "\n");
  console.log(target, checksum);
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
