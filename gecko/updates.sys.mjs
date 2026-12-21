// A single updater per normal browser process. Only the bundled launcher can
// consult GitHub, select a file, validate it and schedule the cold-start install.
import { Subprocess } from "resource://gre/modules/Subprocess.sys.mjs";
import { Downloads } from "resource://gre/modules/Downloads.sys.mjs";

const command = Services.dirsvc.get("XREExeF", Ci.nsIFile).parent.parent;
const uninstaller = command.clone();
uninstaller.append("Uninstall.exe");
command.append("Lume.exe");
const clients = new Set();
let state = { status: "idle", installed: uninstaller.exists() };
let running = false;
let lastCheck = 0;
function emit(data) {
  state = data;
  for (const send of clients) send("update", state);
}
async function run(action, background = false) {
  if (running || !["check", "download", "cancel"].includes(action)) return;
  if (
    background &&
    (Date.now() - lastCheck < 6 * 3600 * 1000 || state.status === "ready")
  )
    return;
  const args = ["--update-" + action];
  if (action === "download") {
    if (!state.installed || state.status !== "available") return;
    args.push(state.version);
  }
  if (action === "cancel" && state.status !== "ready") return;
  running = true;
  lastCheck = Date.now();
  emit({
    ...state,
    status: action === "download" ? "downloading" : "checking",
    percent: 0,
  });
  try {
    const proc = await Subprocess.call({
      command: command.path,
      arguments: args,
    });
    let buffer = "",
      last;
    for (;;) {
      const chunk = await proc.stdout.readString();
      if (!chunk) break;
      const lines = (buffer + chunk).split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        last = JSON.parse(line);
        if (last.status === "downloading") emit(last);
      }
    }
    const result = await proc.wait();
    if (result.exitCode !== 0 || !last || last.status === "downloading")
      throw Error("Update helper stopped");
    emit(last);
  } catch {
    emit({ status: "error", installed: state.installed });
  } finally {
    running = false;
  }
}
export function watchUpdates(win, send, prefs) {
  clients.add(send);
  send("update", state);
  const check = () => {
    if (prefs()?.checkUpdates !== false) run("check", true);
  };
  const first = win.setTimeout(check, 2500);
  const periodic = win.setInterval(check, 6 * 3600 * 1000);
  return {
    command: run,
    async canRestart() {
      if (state.status !== "ready" || !state.installed || running)
        return "unavailable";
      if (
        Array.from(Services.wm.getEnumerator("navigator:browser")).length !== 1
      )
        return "windows";
      const list = await Downloads.getList(Downloads.ALL);
      if ((await list.getAll()).some((d) => !d.stopped)) return "downloads";
      return "ok";
    },
    close() {
      win.clearTimeout(first);
      win.clearInterval(periodic);
      clients.delete(send);
    },
  };
}
