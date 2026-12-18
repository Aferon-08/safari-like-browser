const { pipeline } = require("node:stream/promises");
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { downloadArtifact } = require("@electron/get"),
  { createPackage } = require("@electron/asar"),
  { extract } = require("@electron-internal/extract-zip"),
  { ZipFile } = require("yazl");
const { flipFuses, FuseVersion, FuseV1Options: F } = require("@electron/fuses");
const res = require("resedit");
const pkg = require("../package.json");
const dir = path.resolve("dist/Lume"),
  stage = path.resolve("dist/package"),
  version = pkg.devDependencies.electron;
async function build() {
  const zip = await downloadArtifact({
    version,
    artifactName: "electron",
    platform: "win32",
    arch: "x64",
    checksums: require("electron/checksums.json"),
  });
  const compressed = crypto
    .createHash("sha256")
    .update(fs.readFileSync(zip))
    .digest("hex");
  if (compressed !== require("electron/checksums.json")[path.basename(zip)])
    throw Error("Electron checksum mismatch");
  for (const p of [stage, dir]) {
    fs.rmSync(p, { recursive: true, force: true });
    fs.mkdirSync(p, { recursive: true });
  }
  await extract(zip, { dir });
  fs.cpSync("app", stage + "/app", { recursive: true });
  const { name, version: appVersion, productName, main } = pkg;
  fs.writeFileSync(
    stage + "/package.json",
    JSON.stringify({ name, productName, version: appVersion, main }),
  );
  fs.rmSync(dir + "/resources/default_app.asar", { force: true });
  await createPackage(stage, dir + "/resources/app.asar");
  const exe = res.NtExecutable.from(fs.readFileSync(dir + "/electron.exe"), {
    ignoreCert: true,
  });
  const store = res.NtExecutableResource.from(exe);
  for (const icon of res.Resource.IconGroupEntry.fromEntries(store.entries)) {
    res.Resource.IconGroupEntry.replaceIconsForResource(
      store.entries,
      icon.id,
      icon.lang,
      res.Data.IconFile.from(fs.readFileSync("app/assets/logo.ico")).icons.map(
        (i) => i.data,
      ),
    );
  }
  const vi = res.Resource.VersionInfo.fromEntries(store.entries)[0];
  vi.setFileVersion(...appVersion.split(".").map(Number), 0, 1033);
  vi.setProductVersion(...appVersion.split(".").map(Number), 0, 1033);
  vi.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      FileDescription: "Lume Browser",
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
  fs.unlinkSync(dir + "/electron.exe");
  await flipFuses(output, {
    version: FuseVersion.V1,
    [F.RunAsNode]: false,
    [F.EnableNodeOptionsEnvironmentVariable]: false,
    [F.EnableNodeCliInspectArguments]: false,
    [F.OnlyLoadAppFromAsar]: true,
    [F.EnableCookieEncryption]: true,
  });
  for (const f of fs
    .readdirSync("app/vendor")
    .filter((x) => x.endsWith(".txt")))
    fs.copyFileSync("app/vendor/" + f, dir + "/" + f);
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
