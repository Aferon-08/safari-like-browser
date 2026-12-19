const fs = require("node:fs"),
  { icons } = require("lucide");
fs.mkdirSync("app/vendor", { recursive: true });
for (const [lib, file] of [
  ["darkreader", "darkreader.js"],
  ["@mozilla/readability", "Readability.js"],
  ["darkreader", "LICENSE"],
  ["@mozilla/readability", "LICENSE.md"],
  ["lucide", "LICENSE"],
])
  fs.copyFileSync(
    "node_modules/" + lib + "/" + file,
    "app/vendor/" +
      (file.startsWith("LICENSE")
        ? lib.split("/").at(-1) + "-LICENSE.txt"
        : file),
  );
const names =
  "Layers PanelLeft ChevronDown ChevronRight ChevronLeft ChevronUp ArrowLeft ArrowRight ArrowUp ArrowDown RotateCw Share Plus Minus X Check Copy Square SquarePen Search Ellipsis EllipsisVertical Settings SlidersHorizontal CircleArrowDown BookOpen BookMarked Bookmark BookmarkPlus History Clock3 Star StarOff ShieldHalf ShieldCheck Shield ShieldOff LockKeyhole Globe Globe2 House Link Link2 ExternalLink Folder FolderPlus FolderOpen LayoutGrid Columns2 PanelTop PanelsTopLeft UserRound UserRoundPlus UserRoundCheck CircleUserRound SquareDashedMousePointer Trash2 Pin PinOff Volume2 VolumeX Eye EyeOff Glasses FileText Maximize Minimize Moon Sun SunMoon Laptop Palette Image Images Play Pause Download RefreshCw Printer ListFilter List Music Compass TriangleAlert Info CircleHelp CirclePlus SquareArrowUp SquareArrowOutUpRight SquareStack SquareMenu PanelLeftOpen PanelLeftClose TextAlignStart AlignLeft Rows2 MoreHorizontal Menu ZoomIn ZoomOut MousePointerClick WandSparkles Languages AudioLines Pencil ScanLine CircleX Eraser BookOpenText ShieldAlert Network Gauge HardDriveDownload BetweenHorizonalStart CircleDot Circle ArrowUpRight BookmarkCheck Wrench BadgeCheck MoveLeft Columns3 RectangleVertical BriefcaseBusiness GraduationCap Coffee CodeXml Settings2".split(
    " ",
  );
const out = {};
for (const n of names) {
  if (!icons[n]) continue;
  out[n] = icons[n]
    .map(
      ([tag, attrs]) =>
        "<" +
        tag +
        " " +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(" ") +
        "/>",
    )
    .join("");
}
fs.writeFileSync("app/vendor/icons.js", "const icons=" + JSON.stringify(out));
console.log(names.filter((n) => !icons[n]));
