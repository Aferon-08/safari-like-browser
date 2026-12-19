// The displayed document owns exactly one pair of low-resolution edge textures.
// Reject late frames even when the user switches away and back to the same tab.
const edges = (() => {
  let view,
    dark,
    epoch = 0,
    busy = false,
    pending = false,
    queued = 0,
    last = -Infinity,
    retries = 0,
    vertical;
  const top = $("edgeTop"),
    left = $("edgeLeft"),
    cap = $("edgeCap");
  const previous = new Map();
  let unchanged = 0;
  function paint(node, data) {
    const ctx = node.getContext("2d");
    if (data.length !== node.width * node.height * 4) return;
    const prev = previous.get(node);
    if (prev && data.every((v, i) => v === prev[i])) return;
    previous.set(node, data);
    const img = ctx.createImageData(node.width, node.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      img.data[i] = data[i + 2];
      img.data[i + 1] = data[i + 1];
      img.data[i + 2] = data[i];
      img.data[i + 3] = 255;
      sum += data[i + 2] * 0.21 + data[i + 1] * 0.72 + data[i] * 0.07;
    }
    // Blur before scaling. Two small separable kernels avoid a full-size
    // filter pass on every frame, especially when compositing in software.
    const { width: w, height: h } = node;
    const pixels = img.data;
    const scratch = new Uint8ClampedArray(pixels.length);
    for (let n = 0; n < 2; n++) {
      for (let j = 0; j < pixels.length; j++) {
        const x = (j >> 2) % w;
        scratch[j] =
          (pixels[x ? j - 4 : j] +
            2 * pixels[j] +
            pixels[x === w - 1 ? j : j + 4]) /
          4;
      }
      const stride = w * 4;
      for (let j = 0; j < pixels.length; j++) {
        pixels[j] =
          (scratch[j < stride ? j : j - stride] +
            2 * scratch[j] +
            scratch[j >= stride * (h - 1) ? j : j + stride]) /
          4;
      }
    }
    ctx.putImageData(img, 0, 0);
    const brightness = (sum * 4) / data.length / 255;
    const veil = body.classList.contains("dark") ? brightness : 1 - brightness;
    node.style.opacity = (0.86 - veil * 0.35).toFixed(2);
    if (node === left) {
      // Extend the top texel over the part above the page viewport.
      cap.getContext("2d").putImageData(img, 0, 0, 0, 0, w, 1);
      cap.style.opacity = node.style.opacity;
    }
    return true;
  }
  function watch(target, on) {
    if (!target?.isConnected) return;
    try {
      target.send("watch-edges", on).catch(() => {});
    } catch {
      /* guest already detached */
    }
  }
  function stop() {
    ++epoch;
    previous.clear();
    unchanged = 0;
    retries = 0;
    clearTimeout(queued);
    queued = 0;
    // A capture for a now-hidden surface may not resolve until it is shown again.
    // Do not let its pending IPC hold up the newly selected document.
    busy = false;
    pending = false;
    watch(view, false);
    view = null;
    for (const node of [top, left, cap]) {
      node.getContext("2d").clearRect(0, 0, node.width, node.height);
      node.style.opacity = 0;
    }
  }
  function refresh() {
    const next =
      prefs?.glass &&
      prefs.tint &&
      !document.hidden &&
      !body.classList.contains("video") &&
      $("reader").hidden &&
      $("overview").hidden &&
      active?.ready &&
      !active.error &&
      !active.departing
        ? active.view
        : null;
    const side = prefs?.layout === "vertical";
    if (next === view && side === vertical) {
      if (dark !== body.classList.contains("dark")) {
        dark = !dark;
        previous.clear();
        request();
      }
      return;
    }
    dark = body.classList.contains("dark");
    stop();
    vertical = side;
    if (!next) return;
    view = next;
    watch(next, true);
    request();
  }
  function request() {
    if (!view) return;
    pending = true;
    if (!busy && !queued)
      queued = setTimeout(sample, Math.max(0, 16 + last - performance.now()));
  }
  async function sample() {
    queued = 0;
    if (!view) return;
    busy = true;
    pending = false;
    last = performance.now();
    const id = epoch;
    try {
      const data = await call("edges", view.getWebContentsId(), [
        view.clientWidth,
        view.clientHeight,
        vertical,
      ]);
      // On fast switches Chromium can expose the guest before its first
      // compositor frame exists. Retry only the missing initial strips.
      if (id === epoch && view && view === active?.view) {
        if ((!data?.[0] || (vertical && !data?.[1])) && retries < 3) {
          const delay = 45 * ++retries;
          setTimeout(() => {
            if (id === epoch && previous.size < (vertical ? 2 : 1)) request();
          }, delay);
        }
        if (!data) return;
        const upper = data[0] && paint(top, data[0]);
        const side = data[1] && paint(left, data[1]);
        if (upper || side) {
          if (unchanged >= 8) view.send("edges-quiet", false).catch(() => {});
          unchanged = 0;
        } else if (++unchanged === 8)
          view.send("edges-quiet", true).catch(() => {});
      }
    } catch {
    } finally {
      if (id === epoch) {
        busy = false;
        if (pending) request();
      }
    }
  }
  document.addEventListener("visibilitychange", refresh);
  const observer = new MutationObserver(refresh);
  for (const node of [$("reader"), $("overview")])
    observer.observe(node, { attributeFilter: ["hidden"] });
  return { stop, refresh, request };
})();
