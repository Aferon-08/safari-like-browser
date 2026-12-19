// Approximate a curved lip with the gradient of a rounded rectangle's distance field.
// A displacement map is shared by surfaces with equal dimensions.
const lenses = new Map();
function lens(node) {
  if (
    !node.isConnected ||
    !node.offsetWidth ||
    !CSS.supports("backdrop-filter", "url(#lens)")
  )
    return;
  const w = node.offsetWidth,
    h = node.offsetHeight,
    r = Math.min(
      parseFloat(getComputedStyle(node).borderRadius) || 18,
      h / 2,
      w / 2,
    );
  const key =
    "lens" + [Math.round(w / 4), Math.round(h / 4), Math.round(r)].join("_");
  if (!lenses.has(key)) {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 520 / Math.max(w, h));
    const W = (canvas.width = Math.round(w * scale)),
      H = (canvas.height = Math.round(h * scale));
    const c = canvas.getContext("2d"),
      im = c.createImageData(W, H);
    const bevel = Math.min(r, 14);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const px = (x + 0.5) / scale - w / 2,
          py = (y + 0.5) / scale - h / 2;
        const dx = Math.max(0, Math.abs(px) - w / 2 + r) * Math.sign(px);
        const dy = Math.max(0, Math.abs(py) - h / 2 + r) * Math.sign(py);
        const d = Math.sqrt(dx * dx + dy * dy),
          t = Math.max(0, Math.min(1, (r - d) / bevel));
        const bend = (115 * (1 - t) ** 2) / (d || 1),
          i = (y * W + x) * 4;
        im.data[i] = 127.5 - dx * bend;
        im.data[i + 1] = 127.5 - dy * bend;
        im.data[i + 2] = 128;
        im.data[i + 3] = 255;
      }
    c.putImageData(im, 0, 0);
    const defs = document.querySelector("#filters defs");
    if (lenses.size >= 80) {
      const used = new Set(
        [...document.querySelectorAll(".glass,#selection")].map((el) =>
          el.style.getPropertyValue("--lens"),
        ),
      );
      const first =
        [...lenses.keys()].find((id) => !used.has("url(#" + id + ")")) ||
        lenses.keys().next().value;
      lenses.get(first).remove();
      lenses.delete(first);
    }
    defs.insertAdjacentHTML(
      "beforeend",
      '<filter id="' +
        key +
        '" color-interpolation-filters="sRGB" x="0%" y="0%" width="100%" height="100%"><feImage href="' +
        canvas.toDataURL() +
        '" x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="map"/><feDisplacementMap in="SourceGraphic" in2="map" scale="26" xChannelSelector="R" yChannelSelector="G"/></filter>',
    );
    lenses.set(key, defs.lastElementChild);
  }
  node.style.setProperty("--lens", "url(#" + key + ")");
}
const glassObserver = new ResizeObserver((entries) => {
  if (document.body.classList.contains("plain")) return;
  for (const entry of entries) {
    const node = entry.target;
    clearTimeout(node.lensTimer);
    // Keep using the current map while the sidebar or window is resizing.
    if (!node.style.getPropertyValue("--lens")) lens(node);
    else node.lensTimer = setTimeout(() => lens(node), 90);
  }
});
function observeGlass() {
  glassObserver.disconnect();
  for (const el of document.querySelectorAll(".glass,#selection"))
    glassObserver.observe(el);
}
document.addEventListener(
  "pointermove",
  (e) => {
    const g = e.target.closest(".glass");
    if (!g || reduced.matches || document.body.classList.contains("plain"))
      return;
    const b = g.getBoundingClientRect();
    g.style.setProperty("--x", Math.round(e.clientX - b.left) + "px");
    g.style.setProperty("--y", Math.round(e.clientY - b.top) + "px");
  },
  { passive: true },
);
