// Sandboxed, isolated preload. Only signal invalidation; never send page data.
const { ipcRenderer } = require("electron");
let enabled = false,
  frame = 0,
  settled,
  dynamic,
  late,
  last = -Infinity;
function signal() {
  if (!enabled || document.hidden) return;
  last = performance.now();
  ipcRenderer.sendToHost("edges-dirty");
}
function dirty() {
  if (!enabled || frame || document.hidden) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    if (performance.now() - last >= 12) signal();
    clearTimeout(settled);
    settled = setTimeout(signal, 98);
    clearTimeout(late);
    late = setTimeout(signal, 510);
  });
}
// Do not keep sampling a stationary canvas at video speed. Scroll, DOM
// and load events always bypass this backoff.
let quiet = false;
ipcRenderer.on("edges-quiet", (_, value) => {
  quiet = value;
});
function checkMotion() {
  clearTimeout(dynamic);
  if (!enabled || document.hidden) return;
  const near = (node) => {
    if (!node?.getBoundingClientRect) return false;
    const r = node.getBoundingClientRect();
    return (
      r.bottom > 0 &&
      r.right > 0 &&
      r.left < innerWidth &&
      r.top < innerHeight &&
      (r.left < 120 || r.top < 60)
    );
  };
  if (
    [...document.querySelectorAll("video,canvas,img[src*='.gif' i]")].some(
      (n) => near(n) && (!n.paused || n.tagName !== "VIDEO"),
    ) ||
    document
      .getAnimations()
      .some((a) => a.playState === "running" && near(a.effect?.target))
  ) {
    dirty();
    dynamic = setTimeout(checkMotion, quiet ? 650 : 85);
  }
}
let inspect;
function changed() {
  dirty();
  if (!inspect)
    inspect = setTimeout(() => {
      inspect = 0;
      checkMotion();
    }, 170);
}
const observer = new MutationObserver(changed);
const events = [
  "scroll",
  "resize",
  "load",
  "transitionrun",
  "animationstart",
  "playing",
  "seeked",
  "visibilitychange",
  "pageshow",
];
ipcRenderer.on("watch-edges", (_, on) => {
  if (enabled === on) return;
  enabled = on;
  quiet = false;
  for (const event of events)
    if (on)
      window.addEventListener(event, changed, { capture: true, passive: true });
    else window.removeEventListener(event, changed, true);
  if (on) {
    observer.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    changed();
  } else {
    observer.disconnect();
    cancelAnimationFrame(frame);
    frame = 0;
    clearTimeout(late);
    clearTimeout(settled);
    clearTimeout(dynamic);
    clearTimeout(inspect);
    inspect = 0;
  }
});
