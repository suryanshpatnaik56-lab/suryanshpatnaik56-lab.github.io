// VORTEX^ 3D Damage Selector — vanilla CSS-3D, zero dependencies.
// Severity/zone math lives server-side in app/adjudication.py (deterministic).
const SEV = ["none", "minor", "moderate", "severe"];

// Each shape: [zoneId, svgTag, attrs]. Multiple shapes may share a zone.
const MODELS = {
  auto: {
    viewBox: "0 0 240 460",
    outline: "M70 22 Q120 6 170 22 L196 60 L206 150 L208 300 L200 400 L176 440 Q120 452 64 440 L40 400 L32 300 L34 150 L44 60 Z",
    shapes: [
      ["front_bumper", "path", { d: "M70 22 Q120 6 170 22 L184 44 L56 44 Z" }],
      ["hood", "path", { d: "M56 48 L184 48 L194 128 L46 128 Z" }],
      ["windshield", "path", { d: "M48 132 L192 132 L178 176 L62 176 Z" }],
      ["roof", "rect", { x: 64, y: 180, width: 112, height: 112, rx: 6 }],
      ["left_doors", "path", { d: "M36 150 L58 150 L58 300 L34 300 Z" }],
      ["right_doors", "path", { d: "M182 150 L206 150 L208 300 L182 300 Z" }],
      ["rear_quarter", "path", { d: "M34 304 L58 304 L60 396 L42 396 Z" }],
      ["rear_quarter", "path", { d: "M182 304 L208 304 L198 396 L180 396 Z" }],
      ["trunk", "path", { d: "M64 296 L176 296 L176 392 L64 392 Z" }],
      ["rear_bumper", "path", { d: "M44 400 L196 400 L176 440 Q120 452 64 440 Z" }],
      ["wheels", "rect", { x: 14, y: 82, width: 18, height: 44, rx: 5 }],
      ["wheels", "rect", { x: 208, y: 82, width: 18, height: 44, rx: 5 }],
      ["wheels", "rect", { x: 14, y: 330, width: 18, height: 44, rx: 5 }],
      ["wheels", "rect", { x: 208, y: 330, width: 18, height: 44, rx: 5 }],
    ],
  },
  property: {
    viewBox: "0 0 320 300",
    outline: "M30 120 L160 30 L290 120 L290 280 L30 280 Z",
    shapes: [
      ["roof", "path", { d: "M18 124 L160 24 L302 124 L280 124 L160 44 L40 124 Z" }],
      ["exterior_walls", "path", { d: "M40 128 L280 128 L280 276 L40 276 Z M48 136 L48 268 L272 268 L272 136 Z", "fill-rule": "evenodd" }],
      ["windows", "rect", { x: 62, y: 148, width: 56, height: 44, rx: 2 }],
      ["windows", "rect", { x: 202, y: 148, width: 56, height: 44, rx: 2 }],
      ["kitchen", "rect", { x: 62, y: 204, width: 80, height: 60, rx: 2 }],
      ["electrical", "rect", { x: 132, y: 148, width: 56, height: 44, rx: 2 }],
      ["interior_water", "rect", { x: 152, y: 204, width: 106, height: 60, rx: 2 }],
    ],
  },
};

