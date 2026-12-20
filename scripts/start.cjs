const path = require("node:path"),
  fs = require("node:fs");
const { prepare } = require("./runtime.cjs");
const engine = path.resolve("dist/dev-engine"),
  profile = path.resolve("test-output/dev");
fs.mkdirSync(profile, { recursive: true });
const binary = prepare(
  process.platform === "win32" ? "win64" : "linux-x86_64",
  engine,
  true,
);
require("node:child_process").execFileSync(
  binary,
  [
    "-app",
    path.join(engine, "browser", "application.ini"),
    "-profile",
    profile,
    "-purgecaches",
  ],
  { stdio: "inherit" },
);
