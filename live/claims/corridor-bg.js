/**
 * Vortex Claims — Matte Jet-Black & Signal Red 3D Corridor
 * Clean neutral obsidian void (#080808), signal red atmospheric wash (#E50914),
 * crisp architectural perspective frames, and subtle depth motes synced to scroll.
 */

function hexToRgb(hex) {
  const clean = (hex || "#E50914").replace("#", "");
  const n = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function initCorridorCanvas(canvas) {
  let targetTint = hexToRgb("#E50914");
  let curTint = [...targetTint];
  let scrollProgress = 0;
  let smoothScroll = 0;
  let paused = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const setTint = (hex) => {
    targetTint = hexToRgb(hex);
  };
  const setProgress = (p) => {
    scrollProgress = Math.max(0, Math.min(1, p));
  };
  const setPaused = (v) => {
    paused = Boolean(v);
  };

  if (!canvas) return { setTint, setProgress, setPaused };
  const ctx = canvas.getContext("2d");
  if (!ctx) return { setTint, setProgress, setPaused };

  let w = 0;
  let h = 0;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener("resize", resize);

  const COUNT = 220;
  const particles = Array.from({ length: COUNT }, () => ({
    x: (Math.random() - 0.5) * 2.8,
    y: (Math.random() - 0.5) * 2.0,
    z: 0.25 + Math.random() * 4.2,
    r: 0.65 + Math.random() * 1.25,
    drift: (Math.random() - 0.5) * 0.00014,
  }));

  const FRAMES = 7;

  let mx = 0;
  let my = 0;
  let tmx = 0;
  let tmy = 0;
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "touch") return;
      tmx = (e.clientX / Math.max(1, w) - 0.5) * 2;
      tmy = (e.clientY / Math.max(1, h) - 0.5) * 2;
    },
    { passive: true },
  );

  const draw = () => {
    for (let i = 0; i < 3; i++) curTint[i] += (targetTint[i] - curTint[i]) * 0.05;
    const prevScroll = smoothScroll;
    smoothScroll += (scrollProgress - smoothScroll) * 0.08;
    const vel = (smoothScroll - prevScroll) * 30;

    mx += (tmx - mx) * 0.05;
    my += (tmy - my) * 0.05;

    const [tr, tg, tb] = curTint.map((v) => Math.round(v));

    // True neutral matte jet-black base
    ctx.fillStyle = "#080808";
    ctx.fillRect(0, 0, w, h);

    // Cinematic signal-red editorial wash (bottom-right & drifting slightly on scroll)
    const gx = w * (0.62 - Math.sin(smoothScroll * Math.PI * 1.6) * 0.18 + mx * 0.05);
    const gy = h * (0.72 + my * 0.04);
    const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(w, h) * 0.68);
    grad.addColorStop(0, `rgba(${tr}, ${tg}, ${tb}, 0.16)`);
    grad.addColorStop(0.45, `rgba(${tr}, ${tg}, ${tb}, 0.045)`);
    grad.addColorStop(1, "rgba(8, 8, 8, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Crisp perspective architectural corridor frames receding in Z
    const cx = w * 0.5 - mx * 20;
    const cy = h * 0.5 - my * 14;
    const fov = Math.min(w, h) * 0.85;
    const zOffset = smoothScroll * 3.6;

    ctx.lineWidth = 1;
    for (let i = 0; i < FRAMES; i++) {
      let z = ((i * 0.85 - zOffset) % (FRAMES * 0.85) + FRAMES * 0.85) % (FRAMES * 0.85);
      if (z < 0.25) continue;
      const scale = fov / (z * 1.45);
      const fw = scale * 1.65;
      const fh = scale * 1.05;
      const alpha = Math.max(0, Math.min(0.075, (1 - z / (FRAMES * 0.85)) * 0.085));
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.strokeRect(cx - fw / 2, cy - fh / 2, fw, fh);
    }

    // Crisp signal-red horizon line
    const hy = h * 0.80 - my * 6;
    const hGrad = ctx.createLinearGradient(0, hy, w, hy);
    hGrad.addColorStop(0, "rgba(229, 9, 20, 0)");
    hGrad.addColorStop(0.5, `rgba(${tr}, ${tg}, ${tb}, 0.34)`);
    hGrad.addColorStop(1, "rgba(229, 9, 20, 0)");
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, hy, w, 1);

    // Subtle matte dust motes
    for (let i = 0; i < COUNT; i++) {
      const p = particles[i];
      if (!paused) {
        p.z -= 0.0020 + vel * 0.05;
        p.x += p.drift;
      }
      if (p.z < 0.2) p.z += 4.3;
      if (p.z > 4.5) p.z -= 4.3;

      const k = fov / (p.z * 1.35);
      const sx = cx + p.x * k;
      const sy = cy + p.y * k;
      if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue;

      const size = Math.max(0.6, (p.r / p.z) * 1.1);
      const alpha = Math.max(0.04, Math.min(0.36, (1 - p.z / 4.5) * 0.38));
      ctx.fillStyle = i % 3 === 0 ? `rgba(${tr}, ${tg}, ${tb}, ${alpha.toFixed(3)})` : `rgba(255, 255, 255, ${(alpha * 0.65).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, size, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(draw);
  };

  requestAnimationFrame(draw);
  return { setTint, setProgress, setPaused };
}

/** Subtle matte cursor light. */
export function initCursorGlow(glowEl) {
  if (!glowEl || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!window.matchMedia("(pointer: fine)").matches) return;

  let x = -999;
  let y = -999;
  let tx = -999;
  let ty = -999;
  let started = false;

  window.addEventListener(
    "pointermove",
    (e) => {
      tx = e.clientX;
      ty = e.clientY;
      if (!started) {
        x = tx;
        y = ty;
        started = true;
      }
    },
    { passive: true },
  );

  const tick = () => {
    if (started) {
      x += (tx - x) * 0.14;
      y += (ty - y) * 0.14;
      glowEl.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