const $ = (s, r = document) => r.querySelector(s);
const NS = "http://www.w3.org/2000/svg";
const fmtMoney = (n, sym = "$") => sym + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function init() {
  const stage = $("#dmgStage");
  if (!stage) return;
  const model = $("#dmgModel");
  const state = {
    lob: "auto",
    jur: "US",
    sev: {},
    rotY: -24,
    rotX: 58,
    autoOrbit: true,
    hovering: false,
    schedule: null,
    schedules: null,
    jurisdictions: null,
    claims: [],
    lastRes: null,
    timer: null,
  };

  const PRESETS = {
    front_collision: { lob: "auto", rotX: 54, rotY: -18, sev: { front_bumper: "severe", hood: "moderate", windshield: "minor" } },
    side_swipe: { lob: "auto", rotX: 60, rotY: -62, sev: { left_doors: "severe", rear_quarter: "moderate", wheels: "moderate" } },
    rear_end: { lob: "auto", rotX: 56, rotY: 158, sev: { rear_bumper: "severe", trunk: "moderate", rear_quarter: "minor" } },
    storm_water: { lob: "property", rotX: 55, rotY: -26, sev: { roof: "severe", interior_water: "moderate", windows: "minor" } },
    clear: { sev: {} },
  };

  const CAMERAS = {
    iso: { rotX: 58, rotY: -24 },
    top: { rotX: 18, rotY: 0 },
    side: { rotX: 68, rotY: -82 },
  };

  const ZONE_ANGLES = {
    front_bumper: { rotX: 54, rotY: -18 },
    hood: { rotX: 52, rotY: -12 },
    windshield: { rotX: 48, rotY: -8 },
    roof: { rotX: 34, rotY: -24 },
    left_doors: { rotX: 60, rotY: -72 },
    right_doors: { rotX: 60, rotY: 72 },
    rear_quarter: { rotX: 58, rotY: -125 },
    rear_bumper: { rotX: 56, rotY: 162 },
    trunk: { rotX: 52, rotY: 152 },
    wheels: { rotX: 62, rotY: -64 },
    interior_water: { rotX: 54, rotY: -24 },
    exterior_walls: { rotX: 58, rotY: -36 },
    windows: { rotX: 56, rotY: -18 },
    kitchen: { rotX: 52, rotY: 22 },
    electrical: { rotX: 50, rotY: -14 },
  };

  window.addEventListener("vortex:set-jur", (ev) => {
    const nextJur = String(ev.detail?.jur || "US").toUpperCase() === "UK" ? "UK" : "US";
    state.jur = nextJur;
    document.querySelectorAll(".dmg-jur").forEach((x) => {
      const on = x.dataset.jur === nextJur;
      x.classList.toggle("on", on);
      x.setAttribute("aria-pressed", on ? "true" : "false");
    });
    applyJurLabels();
    build();
    schedule();
  });

  window.addEventListener("vortex:focus-damage-zone", (ev) => {
    const d = ev.detail || {};
    const targetZone = d.zone || "front_bumper";
    const targetLob = d.lob || (["interior_water", "exterior_walls", "windows", "kitchen", "electrical"].includes(targetZone) ? "property" : "auto");
    const targetSev = d.severity || "severe";
    if (targetLob !== state.lob) {
      state.lob = targetLob;
      document.querySelectorAll(".dmg-lob").forEach((x) => {
        const on = x.dataset.lob === targetLob;
        x.classList.toggle("on", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    if (d.jur && (d.jur === "US" || d.jur === "UK") && d.jur !== state.jur) {
      state.jur = d.jur;
      document.querySelectorAll(".dmg-jur").forEach((x) => {
        const on = x.dataset.jur === d.jur;
        x.classList.toggle("on", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      applyJurLabels();
    }
    state.sev[targetZone] = targetSev;
    const cam = ZONE_ANGLES[targetZone] || { rotX: 54, rotY: -22 };
    state.rotX = cam.rotX;
    state.rotY = cam.rotY;
    state.autoOrbit = false;
    const orbitBtn = $("#dmgOrbitBtn");
    if (orbitBtn) {
      orbitBtn.classList.remove("on");
      orbitBtn.textContent = "360° Orbit: OFF";
    }
    build();
    schedule();
    model.querySelectorAll(`.dmg-zone[data-zone="${targetZone}"]`).forEach((el) => {
      el.classList.add("hot", "cite-pulse");
      setTimeout(() => el.classList.remove("cite-pulse"), 2200);
    });
  });

  window.addEventListener("vortex:load-claim-damage", (ev) => {
    const c = ev.detail;
    if (!c) return;
    const sel = $("#dmgClaimSelect");
    if (sel) {
      if (![...sel.options].some((o) => o.value === c.id)) {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = `${c.claim_number || c.id} · ${c.claimant || "Claimant"} (${c.jurisdiction || "US"} · ${c.line_of_business || "Auto"})`;
        sel.appendChild(opt);
      }
      sel.value = c.id;
      sel.dispatchEvent(new Event("change"));
    }
    if (!Object.keys(state.sev).length) {
      state.sev = state.lob === "property"
        ? { interior_water: "moderate", kitchen: "minor" }
        : { front_bumper: "moderate", hood: "minor" };
      paint();
      schedule();
    }
  });

  fetch("/api/adjudication/schedule")
    .then((r) => r.json())
    .then((j) => {
      state.schedule = j.schedule;
      state.schedules = j.schedules || { US: j.schedule };
      state.jurisdictions = j.jurisdictions || null;
      applyJurLabels();
      build();
      schedule();
    })
    .catch(() => {});

  fetch("/api/claims")
    .then((r) => r.json())
    .then((list) => {
      if (!Array.isArray(list)) return;
      state.claims = list;
      const sel = $("#dmgClaimSelect");
      if (!sel) return;
      sel.innerHTML =
        `<option value="">— Standalone calculator —</option>` +
        list
          .map(
            (c) =>
              `<option value="${esc(c.id)}">${esc(c.claim_number || c.id)} · ${esc(c.claimant || "Claimant")} (${esc(c.jurisdiction || "US")} · ${esc(c.line_of_business || "Auto")})</option>`,
          )
          .join("");
    })
    .catch(() => {});

  function activeSchedule() {
    return state.schedules?.[state.jur] || state.schedule;
  }

  function applyJurLabels() {
    const isUk = state.jur === "UK";
    const jurMeta = state.jurisdictions?.[state.jur];
    const badge = $("#dmgRegBadge");
    if (badge) {
      badge.textContent = jurMeta?.regulator || (isUk ? "FCA ICOBS 8 · Consumer Duty · Lloyd's v5.2" : "NAIC Model Act · ACORD 1/2/3");
    }
    const effLbl = $("#dmgEffLabel");
    if (effLbl) effLbl.textContent = isUk ? "Inception date" : "Effective date";
    const expLbl = $("#dmgExpLabel");
    if (expLbl) expLbl.textContent = isUk ? "Expiry date" : "Expiration date";
    const incLbl = $("#dmgIncLabel");
    if (incLbl) incLbl.textContent = isUk ? "Date of Loss" : "Incident date";
    const dedLbl = $("#dmgDedLabel");
    if (dedLbl) dedLbl.textContent = jurMeta?.deductible_label || (isUk ? "Policy Excess (£)" : "Deductible ($)");
    const limLbl = $("#dmgLimLabel");
    if (limLbl) limLbl.textContent = jurMeta?.limit_label || (isUk ? "Limit of Indemnity (£)" : "Coverage limit ($)");
  }

  function label(zone) {
    return activeSchedule()?.[state.lob]?.[zone]?.label || zone.replace(/_/g, " ");
  }

  function build() {
    const m = MODELS[state.lob];
    model.innerHTML = "";
    const [, , vw, vh] = m.viewBox.split(" ").map(Number);
    model.style.aspectRatio = `${vw} / ${vh}`;
    model.style.width = vw > vh ? "min(70%, 400px)" : "min(48%, 272px)";

    // 360° Optical Calibrated Turntable Compass Ring on Floor (Z = -10px)
    const compass = document.createElementNS(NS, "svg");
    compass.setAttribute("viewBox", "-220 -220 440 440");
    compass.setAttribute("class", "dmg-compass");
    compass.setAttribute("aria-hidden", "true");
    compass.style.transform = "translateZ(-10px)";
    compass.innerHTML = `
      <circle cx="0" cy="0" r="204" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>
      <circle cx="0" cy="0" r="186" fill="none" stroke="#E50914" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="16 8"/>
      <circle cx="0" cy="0" r="148" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1" stroke-dasharray="4 6"/>
      <line x1="-215" y1="0" x2="215" y2="0" stroke="rgba(229,9,20,0.42)" stroke-width="1"/>
      <line x1="0" y1="-215" x2="0" y2="215" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>
      <text x="0" y="-191" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono,monospace" font-size="10" letter-spacing="2">000° FWD</text>
      <text x="0" y="200" text-anchor="middle" fill="rgba(255,255,255,0.55)" font-family="JetBrains Mono,monospace" font-size="10" letter-spacing="2">180° AFT</text>
    `;
    model.appendChild(compass);

    const LAYERS = 16;
    for (let i = 0; i < LAYERS; i++) {
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", m.viewBox);
      svg.setAttribute("class", "dmg-layer" + (i === LAYERS - 1 ? " top" : ""));
      // Volumetric profile: cabin/roof layers (10..15) taper inward for true 3D vehicle silhouette
      const z = i * 4.2;
      const scaleXY = i > 10 ? (1 - (i - 10) * 0.025).toFixed(3) : "1";
      svg.style.transform = `translateZ(${z.toFixed(1)}px) scale(${scaleXY})`;
      svg.setAttribute("aria-hidden", i === LAYERS - 1 ? "false" : "true");
      const body = document.createElementNS(NS, "path");
      body.setAttribute("d", m.outline);
      body.setAttribute("class", "dmg-body");
      svg.appendChild(body);
      if (i === LAYERS - 1) {
        if (state.lob === "auto") {
          const accents = document.createElementNS(NS, "g");
          accents.setAttribute("pointer-events", "none");
          accents.innerHTML = `
            <path d="M62 24 Q120 12 178 24" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
            <path d="M58 436 Q120 446 182 436" fill="none" stroke="#E50914" stroke-width="3.5" stroke-linecap="round"/>
            <line x1="88" y1="54" x2="82" y2="122" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
            <line x1="152" y1="54" x2="158" y2="122" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
            <line x1="76" y1="168" x2="112" y2="138" stroke="rgba(255,255,255,0.28)" stroke-width="1.4"/>
          `;
          svg.appendChild(accents);
        }
        svg.setAttribute("role", "group");
        svg.setAttribute("aria-label", `${state.lob} damage zones`);
        for (const [zone, tag, attrs] of m.shapes) {
          const el = document.createElementNS(NS, tag);
          for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
          el.setAttribute("class", "dmg-zone");
          el.dataset.zone = zone;
          el.setAttribute("tabindex", "0");
          el.setAttribute("role", "button");
          const t = document.createElementNS(NS, "title");
          t.textContent = label(zone);
          el.appendChild(t);
          svg.appendChild(el);
        }
      }
      model.appendChild(svg);
    }

    // Elevated 3D Holographic Beacon Layer (Z = +88px) hovering above damaged zones
    const beaconLayer = document.createElementNS(NS, "svg");
    beaconLayer.setAttribute("viewBox", m.viewBox);
    beaconLayer.setAttribute("class", "dmg-layer dmg-beacon");
    beaconLayer.setAttribute("id", "dmgBeaconLayer");
    beaconLayer.style.transform = "translateZ(88px)";
    beaconLayer.setAttribute("aria-hidden", "true");
    model.appendChild(beaconLayer);

    applyRotation();
    paint();
  }

  function applyRotation() {
    model.style.transform = `rotateX(${state.rotX.toFixed(1)}deg) rotateZ(${state.rotY.toFixed(1)}deg)`;
    const yaw = ((Math.round(state.rotY) % 360) + 360) % 360;
    const pitch = Math.round(state.rotX);
    const readout = $("#dmgAngleReadout");
    if (readout) {
      readout.textContent = `PITCH ${pitch}° · YAW ${String(yaw).padStart(3, "0")}°`;
    }
    const hudAngles = $("#dmgHudAngles");
    if (hudAngles) {
      hudAngles.textContent = `YAW ${String(yaw).padStart(3, "0")}° · PITCH ${String(pitch).padStart(2, "0")}°`;
    }
  }

  function updateHudZone() {
    const hudZone = $("#dmgHudZone");
    if (!hudZone) return;
    const entries = Object.entries(state.sev);
    if (!entries.length) {
      hudZone.textContent = "ACTIVE ZONE: NONE";
      hudZone.dataset.alert = "false";
      return;
    }
    const [topZone, topSev] = entries[entries.length - 1];
    hudZone.textContent = `${label(topZone).toUpperCase()} · ${topSev.toUpperCase()}${entries.length > 1 ? ` (+${entries.length - 1})` : ""}`;
    hudZone.dataset.alert = topSev === "severe" ? "true" : "false";
  }

  function paint() {
    model.querySelectorAll(".dmg-zone").forEach((el) => {
      const s = state.sev[el.dataset.zone] || "none";
      el.dataset.sev = s;
      el.setAttribute("aria-label", `${label(el.dataset.zone)}: ${s}`);
      el.setAttribute("aria-pressed", s !== "none" ? "true" : "false");
    });
    updateHudZone();
    const beaconLayer = $("#dmgBeaconLayer");
    if (beaconLayer) {
      const activeZones = Object.entries(state.sev);
      beaconLayer.innerHTML = activeZones
        .map(([z, sev]) => {
          const zEl = model.querySelector(`.dmg-zone[data-zone="${z}"]`);
          if (!zEl || !zEl.getBBox) return "";
          const bb = zEl.getBBox();
          const cx = bb.x + bb.width / 2;
          const cy = bb.y + bb.height / 2;
          const col = sev === "severe" ? "#FF1A26" : "#FFFFFF";
          return `<g>
            <circle cx="${cx}" cy="${cy}" r="18" fill="rgba(0,0,0,0.65)" stroke="${col}" stroke-width="1.8" stroke-dasharray="6 4"/>
            <circle cx="${cx}" cy="${cy}" r="4.5" fill="#E50914"/>
            <text x="${cx}" y="${cy - 23}" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono,monospace" font-size="9.5" letter-spacing="1">${esc(sev.toUpperCase())}</text>
          </g>`;
        })
        .join("");
    }
  }

  function cycle(zone, clear) {
    const cur = state.sev[zone] || "none";
    const next = clear ? "none" : SEV[(SEV.indexOf(cur) + 1) % SEV.length];
    if (next === "none") delete state.sev[zone]; else state.sev[zone] = next;
    paint();
    schedule();
  }

  model.addEventListener("click", (e) => {
    const z = e.target.closest(".dmg-zone");
    if (z && !state.dragged) cycle(z.dataset.zone, e.shiftKey);
  });
  model.addEventListener("keydown", (e) => {
    const z = e.target.closest(".dmg-zone");
    if (z && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); cycle(z.dataset.zone, e.shiftKey); }
  });
  model.addEventListener("pointerover", (e) => {
    const z = e.target.closest(".dmg-zone");
    model.querySelectorAll(".dmg-zone.hot").forEach((n) => n.classList.remove("hot"));
    if (z) model.querySelectorAll(`.dmg-zone[data-zone="${z.dataset.zone}"]`).forEach((n) => n.classList.add("hot"));
  });
  model.addEventListener("pointerleave", () => model.querySelectorAll(".dmg-zone.hot").forEach((n) => n.classList.remove("hot")));

  // Drag to rotate
  let start = null;
  stage.addEventListener("pointerdown", (e) => { start = { x: e.clientX, y: e.clientY, ry: state.rotY, rx: state.rotX }; state.dragged = false; });
  window.addEventListener("pointermove", (e) => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) state.dragged = true;
    state.rotY = start.ry + dx * 0.4;
    state.rotX = Math.min(72, Math.max(20, start.rx - dy * 0.25));
    applyRotation();
  });
  window.addEventListener("pointerup", () => { start = null; setTimeout(() => (state.dragged = false), 0); });
  stage.addEventListener("keydown", (e) => {
    if (e.target !== stage) return;
    const step = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key];
    if (!step) return;
    e.preventDefault();
    state.rotY += step[0];
    state.rotX = Math.min(72, Math.max(20, state.rotX + step[1]));
    applyRotation();
  });

  document.querySelectorAll(".dmg-lob").forEach((b) => b.addEventListener("click", () => {
    state.lob = b.dataset.lob;
    state.sev = {};
    document.querySelectorAll(".dmg-lob").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
    build();
    schedule();
  }));
  document.querySelectorAll(".dmg-jur").forEach((b) => b.addEventListener("click", () => {
    state.jur = b.dataset.jur || "US";
    document.querySelectorAll(".dmg-jur").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
    applyJurLabels();
    build();
    schedule();
  }));
  document.querySelectorAll(".dmg-cam").forEach((b) => b.addEventListener("click", () => {
    const cam = CAMERAS[b.dataset.cam];
    if (!cam) return;
    state.rotX = cam.rotX;
    state.rotY = cam.rotY;
    document.querySelectorAll(".dmg-cam").forEach((x) => x.classList.toggle("on", x === b));
    applyRotation();
  }));
  document.querySelectorAll(".dmg-preset").forEach((b) => b.addEventListener("click", () => {
    const p = PRESETS[b.dataset.preset];
    if (!p) return;
    if (p.lob && p.lob !== state.lob) {
      state.lob = p.lob;
      document.querySelectorAll(".dmg-lob").forEach((x) => {
        const on = x.dataset.lob === p.lob;
        x.classList.toggle("on", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    if (typeof p.rotX === "number") state.rotX = p.rotX;
    if (typeof p.rotY === "number") state.rotY = p.rotY;
    state.sev = { ...(p.sev || {}) };
    document.querySelectorAll(".dmg-preset").forEach((x) => x.classList.toggle("on", x === b && b.dataset.preset !== "clear"));
    build();
    schedule();
  }));
  $("#dmgCopyBtn")?.addEventListener("click", async () => {
    const res = state.lastRes;
    if (!res) return;
    const sym = res.currency_symbol || (state.jur === "UK" ? "£" : "$");
    const items = (res.line_items || []).map((l) => `  - ${l.label} (${l.severity.toUpperCase()}): ${fmtMoney(l.amount, sym)}`).join("\n") || "  - None";
    const summary = [
      `VORTEX^ DETERMINISTIC RESERVE AUDIT (${res.jurisdiction || state.jur} · ${res.currency || "USD"})`,
      `Regime: ${res.regulator || ""}`,
      `Status: ${res.status}`,
      `Checkpoints: ${(res.checkpoints || []).map((c) => `${c.step} ${c.label}=${c.status}`).join(" | ")}`,
      `Damage Schedule:\n${items}`,
      res.status === "INDICATIVE_ESTIMATE"
        ? `Gross: ${fmtMoney(res.gross, sym)} | Deductible/Excess: ${fmtMoney(res.deductible, sym)} | Limit: ${fmtMoney(res.coverage_limit, sym)} | NET INDICATIVE EXPOSURE: ${fmtMoney(res.net, sym)}`
        : `Issues: ${(res.issues || []).map((i) => `${i.code}: ${i.message}`).join("; ")}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(summary);
      const btn = $("#dmgCopyBtn");
      if (btn) {
        const old = btn.textContent;
        btn.textContent = "Copied Audit ✓";
        setTimeout(() => (btn.textContent = old), 1800);
      }
    } catch {}
  });
  $("#dmgClaimSelect")?.addEventListener("change", (e) => {
    const cid = e.target.value;
    const c = state.claims.find((x) => x.id === cid);
    if (!c) {
      schedule();
      return;
    }
    const nextLob = String(c.line_of_business || "").toLowerCase() === "property" ? "property" : "auto";
    if (nextLob !== state.lob) {
      state.lob = nextLob;
      state.sev = {};
      document.querySelectorAll(".dmg-lob").forEach((x) => {
        const on = x.dataset.lob === nextLob;
        x.classList.toggle("on", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    const nextJur = String(c.jurisdiction || "US").toUpperCase() === "UK" ? "UK" : "US";
    if (nextJur !== state.jur) {
      state.jur = nextJur;
      document.querySelectorAll(".dmg-jur").forEach((x) => {
        const on = x.dataset.jur === nextJur;
        x.classList.toggle("on", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      applyJurLabels();
    }
    const incInput = $("#dmgPolicy input[name='incident_date']");
    if (incInput && c.incident_date && /^\d{4}-\d{2}-\d{2}$/.test(c.incident_date)) {
      incInput.value = c.incident_date;
    }
    build();
    schedule();
  });
  $("#dmgPolicy").addEventListener("input", schedule);

  function schedule() { clearTimeout(state.timer); state.timer = setTimeout(compute, 160); }

  async function compute() {
    const f = new FormData($("#dmgPolicy"));
    const val = (k) => { const v = String(f.get(k) ?? "").trim(); return v === "" ? null : v; };
    const body = {
      jurisdiction: state.jur,
      line_of_business: state.lob,
      claim_id: val("claim_id"),
      incident_date: val("incident_date"),
      policy: { effective_date: val("effective_date"), expiration_date: val("expiration_date"), deductible: val("deductible"), coverage_limit: val("coverage_limit") },
      damage_zones: Object.entries(state.sev).map(([zone, severity]) => ({ zone, severity })),
    };
    try {
      const r = await fetch("/api/adjudicate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      render(await r.json());
    } catch { render({ status: "MANUAL_REVIEW_REQUIRED", issues: [{ code: "OFFLINE", message: "Engine unreachable." }] }); }
  }

  function render(res) {
    if (!res) return;
    state.lastRes = res;
    const sym = res.currency_symbol || (state.jur === "UK" ? "£" : "$");
    const dedTerm = state.jur === "UK" ? "Excess" : "Deductible";
    const limTerm = state.jur === "UK" ? "Indemnity Limit" : "Limit";
    if (Array.isArray(res.checkpoints)) {
      res.checkpoints.forEach((cp) => {
        const node = document.querySelector(`#dmgCheckpoints [data-cp="${cp.id}"]`);
        if (node) {
          node.dataset.state = cp.status;
          node.setAttribute("title", `${cp.label}: ${cp.status}`);
        }
      });
    }
    const payoutNode = document.querySelector(`#dmgCheckpoints [data-cp="payout"]`);
    if (payoutNode) {
      payoutNode.dataset.silenceLock = res.net == null ? "true" : "false";
    }
    const lines = $("#dmgLines");
    lines.innerHTML = res.line_items?.length
      ? `<table><tbody>${res.line_items.map((l) => `<tr><td>${esc(l.label)}</td><td class="sev sev-${esc(l.severity)}">${esc(l.severity)}</td><td class="amt">${fmtMoney(l.amount, sym)}</td></tr>`).join("")}</tbody></table>`
      : `<p class="dmg-empty">No zones selected.</p>`;
    const st = $("#dmgStatus"), net = $("#dmgNet"), box = $("#dmgResult");
    box.dataset.status = res.status;
    st.textContent = (res.status || "").replace(/_/g, " ");
    if (res.status === "INDICATIVE_ESTIMATE" && res.net != null) {
      net.innerHTML = `${fmtMoney(res.net, sym)}<small>net indicative exposure (${esc(res.currency || state.jur)})${res.capped ? ` · capped at ${limTerm.toLowerCase()}` : ""}${res.below_deductible ? ` · below ${dedTerm.toLowerCase()}` : ""}</small><span class="dmg-calc">Gross ${fmtMoney(res.gross, sym)} − ${dedTerm} ${fmtMoney(res.deductible, sym)}${res.capped ? ` → ${limTerm} ${fmtMoney(res.coverage_limit, sym)}` : ""}</span>`;
    } else {
      const firstMissing = (res.issues || [])[0];
      const fieldMap = {
        MISSING_DEDUCTIBLE: "deductible",
        MISSING_COVERAGE_LIMIT: "coverage_limit",
        MISSING_EFFECTIVE_DATE: "effective_date",
        MISSING_EXPIRATION_DATE: "expiration_date",
        MISSING_INCIDENT_DATE: "incident_date",
      };
      const targetField = fieldMap[firstMissing?.code] || "incident_date";
      net.innerHTML = `<span class="silence-lock-badge">[04 PAYOUT · SILENCE RULE HARD-LOCK]</span>—<small>${res.status === "BLOCKED" ? "rule failure · no reserve produced" : "missing boundary term · net = null"}</small><button type="button" class="silence-unlock-btn" id="silenceUnlockBtn" data-missing-code="${esc(firstMissing?.code || "MISSING_DEDUCTIBLE")}" data-missing-field="${esc(targetField)}">Verify Missing Field in Console →</button>`;
      $("#silenceUnlockBtn")?.addEventListener("click", (e) => {
        const code = e.currentTarget.dataset.missingCode;
        const fld = e.currentTarget.dataset.missingField;
        const policyInput = $(`#dmgPolicy input[name="${fld}"]`);
        const pickedClaimId = $("#dmgClaimSelect")?.value || "";
        window.dispatchEvent(
          new CustomEvent("vortex:silence-unlock", {
            detail: { code, field: fld, claimId: pickedClaimId, hasPolicyInput: Boolean(policyInput) },
          }),
        );
      });
    }
    $("#dmgIssues").innerHTML = (res.issues || []).map((i) => `<li class="${i.kind === "blocking" ? "blk" : ""}"><code>${esc(i.code)}</code>${esc(i.message)}</li>`).join("");
  }

  build();
  schedule();

  // Continuous 60fps 3D Auto-Orbit + Scroll-Linked Yaw Acceleration + Isolate Damaged Layers
  $("#dmgOrbitBtn")?.addEventListener("click", (e) => {
    state.autoOrbit = !state.autoOrbit;
    e.currentTarget.classList.toggle("on", state.autoOrbit);
    e.currentTarget.textContent = `360° Orbit: ${state.autoOrbit ? "ON" : "OFF"}`;
  });
  $("#dmgIsolateBtn")?.addEventListener("click", (e) => {
    state.isolateLayers = !state.isolateLayers;
    e.currentTarget.classList.toggle("on", state.isolateLayers);
    e.currentTarget.setAttribute("aria-pressed", state.isolateLayers ? "true" : "false");
    model.classList.toggle("isolate-damaged", state.isolateLayers);
  });
  window.addEventListener("vortex:motion-toggle", (ev) => {
    const paused = Boolean(ev.detail?.paused);
    state.autoOrbit = !paused;
    const btn = $("#dmgOrbitBtn");
    if (btn) {
      btn.classList.toggle("on", state.autoOrbit);
      btn.textContent = `360° Orbit: ${state.autoOrbit ? "ON" : "OFF"}`;
    }
  });
  window.addEventListener(
    "scroll",
    () => {
      if (!start && state.autoOrbit) {
        state.rotY += 0.35;
        applyRotation();
      }
    },
    { passive: true },
  );
  function orbitTick() {
    if (state.autoOrbit && !start) {
      state.rotY = (state.rotY + 0.25) % 360;
      applyRotation();
    }
    requestAnimationFrame(orbitTick);
  }
  requestAnimationFrame(orbitTick);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
