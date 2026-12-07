/**
 * VORTEX^ 3D Scroll-Driven Optical Eye & Aperture Flow Engine (eye-flow.js)
 *
 * Drives a 60fps WebGL-grade HTML5 Canvas 3D animation scrubbed directly by scroll:
 *   - Phase 1 (p = 0.00 -> 0.36): The 3D Optical Eye awakens — geometric eyelids part,
 *     12 interlocking obsidian aperture blades dilate, 28 concentric op-art wave rings
 *     warp around the cursor-tracking Signal-Red pupil, and a crimson laser sweeps the lens.
 *   - Phase 2 (p = 0.36 -> 0.78): Camera flies INTO the dilating red pupil — 3D depth rings
 *     rush past in perspective (fov / (fov + z)) while the iris perimeter becomes a 360°
 *     calibrated optical viewfinder around the VANA kinetic stages (INTAKE/COVERAGE/DAMAGE/RESERVE).
 *   - Phase 3 (p = 0.78 -> 1.00): Optical target reticle locks onto the claim gap (+$6,440)
 *     and transitions smoothly into the 3D Bento Studio & Volumetric 3D Damage Studio.
 */

export function initEyeScrollFlow() {
  const canvas = document.getElementById("eyeFlowCanvas");
  const track = document.getElementById("eyeCinemaTrack");
  if (!canvas || !track) return null;

  const ctx = canvas.getContext("2d", { alpha: true });
  let width = 1;
  let height = 1;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // Smoothly interpolated scroll progress (0.0 -> 1.0) & cursor offset (-1.0 -> 1.0)
  let targetP = 0;
  let smoothP = 0;
  let targetMX = 0;
  let targetMY = 0;
  let smoothMX = 0;
  let smoothMY = 0;
  let clock = 0;
  let paused = false;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width || window.innerWidth);
    height = Math.max(1, rect.height || window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const readScroll = () => {
    const r = track.getBoundingClientRect();
    const vh = window.innerHeight || 1;
    const scrollable = Math.max(1, r.height - vh);
    targetP = Math.max(0, Math.min(1, -r.top / scrollable));
  };

  window.addEventListener("resize", () => {
    resize();
    readScroll();
  });
  window.addEventListener("scroll", readScroll, { passive: true });
  window.addEventListener(
    "pointermove",
    (e) => {
      targetMX = ((e.clientX / Math.max(1, window.innerWidth)) - 0.5) * 2;
      targetMY = ((e.clientY / Math.max(1, window.innerHeight)) - 0.5) * 2;
    },
    { passive: true },
  );

  resize();
  readScroll();

  // DOM elements scrubbed in sync with the 3D Eye
  const phase1 = document.getElementById("eyePhaseVision");
  const phase2 = document.getElementById("eyePhaseCapabilities");
  const vLine1 = document.getElementById("vLine1");
  const vLine2 = document.getElementById("vLine2");
  const vLine3 = document.getElementById("vLine3");
  const hudStageTag = document.getElementById("eyeHudStageTag");
  const hudZoomTag = document.getElementById("eyeHudZoomTag");
  const hudPupilTag = document.getElementById("eyeHudPupilTag");
  const scrollHint = document.getElementById("eyeScrollHint");
  const lensWindow = document.getElementById("eyeLensWindow");

  function updateDomLayers(p, mx, my) {
    // Phase 1 (0.00 -> 0.40): Staggered VANA headline parts horizontally & zooms into the live 3D Eye
    if (phase1) {
      const p1 = Math.max(0, Math.min(1, p / 0.38));
      const fade1 = 1 - Math.pow(Math.max(0, (p - 0.24) / 0.16), 1.5);
      phase1.style.opacity = Math.max(0, Math.min(1, fade1)).toFixed(3);
      phase1.style.pointerEvents = fade1 > 0.25 ? "auto" : "none";
      const scale1 = 1 + p1 * 0.18;
      const tiltX = (my * -4 + p1 * 6).toFixed(2);
      const tiltY = (mx * 5).toFixed(2);
      phase1.style.transform = `perspective(1400px) translate3d(0, ${(-p1 * 32).toFixed(1)}px, 0) rotateX(${tiltX}deg) rotateY(${tiltY}deg) scale(${scale1.toFixed(3)})`;
      if (vLine1) {
        vLine1.style.transform = `translate3d(${(p1 * 118 + mx * 14).toFixed(1)}px, 0, 0)`;
        vLine1.style.backgroundPosition = `${(50 + mx * 24 + p1 * 40).toFixed(1)}% 50%`;
      }
      if (vLine2) {
        vLine2.style.transform = `translate3d(${(-p1 * 132 + mx * -14).toFixed(1)}px, 0, 0)`;
        vLine2.style.backgroundPosition = `${(50 - mx * 24 - p1 * 40).toFixed(1)}% 50%`;
      }
      if (vLine3) {
        vLine3.style.transform = `translate3d(${(p1 * 102 + mx * 10).toFixed(1)}px, 0, 0)`;
        vLine3.style.backgroundPosition = `${(50 + mx * 18 + p1 * 32).toFixed(1)}% 50%`;
      }
      if (lensWindow) {
        // Dilate the panoramic aperture window open as the user scrolls
        lensWindow.style.transform = `scaleY(${(1 + p1 * 0.28).toFixed(3)})`;
      }
    }

    // Phase 2 (0.34 -> 1.00): Inside the Iris — VANA Kinetic Drum + 3D Holographic Deck
    if (phase2) {
      const enter = Math.max(0, Math.min(1, (p - 0.32) / 0.12));
      phase2.style.opacity = enter.toFixed(3);
      phase2.style.pointerEvents = enter > 0.35 ? "auto" : "none";
      const zLift = (1 - enter) * -140;
      const rotX = (1 - enter) * 16 + my * -3.5;
      const rotY = mx * 4.5;
      phase2.style.transform = `perspective(1400px) translate3d(0, ${((1 - enter) * 32).toFixed(1)}px, ${zLift.toFixed(1)}px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
    }

    if (hudStageTag) {
      if (p < 0.34) hudStageTag.textContent = "[01 · OPTICAL EYE AWAKENING]";
      else if (p < 0.52) hudStageTag.textContent = "[02 · IRIS SCAN // INTAKE]";
      else if (p < 0.68) hudStageTag.textContent = "[03 · IRIS SCAN // COVERAGE DIFF]";
      else if (p < 0.84) hudStageTag.textContent = "[04 · IRIS SCAN // 3D DAMAGE]";
      else hudStageTag.textContent = "[05 · TARGET LOCKED // RESERVE]";
    }
    if (hudZoomTag) {
      const zoom = (1 + p * 3.8).toFixed(2);
      const aperture = Math.round(28 + p * 72);
      hudZoomTag.textContent = `IRIS APERTURE ${aperture}% · ZOOM ${zoom}x`;
    }
    if (hudPupilTag) {
      hudPupilTag.textContent = `RETICLE X:${(mx * 45).toFixed(1)}° Y:${(my * 32).toFixed(1)}°`;
    }
    if (scrollHint) {
      scrollHint.style.opacity = Math.max(0, 1 - p * 4).toFixed(2);
    }
  }

  function drawFrame() {
    clock += paused ? 0 : 0.016;
    smoothP += (targetP - smoothP) * 0.11;
    smoothMX += (targetMX - smoothMX) * 0.10;
    smoothMY += (targetMY - smoothMY) * 0.10;

    updateDomLayers(smoothP, smoothMX, smoothMY);

    ctx.clearRect(0, 0, width, height);

    const cx = width * 0.5 + smoothMX * 32 * (1 - smoothP * 0.35);
    // In Phase 1 (p=0), anchor the 3D Eye inside the top panoramic aperture window (y=26% of viewport),
    // then glide smoothly to the exact viewport center (y=50%) as the iris dilates into Phase 2!
    const eyeYRatio = 0.255 + Math.min(1, smoothP / 0.38) * 0.245;
    const cy = height * eyeYRatio + smoothMY * 20 * (1 - smoothP * 0.35);
    const minDim = Math.min(width, height);

    // Zoom factor as you scroll into the Eye (1.0x -> 2.85x)
    const zoom = 1 + Math.pow(smoothP, 1.32) * 1.95;
    // Eyelid openness: starts at 0.54 + gentle breathing, opens to 1.42x on scroll
    const lidOpen = Math.min(1.45, 0.54 + Math.sin(clock * 1.5) * 0.035 + smoothP * 1.18);
    const baseR = minDim * 0.31 * zoom;

    // 1. Deep Crimson Ambient Radial Halo behind the Eye
    const bgGlow = ctx.createRadialGradient(cx, cy, baseR * 0.05, cx, cy, baseR * 1.65);
    bgGlow.addColorStop(0, `rgba(229, 9, 20, ${(0.38 + smoothP * 0.16).toFixed(3)})`);
    bgGlow.addColorStop(0.45, "rgba(95, 5, 10, 0.22)");
    bgGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = bgGlow;
    ctx.fillRect(0, 0, width, height);

    // 2. 3D Perspective Concentric Op-Art Ripple Rings (SYNQ + VANA Tunnel)
    const RING_COUNT = 24;
    for (let i = 0; i < RING_COUNT; i++) {
      // Flowing Z-depth scrubbed by scroll + subtle continuous drift
      const depthFrac = ((i / RING_COUNT) + smoothP * 1.6 + clock * 0.04) % 1;
      const r = baseR * (0.18 + Math.pow(depthFrac, 1.45) * 1.55);
      const alpha = Math.sin(depthFrac * Math.PI) * 0.28;
      const isCrimson = i % 4 === 0;

      ctx.beginPath();
      // Slight elliptical compression linked to eyelid openness & cursor tilt
      const ry = r * Math.min(1, 0.54 + lidOpen * 0.42);
      ctx.ellipse(
        cx + smoothMX * (depthFrac - 0.5) * 34,
        cy + smoothMY * (depthFrac - 0.5) * 24,
        r,
        ry,
        smoothMX * 0.06,
        0,
        Math.PI * 2,
      );
      ctx.strokeStyle = isCrimson
        ? `rgba(229, 9, 20, ${(alpha * 1.75).toFixed(3)})`
        : `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = isCrimson ? 1.8 : 1.0;
      ctx.stroke();
    }

    // 3. Outer Calibrated 360° Optical Degree Ring (rotates with scroll)
    const degR = baseR * 0.92;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(smoothP * Math.PI * 1.4 + clock * 0.12);
    const TICKS = 72;
    for (let t = 0; t < TICKS; t++) {
      const ang = (t / TICKS) * Math.PI * 2;
      const major = t % 6 === 0;
      const r0 = degR * (major ? 0.94 : 0.97);
      const r1 = degR;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
      ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      ctx.strokeStyle = major ? "rgba(255, 255, 255, 0.62)" : "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = major ? 1.6 : 0.9;
      ctx.stroke();
    }
    ctx.restore();

    // 4. 12 Interlocking 3D Mechanical Iris Aperture Blades (dilate open on scroll!)
    const BLADES = 12;
    const irisOuterR = baseR * 0.78;
    // Aperture inner radius dilates from 0.22 -> 0.64 as you scroll
    const dilation = 0.22 + smoothP * 0.44;
    const pupilR = irisOuterR * dilation;

    ctx.save();
    ctx.translate(cx + smoothMX * 14, cy + smoothMY * 10);
    const bladeTwist = smoothP * 1.35 + clock * 0.08;
    for (let b = 0; b < BLADES; b++) {
      const a0 = (b / BLADES) * Math.PI * 2 + bladeTwist;
      const a1 = ((b + 1.35) / BLADES) * Math.PI * 2 + bladeTwist;
      const aMid = a0 + 0.38 * (1 - smoothP * 0.45);

      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * irisOuterR, Math.sin(a0) * irisOuterR);
      ctx.lineTo(Math.cos(a1) * irisOuterR, Math.sin(a1) * irisOuterR);
      ctx.lineTo(Math.cos(aMid) * pupilR, Math.sin(aMid) * pupilR);
      ctx.closePath();

      ctx.fillStyle = b % 2 === 0 ? "rgba(10, 10, 10, 0.78)" : "rgba(18, 18, 18, 0.72)";
      ctx.fill();
      ctx.strokeStyle = b % 3 === 0 ? "rgba(229, 9, 20, 0.55)" : "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = 1.15;
      ctx.stroke();
    }
    ctx.restore();

    // 5. Glowing Signal-Red Pupil Portal & Cursor-Tracking Reticle Core
    const px = cx + smoothMX * 22;
    const py = cy + smoothMY * 16;
    const coreGrad = ctx.createRadialGradient(px, py, pupilR * 0.05, px, py, pupilR * 1.15);
    // Fade core center opacity slightly in Phase 2 so VANA text inside the pupil is ultra-crisp
    const coreCenterAlpha = Math.max(0.18, 0.78 - smoothP * 0.55);
    coreGrad.addColorStop(0, `rgba(255, 26, 38, ${coreCenterAlpha.toFixed(3)})`);
    coreGrad.addColorStop(0.55, `rgba(180, 8, 14, ${(coreCenterAlpha * 0.65).toFixed(3)})`);
    coreGrad.addColorStop(1, "rgba(0, 0, 0, 0.1)");

    ctx.beginPath();
    ctx.arc(px, py, pupilR, 0, Math.PI * 2);
    ctx.fillStyle = coreGrad;
    ctx.fill();
    ctx.strokeStyle = "#E50914";
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Inner dashed white target ring inside pupil
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-smoothP * Math.PI * 1.8 - clock * 0.2);
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, pupilR * 0.72, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.68)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.setLineDash([]);

    // Precision crosshair ticks inside pupil
    const chR = pupilR * 0.34;
    ctx.beginPath();
    ctx.moveTo(-chR, 0);
    ctx.lineTo(chR, 0);
    ctx.moveTo(0, -chR);
    ctx.lineTo(0, chR);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.52)";
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Specular white highlight dot on iris lens
    ctx.beginPath();
    ctx.arc(-pupilR * 0.28, -pupilR * 0.28, Math.max(3, pupilR * 0.07), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fill();
    ctx.restore();

    // 6. Sculpted Outer Eye Contour (Upper & Lower Eyelids that open with scroll)
    const eyeW = baseR * 1.32;
    const eyeH = baseR * 0.66 * lidOpen;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - eyeW, cy);
    ctx.bezierCurveTo(cx - eyeW * 0.45, cy - eyeH, cx + eyeW * 0.45, cy - eyeH, cx + eyeW, cy);
    ctx.bezierCurveTo(cx + eyeW * 0.45, cy + eyeH, cx - eyeW * 0.45, cy + eyeH, cx - eyeW, cy);
    ctx.closePath();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.82)";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    // 7. Horizontal Crimson Optical Laser Scanline sweeping across the Eye
    const laserY = cy + Math.sin(clock * 1.9 + smoothP * 6) * (eyeH * 0.55);
    const laserGrad = ctx.createLinearGradient(0, laserY, width, laserY);
    laserGrad.addColorStop(0, "rgba(229, 9, 20, 0)");
    laserGrad.addColorStop(0.2, "rgba(229, 9, 20, 0.55)");
    laserGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.92)");
    laserGrad.addColorStop(0.8, "rgba(229, 9, 20, 0.55)");
    laserGrad.addColorStop(1, "rgba(229, 9, 20, 0)");
    ctx.beginPath();
    ctx.moveTo(0, laserY);
    ctx.lineTo(width, laserY);
    ctx.strokeStyle = laserGrad;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    requestAnimationFrame(drawFrame);
  }

  requestAnimationFrame(drawFrame);

  return {
    setPaused(val) {
      paused = Boolean(val);
    },
  };
}
