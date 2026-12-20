// Package an independent, unsigned Lume build of the desktop host. Only edit
// Windows resources. In particular, never distribute the upstream signature
// next to a modified executable.
const fs = require("node:fs");
const path = require("node:path");
const res = require("resedit");

function brandWindows(engine) {
  const source = path.join(engine, "firefox.exe");
  const host = res.NtExecutable.from(fs.readFileSync(source), {
    ignoreCert: true,
  });
  const resources = res.NtExecutableResource.from(host);
  // The shell resolves the taskbar's indirect display name with LoadString,
  // independently of the executable's VERSIONINFO.
  const strings = res.Resource.StringTable.fromEntries(1033, resources.entries);
  if (strings.getById(103) !== "Firefox")
    throw Error("Check the taskbar display name in the new Gecko build");
  strings.setById(103, "Lume");
  strings.replaceStringEntriesForExecutable(resources);
  const icons = res.Data.IconFile.from(
    fs.readFileSync("app/assets/logo.ico"),
  ).icons.map((i) => i.data);
  const groups = res.Resource.IconGroupEntry.fromEntries(resources.entries);
  // Gecko has several icon indexes, including private and profile windows.
  for (const { id, lang } of groups)
    res.Resource.IconGroupEntry.replaceIconsForResource(
      resources.entries,
      id,
      lang,
      icons,
    );
  const vi = res.Resource.VersionInfo.fromEntries(resources.entries)[0];
  for (const language of vi.getAllLanguagesForStringValues())
    vi.setStringValues(language, {
      CompanyName: "Lume Browser",
      ProductName: "Lume",
      FileDescription: "Lume",
      InternalName: "Lume",
      OriginalFilename: "Lume.exe",
      ProductVersion: require("../package.json").version,
    });
  vi.outputToResourceEntries(resources.entries);
  resources.outputResource(host);
  const dest = path.join(engine, "Lume.exe");
  fs.writeFileSync(dest, Buffer.from(host.generate()));
  fs.unlinkSync(source);
  fs.rmSync(source + ".sig", { force: true });
  fs.renameSync(
    path.join(engine, "firefox.VisualElementsManifest.xml"),
    path.join(engine, "Lume.VisualElementsManifest.xml"),
  );
  for (const size of [70, 150])
    fs.copyFileSync(
      "app/assets/logo.png",
      path.join(
        engine,
        "browser",
        "VisualElements",
        "VisualElements_" + size + ".png",
      ),
    );
  return dest;
}
module.exports = { brandWindows };
