// Used by the sandboxed UI and by Gecko's native popup surfaces. All
// coordinates are client CSS pixels in the window that owns the animation.
const LumeLiquid = (() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const contrast = matchMedia("(forced-colors: active)");
  const duration = 475;
  let running;
  function cancel() {
    const opening = !!running;
    running?.stop();
    running = null;
    return opening;
  }
  function open(surface, source, { dark, glow, glass, native = false }) {
    cancel();
    if (!surface || reduced.matches || contrast.matches) return;
    if (!glass || !source) {
      surface.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 125 });
      return;
    }
    // Keep the temporary liquid entirely outside the popup's hit area.
    // In a native panel the OS clips anything outside its final rectangle.
    const ns = "http://www.w3.org/2000/svg";
    function svg(tag, parent, attrs) {
      const node = document.createElementNS(ns, tag);
      for (const [key, value] of Object.entries(attrs))
        node.setAttribute(key, value);
      parent.appendChild(node);
      return node;
    }
    const drop = svg("svg", document.body, {
      "aria-hidden": "true",
      width: 72,
      height: 106,
      viewBox: "-36 0 72 106",
    });
    drop.style.cssText = `position:fixed;pointer-events:none;z-index:${native ? 9 : 21};
      left:${source.x - 36}px;top:${source.y - 20}px;overflow:visible;
      filter:drop-shadow(0 2px 3px #08193125)`;
    const grad = svg("linearGradient", svg("defs", drop, {}), {
      id: "lume-liquid-fill",
      x1: "0",
      y1: "0",
      x2: "0.28",
      y2: "1",
    });
    const colors = dark
      ? ["#8797ae", "#424b5b", "#343e4e", "#8097b9"]
      : ["#eaf4ff", "#fcfdff", "#d7e6f8", "#fbfdff"];
    for (const [i, color] of colors.entries())
      svg("stop", grad, { offset: [0, 0.23, 0.82, 1][i], "stop-color": color });
    const material = {
      fill: "url(#lume-liquid-fill)",
      stroke: dark ? "#ffffff65" : "#ffffffde",
      "stroke-width": 0.9,
    };
    const bead = svg("path", drop, material);
    const shine = svg("path", drop, {
      fill: "none",
      stroke: "#fff",
      "stroke-opacity": 0.84,
      "stroke-width": 1.7,
      "stroke-linecap": "round",
    });
    if (glow) bead.style.filter = "drop-shadow(0 3px 6px #2889fd91)";
    const animations = [];
    const play = (node, frames) => {
      const anim = node.animate(frames, { duration, easing: "linear" });
      animations.push(anim);
      return anim;
    };
    if (source.button)
      play(source.button, [
        { scale: "1" },
        { offset: 0.16, scale: ".91 1.1" },
        { offset: 0.34, scale: "1.065 .94" },
        { offset: 0.62, scale: "1" },
        { scale: "1" },
      ]);
    const origin = "calc(100% - 19px) 19px";
    const popup = play(
      surface,
      [
        { offset: 0, opacity: 0, transform: "scale(.03)", borderRadius: "50%" },
        {
          offset: 0.33,
          opacity: 0,
          transform: "translate(10px,-10px) scale(.067,.045)",
          borderRadius: "50%",
        },
        {
          offset: 0.435,
          opacity: 1,
          transform: "translate(4px,-4px) scale(.16,.11)",
          borderRadius: "33%",
          easing: "cubic-bezier(.22,.67,.23,1)",
        },
        {
          offset: 0.8,
          opacity: 1,
          transform: native ? "scale(1)" : "scale(1.007,1.012)",
          borderRadius: native ? "17px" : "22px",
          easing: "ease-out",
        },
        {
          opacity: 1,
          transform: "none",
          borderRadius: native ? "17px" : "22px",
        },
      ].map((frame) => ({ ...frame, transformOrigin: origin })),
    );
    if (!native)
      for (const child of surface.children) {
        play(child, [
          { opacity: 0 },
          { offset: 0.47, opacity: 0 },
          { offset: 0.7, opacity: 1 },
          { opacity: 1 },
        ]);
      }
    // A cubic waist connects the button and the falling bead. Its two
    // edges meet before the bead expands into the full-size panel.
    let raf;
    function draw() {
      const t = Math.min(1, (popup.currentTime || 0) / duration);
      const pull = Math.min(1, t / 0.33);
      const y = 40 + 31 * (1 - (1 - pull) ** 1.6);
      const r = 9 + 5 * pull;
      const waist = 9 * (1 - pull);
      // At the pinch, both halves share a tangent. Round the bead and
      // let the last meniscus retract into the button as the panel opens.
      const middle = (34 + y - r) / 2;
      const tip = 34 + Math.max(0, 1 - (t - 0.33) / 0.085) * 10;
      const arc = `A ${r} ${r} 0 1 0 ${r} ${y}`;
      const joined = `M -14 31 Q ${-waist} 35 ${-waist} ${middle}
        C ${-waist} ${y - r + 3} ${-r} ${y - r} ${-r} ${y} ${arc}
        C ${r} ${y - r} ${waist} ${y - r + 3} ${waist} ${middle}
        Q ${waist} 35 14 31 Q 0 38 -14 31 Z`;
      const split = `M -14 31 Q 0 ${tip + 6} 14 31 Q 0 38 -14 31 Z
        M ${-r} ${y} ${arc} A ${r} ${r} 0 1 0 ${-r} ${y} Z`;
      bead.setAttribute("d", t < 0.33 ? joined : split);
      shine.setAttribute(
        "d",
        `M ${-r * 0.74} ${y - 2} Q ${-r * 0.6} ${y - r * 0.78} ${-r * 0.19} ${y - r * 0.78}`,
      );
      drop.style.opacity = String(
        Math.min(1, t / 0.075, Math.max(0, (0.455 - t) / 0.065)),
      );
      if (t < 0.455) raf = requestAnimationFrame(draw);
      else drop.remove();
    }
    const stop = () => {
      cancelAnimationFrame(raf);
      drop.remove();
      for (const a of animations) a.cancel();
    };
    running = { stop };
    popup.onfinish = () => {
      if (running?.stop === stop) cancel();
    };
    draw();
  }
  reduced.addEventListener("change", cancel);
  return { open, cancel };
})();
