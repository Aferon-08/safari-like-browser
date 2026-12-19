const fs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { version } = require("../package.json");
const dir = "dist/Lume";
if (!fs.existsSync(dir + "/Lume.exe")) throw Error("Run npm run build first");
let size = 0;
const install = [],
  remove = [],
  folders = [];
for (const entry of fs.readdirSync(dir, { recursive: true }).sort()) {
  const file = path.join(dir, entry);
  const win = entry.replaceAll("/", "\\");
  if (!/^[a-zA-Z0-9_.\\-]+$/.test(win))
    throw Error("Unexpected path: " + entry);
  const stat = fs.lstatSync(file);
  if (stat.isDirectory()) {
    folders.unshift('RMDir "$INSTDIR\\' + win + '"');
    continue;
  }
  if (!stat.isFile()) throw Error("Invalid payload: " + entry);
  const parent = path.win32.dirname(win);
  size += stat.size;
  install.push(
    'SetOutPath "$INSTDIR' + (parent === "." ? "" : "\\" + parent) + '"',
    'File "..\\dist\\Lume\\' + win + '"',
  );
  remove.push('Delete "$INSTDIR\\' + win + '"');
}
fs.writeFileSync("dist/payload.nsh", install.join("\n") + "\n");
fs.writeFileSync("dist/remove.nsh", [...remove, ...folders].join("\n") + "\n");
const prefix = process.platform === "win32" ? "/" : "-";
execFileSync(
  "makensis",
  [
    prefix + "V3",
    ...(process.env.LUME_NATIVE_X64 === "1"
      ? [prefix + "DLUME_NATIVE_X64"]
      : []),
    prefix + "INPUTCHARSET",
    "UTF8",
    prefix + "DVERSION=" + version,
    prefix + "DSIZE_KB=" + Math.ceil(size / 1024),
    "installer/lume.nsi",
  ],
  { stdio: "inherit" },
);
async function checksums() {
  const manifest = [];
  for (const name of ["Lume-Setup-x64.exe", "Lume-Windows-x64.zip"]) {
    const hash = crypto.createHash("sha256");
    for await (const chunk of fs.createReadStream("dist/" + name))
      hash.update(chunk);
    manifest.push(hash.digest("hex") + "  " + name);
  }
  fs.writeFileSync("dist/SHA256SUMS.txt", manifest.join("\n") + "\n");
  console.log(manifest.join("\n"));
}
checksums().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
