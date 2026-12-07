import { initCorridorCanvas, initCursorGlow } from "./corridor-bg.js?v=6";
import { initEyeScrollFlow } from "./eye-flow.js?v=22";

const FIELD_LABEL = {
  claimant: "Claimant",
  policy_number: "Policy number",
  claim_number: "Claim number",
  incident_date: "Incident date",
  amount: "Amount",
  provider: "Provider",
  doc_type: "Type",
};

const TYPE_LABEL = {
  claim_form: "Claim form",
  repair_estimate: "Repair estimate",
  medical_bill: "Medical bill",
  police_report: "Police report",
  policy_dec: "Policy declarations",
  other: "Other",
};

const STATUS_CLASS = {
  "Needs review": "p-review",
  Incomplete: "p-incomplete",
  "Ready to approve": "p-ready",
};

const DECISION_META = {
  approved: ["Approved", "p-approved"],
  escalated: ["Escalated to adjuster", "p-escalated"],
  docs: ["Documents requested", "p-docs"],
};

const SCENE_TINTS = {
  hero: "#E50914",
  ocr: "#E50914",
  crosscheck: "#FF1A26",
  sqlite: "#C40812",
  workspace: "#E50914",
};

let claims = [];
let profiles = [];
let sysStatus = null;
let filter = "all";
let sortBy = "risk";
let query = "";
let current = null;
let currentView = "queue";
let activeDoc = 0;
let editingDocFields = false;
let uploadProfileId = "standard-tpa";
let picked = [];
let motionPaused = false;
let corridorApi = null;

// Hero live self-playing drawer state
let heroAuto = true;
let heroIdx = 0;
let heroTimer = null;

// Assistant state
let chatOpen = false;
let chatMessages = [
  {
    role: "ai",
    text: "Local Vortex Triage Assistant ready. Ask about highest-risk claims, unsupported exposure, missing documents, or the claim you are inspecting.",
  },
];

// Simulator state
let simChecks = {
  policy: true,
  claimant: false,
  date: false,
  amount: true,
  noForm: false,
  noBill: false,
  missingField: true,
};

// Command search modal state
let cmdOpen = false;
let cmdQuery = "";
let cmdStatus = "all";
let cmdMinRisk = 0;

// Document Lightbox modal state
let lightboxOpen = false;
let lightboxZoomIdx = 1;
const LIGHTBOX_SIZES = [11.5, 13.5, 16, 19];

const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const symFor = (ctx) => {
  if (!ctx) return current?.currency === "GBP" || current?.jurisdiction === "UK" ? "£" : "$";
  if (typeof ctx === "string") return ctx === "GBP" || ctx === "UK" || ctx === "£" ? "£" : "$";
  const tag = `${ctx.id || ""} ${ctx.name || ""} ${ctx.profile_id || ""} ${ctx.jurisdiction || ""} ${ctx.currency || ""}`.toLowerCase();
  return tag.includes("uk") || tag.includes("gbp") || tag.includes("£") || tag.includes("lloyd") || tag.includes("albion") ? "£" : "$";
};

const money = (v, ctx) =>
  v == null
    ? "—"
    : symFor(ctx) + Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const moneyWhole = (v, ctx) => (v == null ? "—" : symFor(ctx) + Math.round(Number(v)).toLocaleString());

const fmtTime = (t) => {
  if (!t) return "";
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? t : d.toLocaleString();
};

const riskColor = (r) => (r >= 60 ? "var(--risk-high)" : r >= 25 ? "var(--risk-mid)" : "var(--risk-low)");

function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), 2300);
}

function statusPill(c) {
  const d = c.decision;
  if (d && DECISION_META[d.type]) {
    const [label, cls] = DECISION_META[d.type];
    return `<span class="pill ${cls}">${label}</span>`;
  }
  return `<span class="pill ${STATUS_CLASS[c.status] || "p-incomplete"}">${esc(c.status)}</span>`;
}

function upsertClaim(updated) {
  const idx = claims.findIndex((x) => x.id === updated.id);
  if (idx >= 0) claims[idx] = updated;
  else claims.unshift(updated);
  updateCountsAndStory();
  return updated;
}

function scrollToWorkspace() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("workspace")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

/* ---------- Scroll-Driven Chapter Engine (CartBoost / WholesaleFlow style) ---------- */
function initScrollEngine() {
  const page = document.documentElement;
  const readBar = document.getElementById("readBar");
  const rail = document.getElementById("chapterRail");
  const chapters = Array.from(document.querySelectorAll("[data-scene]"));
  const pins = new Map();
  chapters.forEach((ch) => {
    const pin = ch.querySelector(".pin");
    if (pin) pins.set(ch.dataset.scene, pin);
  });

  // Trigger hero lines immediately on load
  const heroPin = pins.get("hero");
  if (heroPin) requestAnimationFrame(() => heroPin.classList.add("in-view"));

  const setActiveScene = (sceneId) => {
    const tint = SCENE_TINTS[sceneId] || "#E50914";
    corridorApi?.setTint(tint);

    if (rail) {
      rail.classList.toggle("hide", sceneId === "hero" || sceneId === "workspace");
      rail.querySelectorAll("a").forEach((a) => {
        const on = a.dataset.rail === sceneId;
        a.classList.toggle("on", on);
        if (on) a.setAttribute("aria-current", "step");
        else a.removeAttribute("aria-current");
      });
    }

    pins.forEach((pin, id) => {
      if (id === sceneId) pin.classList.add("in-view");
    });
  };

  // IntersectionObserver switches chapter accent + rising masked headlines
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          setActiveScene(e.target.getAttribute("data-scene"));
        }
      }
    },
    { rootMargin: "-42% 0px -42% 0px" },
  );
  chapters.forEach((ch) => io.observe(ch));

  // Scroll progress drives: top reading bar, 3D corridor depth, OCR scan beam & parallax cards
  let raf = 0;
  const updateScroll = () => {
    raf = 0;
    const vh = window.innerHeight;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    const globalP = Math.max(0, Math.min(1, window.scrollY / maxScroll));

    if (readBar) readBar.style.transform = `scaleX(${globalP.toFixed(4)})`;
    corridorApi?.setProgress(globalP);

    chapters.forEach((ch) => {
      const r = ch.getBoundingClientRect();
      const span = Math.max(1, r.height - vh * 0.4);
      const p = Math.max(0, Math.min(1, (vh * 0.45 - r.top) / span));
      ch.style.setProperty("--p", p.toFixed(4));

      // Light up OCR scan lines + live percentage readout as the laser beam crosses them
      if (ch.dataset.scene === "ocr") {
        const pctEl = document.getElementById("ocrPctLabel");
        if (pctEl) pctEl.textContent = `${Math.round(p * 100)}%`;
        const lines = ch.querySelectorAll(".scan-line");
        lines.forEach((ln, idx) => {
          const threshold = (idx + 0.45) / lines.length;
          ln.classList.toggle("lit", p >= threshold - 0.08);
        });
      }

      // Snap cross-check conflict rows red + step risk badge 0 -> 30 -> 60 -> 90 as you scroll
      if (ch.dataset.scene === "crosscheck") {
        const rows = ch.querySelectorAll("[data-diff-step]");
        let risk = 0;
        rows.forEach((row) => {
          const step = Number(row.dataset.diffStep || 1);
          const lit = p >= step * 0.22;
          row.classList.toggle("bad", lit);
          if (lit) risk += 30;
        });
        const badge = document.getElementById("diffRiskBadge");
        if (badge) badge.textContent = `Risk ${risk}`;
      }
    });
  };

  const onScroll = () => {
    if (!raf) raf = requestAnimationFrame(updateScroll);
  };
  updateScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  initEyePupilTracker();
  initVanaExperience();
}

/* ---------- VANA Scroll Section Indicator & Stacked Kinetic Words ---------- */
let eyeFlowApi = null;
function initVanaExperience() {
  eyeFlowApi = initEyeScrollFlow();
  const KINETIC_COPY = {
    intake: [
      "OPTICAL PACKET INTAKE",
      "Reads ACORD 1/2/3, UK Policy Schedules, scanned PDFs & .EML.",
      "PER-FIELD CONFIDENCE",
      "Every extracted value is scored and linked to its source span.",
    ],
    coverage: [
      "CATCH EVERY GAP",
      "Optical ACORD & UK Policy Schedule reconciliation.",
      "ZERO GUESSWORK",
      "Deterministic US ($ USD) & UK (£ GBP) Silence Rule.",
    ],
    damage: [
      "3D DAMAGE MAPPING",
      "Interactive vehicle & property zones with live severity tiers.",
      "4-STAGE CHECKPOINTS",
      "01 Intake → 02 Coverage → 03 Damage Audit → 04 Payout.",
    ],
    reserve: [
      "DELEGATED AUTHORITY",
      "US MGA & UK Lloyd's Coverholder authority caps & SLAs.",
      "BORDEREAUX & CMS",
      "18-column US CMS & UK Lloyd's v5.2 CSV export.",
    ],
  };

  const keys = ["intake", "coverage", "damage", "reserve"];
  const kwords = Array.from(document.querySelectorAll(".vana-kword"));
  const holoPanes = Array.from(document.querySelectorAll("[data-holo-pane]"));
  const drumStepEl = document.getElementById("vanaDrumStep");
  const holoCard = document.getElementById("vanaHoloCard");

  const setKWord = (key) => {
    const copy = KINETIC_COPY[key];
    if (!copy) return;
    const activeIdx = Math.max(0, keys.indexOf(key));
    if (drumStepEl) drumStepEl.textContent = `0${activeIdx + 1} / 04`;
    kwords.forEach((btn, idx) => {
      const on = btn.dataset.kword === key;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
      const delta = idx - activeIdx;
      btn.style.transform = on
        ? "perspective(900px) translate3d(14px, 0, 28px) rotateX(0deg)"
        : `perspective(900px) translate3d(0, 0, ${-Math.abs(delta) * 26}px) rotateX(${delta * -14}deg)`;
    });
    holoPanes.forEach((p) => p.classList.toggle("on", p.dataset.holoPane === key));
    const tl = document.getElementById("vanaKTitleLeft");
    const sl = document.getElementById("vanaKSubLeft");
    const tr = document.getElementById("vanaKTitleRight");
    const sr = document.getElementById("vanaKSubRight");
    if (tl) tl.textContent = copy[0];
    if (sl) sl.textContent = copy[1];
    if (tr) tr.textContent = copy[2];
    if (sr) sr.textContent = copy[3];
  };

  kwords.forEach((btn) => {
    btn.addEventListener("pointerenter", () => setKWord(btn.dataset.kword));
    btn.addEventListener("focus", () => setKWord(btn.dataset.kword));
    btn.addEventListener("click", () => {
      setKWord(btn.dataset.kword);
      if (btn.dataset.scrollTarget) {
        document.querySelector(btn.dataset.scrollTarget)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });

  document.querySelectorAll("[data-scroll-target]").forEach((el) => {
    if (el.classList.contains("vana-kword")) return;
    el.addEventListener("click", () => {
      document.querySelector(el.dataset.scrollTarget)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  const railTag = document.getElementById("vanaRailTag");
  const scrollPctEl = document.getElementById("vanaScrollPct");
  const railLinks = Array.from(document.querySelectorAll("[data-vana-nav]"));
  const sections = Array.from(document.querySelectorAll("[data-vana-section]"));
  const eyeTrack = document.getElementById("eyeCinemaTrack");
  const bentoCards = Array.from(document.querySelectorAll("[data-bento-reveal]"));

  const onVanaScroll = () => {
    const vh = window.innerHeight || 1;
    const maxDocScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    const totalPct = Math.round((window.scrollY / maxDocScroll) * 100);
    if (scrollPctEl) scrollPctEl.textContent = `${String(Math.min(100, Math.max(0, totalPct))).padStart(2, "0")}%`;

    let activeSec = "VISION";
    if (eyeTrack) {
      const er = eyeTrack.getBoundingClientRect();
      const ep = Math.max(0, Math.min(1, -er.top / Math.max(1, er.height - vh)));
      if (ep >= 0.34 && er.bottom > vh * 0.3) {
        activeSec = "CAPABILITIES";
        const stageProgress = Math.max(0, Math.min(0.999, (ep - 0.34) / 0.62));
        const idx = Math.floor(stageProgress * keys.length);
        setKWord(keys[idx]);
        if (holoCard && !motionPaused) {
          const rx = ((stageProgress - 0.5) * -14).toFixed(2);
          const ry = (Math.sin(stageProgress * Math.PI * 2) * 10).toFixed(2);
          holoCard.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
        }
      }
    }

    sections.forEach((sec) => {
      if (sec.id === "eyeCinemaTrack" || sec.id === "capabilities") return;
      const r = sec.getBoundingClientRect();
      if (r.top <= vh * 0.52 && r.bottom >= vh * 0.25) {
        activeSec = sec.dataset.vanaSection;
      }
    });
    if (railTag) railTag.textContent = `[${activeSec === "CAPABILITIES" ? "IRIS" : activeSec}]`;
    railLinks.forEach((a) => a.classList.toggle("on", a.dataset.vanaNav === activeSec));

    // Scroll-driven 3D unfolding on the 5 Bento cards
    if (!motionPaused) {
      bentoCards.forEach((card, i) => {
        const cr = card.getBoundingClientRect();
        const enter = Math.max(0, Math.min(1, (vh * 0.96 - cr.top) / (vh * 0.52)));
        if (enter < 1) {
          const rx = ((1 - enter) * 24).toFixed(2);
          const tz = ((1 - enter) * -110).toFixed(1);
          const ty = ((1 - enter) * (36 + i * 10)).toFixed(1);
          card.style.transform = `perspective(1200px) translate3d(0, ${ty}px, ${tz}px) rotateX(${rx}deg)`;
          card.style.opacity = (0.25 + enter * 0.75).toFixed(2);
        } else if (!card.matches(":hover")) {
          card.style.transform = "";
          card.style.opacity = "1";
        }
      });
    }
  };
  window.addEventListener("scroll", onVanaScroll, { passive: true });
  setKWord("intake");
  onVanaScroll();
}

/* ---------- Real-Time Cursor-Tracking Optical Eye Pupils & Reticles ---------- */
function initEyePupilTracker() {
  const pupils = Array.from(document.querySelectorAll("[data-pupil-track]"));
  if (!pupils.length) return;
  const onMove = (e) => {
    if (motionPaused) return;
    const cx = e.clientX;
    const cy = e.clientY;
    pupils.forEach((el) => {
      const svg = el.ownerSVGElement || el.closest("svg") || el.parentElement;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const ox = rect.left + rect.width / 2;
      const oy = rect.top + rect.height / 2;
      const dx = Math.max(-1, Math.min(1, (cx - ox) / 280));
      const dy = Math.max(-1, Math.min(1, (cy - oy) / 220));
      const maxShift = svg.classList.contains("brand-eye") ? 3.5 : svg.classList.contains("hero-eye-reticle") ? 6.5 : 10;
      el.style.transform = `translate(${(dx * maxShift).toFixed(2)}px, ${(dy * maxShift * 0.7).toFixed(2)}px)`;
    });
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("mousemove", onMove, { passive: true });
}

/* ---------- Self-Playing Hero Live Triage Drawer ---------- */
function renderHeroDrawer() {
  const host = document.getElementById("heroDrawer");
  if (!host || !claims.length) return;
  const ordered = [...claims].sort((a, b) => b.risk - a.risk);
  const c = ordered[heroIdx % ordered.length];
  const gap = Math.max(0, (c.claimed || 0) - (c.supported || 0));

  host.innerHTML = `
    <span class="hud-corner tl" aria-hidden="true"></span>
    <span class="hud-corner tr" aria-hidden="true"></span>
    <span class="hud-corner bl" aria-hidden="true"></span>
    <span class="hud-corner br" aria-hidden="true"></span>
    <div class="drawer-head">
      <strong><span class="hud-dot"></span>OPTICAL LOCK // ${esc(c.claim_number || c.id)}</strong>
      <span>${c.documents.length} DOCS · ${esc(c.jurisdiction || "US")}</span>
    </div>
    <div class="drawer-switcher" role="tablist" aria-label="Sample claims">
      ${ordered
        .slice(0, 4)
        .map(
          (item, i) => {
            const selected = i === heroIdx % ordered.length;
            return `<button type="button" class="sw-btn ${selected ? "on" : ""}" role="tab" aria-selected="${selected}" data-hero-idx="${i}">${esc(item.claim_number || item.id)}</button>`;
          },
        )
        .join("")}
    </div>
    <div class="drawer-meter">
      <div class="drawer-meter-top">
        <span><b>${esc(c.claimant || "Unknown")}</b> <span class="muted mono">${esc(c.policy_number || "")}</span></span>
        <span class="mono hud-risk-tag" style="color:${riskColor(c.risk)}">RISK ${c.risk}/100</span>
      </div>
      <div class="drawer-track">
        <div class="drawer-fill" style="width:${Math.max(4, c.risk)}%;background:${riskColor(c.risk)}"></div>
      </div>
    </div>
    <ul class="drawer-checks">
      ${
        c.flags.length
          ? c.flags
              .slice(0, 3)
              .map(
                (f, idx) =>
                  `<li class="hud-flag-row" style="animation-delay:${idx * 70}ms">
                    <span><b>${esc(f.check)}</b><br><span class="muted" style="font-size:12px">${esc(f.detail)}</span></span>
                    <span class="pill ${f.severity === "high" ? "p-review" : f.severity === "medium" ? "p-incomplete" : "p-approved"}">${f.severity}</span>
                  </li>`,
              )
              .join("")
          : `<li class="hud-flag-row ok">
              <span><b style="color:var(--risk-low)">Zero discrepancies detected</b><br><span class="muted" style="font-size:12px">Policy, claimant, date, and amount verified across all documents.</span></span>
              <span class="pill p-ready">Ready</span>
            </li>`
      }
    </ul>
    <div class="drawer-foot">
      <div class="drawer-totals">
        <span class="muted">Claimed <b>${money(c.claimed, c)}</b> · Supported <b>${money(c.supported, c)}</b></span>
        <b class="mono hud-gap-pill ${gap > 0 ? "bad" : "ok"}">${gap > 0 ? `GAP +${moneyWhole(gap, c)}` : "VERIFIED 0 GAP"}</b>
      </div>
      <button type="button" class="drawer-action" id="heroInspectBtn">Inspect ${esc(c.claim_number || c.id)} in console →</button>
      <div class="drawer-hint">${heroAuto ? "OPTICAL SCANNER CYCLING LIVE · CLICK ANY CLAIM ID TO LOCK" : "MANUAL TARGET LOCK · PICK ANY CLAIM OR OPEN CONSOLE"}</div>
    </div>`;

  host.querySelectorAll("[data-hero-idx]").forEach((btn) =>
    btn.addEventListener("click", () => {
      heroAuto = false;
      clearInterval(heroTimer);
      heroIdx = Number(btn.dataset.heroIdx);
      renderHeroDrawer();
    }),
  );

  host.querySelector("#heroInspectBtn")?.addEventListener("click", () => {
    heroAuto = false;
    clearInterval(heroTimer);
    go("claim", c.id, true);
  });
}

function startHeroAutoCycle() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    heroAuto = false;
    return;
  }
  clearInterval(heroTimer);
  heroTimer = setInterval(() => {
    if (!heroAuto || motionPaused || !claims.length) return;
    heroIdx = (heroIdx + 1) % Math.min(4, claims.length);
    renderHeroDrawer();
  }, 4200);
}

/* ---------- Rolling Count-Up on Scroll Reveal ---------- */
function animateRollingCounters(root) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.querySelectorAll("[data-roll]").forEach((el) => {
    const target = Number(el.dataset.roll || 0);
    const fmt = el.dataset.rollFmt || "int";
    const format = (v) => (fmt === "usd" ? moneyWhole(v) : String(Math.round(v)));
    if (reduced) {
      el.textContent = format(target);
      return;
    }
    const start = performance.now();
    const duration = 620;
    const step = (now) => {
      const k = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = format(target * eased);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

function updateCountsAndStory() {
  const navCount = document.getElementById("navCount");
  if (navCount) navCount.textContent = claims.length;
  const tabCount = document.getElementById("tabCount");
  if (tabCount) tabCount.textContent = claims.length;

  // Keep Chapter 03 SQLite ledger synced with real SQLite rows
  const ledger = document.getElementById("sqliteLedger");
  if (ledger) {
    ledger.innerHTML = claims
      .slice(0, 4)
      .map(
        (c) =>
          `<div class="sql-row">
            <span><b>${esc(c.claim_number || c.id)}</b> · ${esc(c.claimant || "Unknown")}</span>
            <span style="color:${c.decision ? "var(--risk-low)" : "var(--accent-bright)"}">${c.decision ? DECISION_META[c.decision.type][0] : c.status}</span>
          </div>`,
      )
      .join("");
  }
  renderHeroDrawer();
}

/* ---------- Workspace Navigation ---------- */
function go(v, id, shouldScroll = false) {
  currentView = v;
  document.querySelectorAll("[data-view]").forEach((btn) => {
    const active = btn.dataset.view === v || (v === "claim" && btn.dataset.view === "queue");
    btn.classList.toggle("on", active);
    if (btn.getAttribute("role") === "tab") btn.setAttribute("aria-selected", String(active));
  });
  if (v === "queue") renderQueue();
  else if (v === "upload") renderUpload();
  else if (v === "rules") renderRules();
  else if (v === "roi") renderRoiView();
  else if (v === "claim") renderClaim(id);

  if (shouldScroll) scrollToWorkspace();
}

/* ---------- Queue View ---------- */
function getFilteredClaims() {
  return claims
    .filter((c) => {
      const st = c.decision ? "decided" : c.status;
      if (filter === "review" && st !== "Needs review") return false;
      if (filter === "incomplete" && st !== "Incomplete") return false;
      if (filter === "ready" && st !== "Ready to approve") return false;
      if (filter === "decided" && st !== "decided") return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return [c.id, c.claimant, c.policy_number, c.claim_number, c.incident_date]
        .join(" ")
        .toLowerCase()
        .includes(q);
    })
    .sort((a, b) => {
      if (sortBy === "claimed") return (b.claimed || 0) - (a.claimed || 0);
      if (sortBy === "date") return String(b.incident_date || "").localeCompare(String(a.incident_date || ""));
      return b.risk - a.risk;
    });
}

function renderQueue() {
  const open = claims.filter((c) => !c.decision);
  const review = open.filter((c) => c.status === "Needs review").length;
  const incomplete = open.filter((c) => c.status === "Incomplete").length;
  const ready = open.filter((c) => c.status === "Ready to approve").length;
  const decidedCount = claims.length - open.length;
  const claimed = claims.reduce((s, c) => s + (c.claimed || 0), 0);
  const unsupported = claims.reduce((s, c) => s + Math.max(0, (c.claimed || 0) - (c.supported || 0)), 0);
  const list = getFilteredClaims();

  const maxClaimVal = Math.max(1, ...claims.map((c) => Math.max(c.claimed || 0, c.supported || 0)));
  const topExposure = [...claims].sort((a, b) => (b.claimed || 0) - (a.claimed || 0)).slice(0, 5);

  const chip = (k, label, count) =>
    `<button type="button" class="chip ${filter === k ? "on" : ""}" data-filter="${k}">${label} (${count})</button>`;

  const view = document.getElementById("view");
  view.innerHTML = `
    <div class="k5">
      <div class="kpi">
        <div class="label">Open claims</div>
        <div class="val" data-roll="${open.length}">${open.length}</div>
        <div class="hint">${claims.length} total in active book</div>
      </div>
      <div class="kpi">
        <div class="label">Needs review</div>
        <div class="val" style="color:var(--risk-high)" data-roll="${review}">${review}</div>
        <div class="hint">High-severity mismatches</div>
      </div>
      <div class="kpi">
        <div class="label">Ready to approve</div>
        <div class="val" style="color:var(--risk-low)" data-roll="${ready}">${ready}</div>
        <div class="hint">All automated checks passed</div>
      </div>
      <div class="kpi">
        <div class="label">Total claimed</div>
        <div class="val" data-roll="${claimed}" data-roll-fmt="usd">${moneyWhole(claimed)}</div>
        <div class="hint">Across active queue</div>
      </div>
      <div class="kpi">
        <div class="label">Unsupported exposure</div>
        <div class="val" style="color:${unsupported > 0 ? "var(--risk-high)" : "var(--risk-low)"}" data-roll="${unsupported}" data-roll-fmt="usd">${moneyWhole(unsupported)}</div>
        <div class="hint">Claimed beyond bills &amp; estimates</div>
      </div>
    </div>

    <div class="chart-grid">
      <div class="card pad">
        <div class="chart-head">
          <h3>Claimed vs. Supported Exposure</h3>
          <div class="mono" style="font-size:11px;color:var(--faint)">
            <span style="color:var(--accent-bright)">■ Claimed</span> &nbsp; <span style="color:var(--ink)">■ Supported</span>
          </div>
        </div>
        <div class="exp-rows">
          ${topExposure
            .map((c) => {
              const cw = Math.max(2, ((c.claimed || 0) / maxClaimVal) * 100);
              const sw = Math.max(0, ((c.supported || 0) / maxClaimVal) * 100);
              const gap = Math.max(0, (c.claimed || 0) - (c.supported || 0));
              return `<div class="exp-row" data-claim-id="${esc(c.id)}" tabindex="0" role="button">
                <div class="exp-top">
                  <span><b class="mono">${esc(c.claim_number || c.id)}</b> · ${esc(c.claimant || "Unknown")}</span>
                  <span class="mono">${money(c.claimed)} ${gap > 0 ? `<span style="color:var(--accent-bright)">(+${moneyWhole(gap)} gap)</span>` : `<span style="color:var(--ink)">✓ backed</span>`}</span>
                </div>
                <div class="exp-bars">
                  <div class="exp-track"><div class="exp-fill" style="width:${cw}%;background:var(--accent)"></div></div>
                  <div class="exp-track"><div class="exp-fill" style="width:${sw}%;background:var(--ink)"></div></div>
                </div>
              </div>`;
            })
            .join("")}
        </div>
      </div>

      <div class="card pad">
        <div class="chart-head">
          <h3>Queue Health Distribution</h3>
          <span class="tag">${claims.length} Files</span>
        </div>
        <div class="breakdown-list">
          ${renderBreakdownBar("Needs review", review, claims.length, "var(--risk-high)")}
          ${renderBreakdownBar("Incomplete", incomplete, claims.length, "var(--risk-mid)")}
          ${renderBreakdownBar("Ready to approve", ready, claims.length, "var(--risk-low)")}
          ${renderBreakdownBar("Decided", decidedCount, claims.length, "var(--neutral-mid)")}
        </div>
        <div class="note" style="margin-top:16px">Triage aid only — flags discrepancies for human adjusters and never auto-approves or denies.</div>
      </div>
    </div>

    <div class="card" style="margin-top:18px">
      <div class="toolbar">
        <div class="chips">
          ${chip("all", "All", claims.length)}
          ${chip("review", "Needs review", review)}
          ${chip("incomplete", "Incomplete", incomplete)}
          ${chip("ready", "Ready", ready)}
          ${chip("decided", "Decided", decidedCount)}
        </div>
        <div class="toolbar-right">
          ${!claims.some((x) => x.id === "uk-motor-claim") ? `<button type="button" class="btn sm" id="loadUkClaimBtn" title="Seed fictional UK London Market claim (£ GBP)">+ Load UK Claim (£)</button>` : ""}
          <button type="button" class="btn sm" id="bordereauxPreflightBtn" title="Run US ACORD & UK Lloyd's Bordereaux v5.2 Pre-Flight Gate">Bordereaux v5.2 Pre-Flight</button>
          <a class="btn sm" href="/api/claims/export.csv" download="vortex-claims-export.csv" style="text-decoration:none">Export CMS CSV</a>
          <select class="sort-select" id="sortSelect" aria-label="Sort claims">
            <option value="risk" ${sortBy === "risk" ? "selected" : ""}>Sort: Highest risk</option>
            <option value="claimed" ${sortBy === "claimed" ? "selected" : ""}>Sort: Highest amount</option>
            <option value="date" ${sortBy === "date" ? "selected" : ""}>Sort: Latest incident</option>
          </select>
          <input class="search" id="queueSearch" placeholder="Search claimant, claim or policy…" value="${esc(query)}">
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Claim</th>
              <th>Claimant</th>
              <th>Policy / LOB</th>
              <th>Incident</th>
              <th>Claimed</th>
              <th>Risk / Lane</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody id="rows">${rowsHtml(list)}</tbody>
        </table>
      </div>
    </div>`;

  view.querySelectorAll("[data-filter]").forEach((btn) =>
    btn.addEventListener("click", () => {
      filter = btn.dataset.filter;
      renderQueue();
    }),
  );
  view.querySelector("#sortSelect")?.addEventListener("change", (e) => {
    sortBy = e.target.value;
    updateRowsOnly();
  });
  view.querySelector("#queueSearch")?.addEventListener("input", (e) => {
    query = e.target.value;
    updateRowsOnly();
  });
  view.querySelector("#loadUkClaimBtn")?.addEventListener("click", async () => {
    try {
      const res = await fetch("/api/sample-uk", { method: "POST" });
      if (!res.ok) throw new Error("uk sample failed");
      const ukClaim = upsertClaim(await res.json());
      const pRes = await fetch("/api/profiles").catch(() => null);
      if (pRes && pRes.ok) profiles = await pRes.json();
      toast(`Loaded UK claim: ${ukClaim.claim_number} (£ GBP)`);
      renderQueue();
    } catch {
      toast("Could not load UK sample claim");
    }
  });
  view.querySelector("#bordereauxPreflightBtn")?.addEventListener("click", openBordereauxModal);
  view.querySelectorAll(".exp-row").forEach((row) => {
    row.addEventListener("click", () => go("claim", row.dataset.claimId));
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        go("claim", row.dataset.claimId);
      }
    });
  });
  bindRowClicks(view);
  animateRollingCounters(view);
}

function renderBreakdownBar(label, count, total, color) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  return `<div>
    <div class="bk-head"><span>${label}</span><b class="mono" style="color:${color}">${count} <span class="muted">(${pct}%)</span></b></div>
    <div class="bk-bar"><i style="width:${pct}%;background:${color}"></i></div>
  </div>`;
}

function rowsHtml(list) {
  if (!list.length) {
    return `<tr><td colspan="7" class="muted" style="text-align:center;padding:36px">No claims match this filter.</td></tr>`;
  }
  return list
    .map((c) => {
      const hasOcr = c.documents.some((d) => d.ocr_used);
      const sigBadges = (c.signals || [])
        .map((s) => `<span class="sig-pill" title="${esc(s.detail)}">${esc(s.code.replace(/_/g, " "))}</span>`)
        .join(" ");
      return `<tr data-claim-id="${esc(c.id)}" tabindex="0">
        <td>
          <b class="mono">${esc(c.claim_number || c.id)}</b>
          <div class="muted" style="font-size:12px">${c.documents.length} doc${c.documents.length === 1 ? "" : "s"}${hasOcr ? ' · <span style="color:var(--accent-bright);font-weight:700">OCR</span>' : ""}</div>
        </td>
        <td><b>${esc(c.claimant || "—")}</b><div class="muted" style="font-size:11.5px">${esc(c.profile_name || c.profile_id || "")}</div>${sigBadges ? `<div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap">${sigBadges}</div>` : ""}</td>
        <td><span class="mono">${esc(c.policy_number || "—")}</span><div style="margin-top:3px"><span class="tag">${esc(c.line_of_business || "General")}</span> <span class="tag">${esc(c.jurisdiction || "US")} · ${c.currency === "GBP" ? "£" : "$"}</span></div></td>
        <td class="mono">${esc(c.incident_date || "—")}</td>
        <td class="mono">${money(c.claimed, c)}</td>
        <td>
          <div class="riskbar">
            <div class="track"><div class="fill" style="width:${c.risk}%;background:${riskColor(c.risk)}"></div></div>
            <b class="mono" style="color:${riskColor(c.risk)}">${c.risk}</b>
          </div>
          <div class="muted mono" style="font-size:11px;margin-top:3px">${esc(c.routing_lane || "")}</div>
        </td>
        <td>${statusPill(c)}</td>
      </tr>`;
    })
    .join("");
}

function bindRowClicks(root) {
  root.querySelectorAll("#rows tr[data-claim-id]").forEach((tr) => {
    tr.addEventListener("click", () => go("claim", tr.dataset.claimId));
    tr.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        go("claim", tr.dataset.claimId);
      }
    });
  });
}

function updateRowsOnly() {
  const tbody = document.getElementById("rows");
  if (!tbody) return;
  tbody.innerHTML = rowsHtml(getFilteredClaims());
  bindRowClicks(document);
}

/* ---------- Claim Detail View ---------- */
function gauge(r) {
  const R = 48;
  const C = 2 * Math.PI * R;
  const off = C * (1 - r / 100);
  const col = riskColor(r);
  return `<div class="gauge">
    <svg width="118" height="118" viewBox="0 0 118 118">
      <circle cx="59" cy="59" r="${R}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="8"/>
      <circle cx="59" cy="59" r="${R}" fill="none" stroke="${col}" stroke-width="8"
        stroke-dasharray="${C}" stroke-dashoffset="${off}" transform="rotate(-90 59 59)"
        style="transition:stroke-dashoffset 550ms cubic-bezier(0.2,0.85,0.2,1)"/>
    </svg>
    <div class="num"><div><b style="color:${col}">${r}</b><small>Risk</small></div></div>
  </div>`;
}

function highlight(doc) {
  const spans = Object.entries(doc.spans || {}).sort((a, b) => a[1][0] - b[1][0]);
  let out = "";
  let pos = 0;
  for (const [f, [s, e]] of spans) {
    if (s < pos) continue;
    out +=
      esc(doc.text.slice(pos, s)) +
      `<mark class="m-${f}" data-field="${f}" title="${FIELD_LABEL[f]}">${esc(doc.text.slice(s, e))}</mark>`;
    pos = e;
  }
  return out + esc(doc.text.slice(pos));
}

function renderConfPill(score, isVerified) {
  if (isVerified) return '<span class="conf-hi">100% VERIFIED</span>';
  const pct = Math.round((score || 0) * 100);
  if (pct === 0) return '<span class="conf-lo">MISSING</span>';
  const cls = pct >= 92 ? "conf-hi" : "conf-mid";
  return `<span class="${cls}">${pct}%</span>`;
}

function renderClaim(id) {
  const c = claims.find((x) => x.id === id);
  if (!c) return go("queue");
  if (!current || current.id !== c.id) editingDocFields = false;
  current = c;
  activeDoc = Math.max(0, Math.min(activeDoc, c.documents.length - 1));
  const d = c.decision;
  const maxAmt = Math.max(c.claimed || 0, c.supported || 0, 1);
  const diff = c.claimed != null && c.supported ? (c.claimed - c.supported) / c.supported : null;

  const flags = c.flags.length
    ? c.flags
        .map(
          (f) =>
            `<div class="flag f-${f.severity}"><span class="sev">${f.severity}</span><div><b>${esc(f.check)}</b><span class="muted">${esc(f.detail)}</span></div></div>`,
        )
        .join("")
    : `<div class="ok">&#10003; All automated checks passed — ready for human approval</div>`;

  const signalsHtml = (c.signals || []).length
    ? `<div class="sig-banner">
        <div class="mono" style="font-size:10.5px;letter-spacing:0.14em;color:#fff;margin-bottom:8px">[SUBROGATION &amp; RED-FLAG RADAR · ${(c.signals || []).length} SIGNAL(S)]</div>
        <div style="display:grid;gap:6px">
          ${(c.signals || [])
            .map(
              (s) => `<div class="sig-row">
                <span class="sig-pill">${esc(s.code)}</span>
                <span style="color:#fff;font-size:12.5px"><b>${esc(s.label)}:</b> ${esc(s.detail)}</span>
              </div>`,
            )
            .join("")}
        </div>
      </div>`
    : "";

  const conflictsHtml = (c.conflicts || []).length
    ? `<div class="conflict-graph-box" style="margin-top:12px">
        <div class="mono" style="font-size:10.5px;letter-spacing:0.14em;color:var(--accent-bright);margin-bottom:8px">[CROSS-DOCUMENT ENTITY CONFLICT GRAPH · CLICK CITATION TO SYNC 3D STUDIO]</div>
        <div style="display:grid;gap:6px">
          ${(c.conflicts || [])
            .map(
              (cf) => `<div class="conflict-row">
                <span class="tag conf">${esc(cf.field)}</span>
                <span class="mono" style="font-size:11.5px;color:#fff;flex:1">${esc(cf.summary)}</span>
                <span style="display:flex;gap:4px;flex-wrap:wrap">
                  ${(cf.citations || [])
                    .map(
                      (cid) => `<button type="button" class="cite-pill-btn" data-cite-id="${esc(cid)}" data-cite-field="${esc(cf.field)}" title="Sync citation ${esc(cid)} to 3D Damage Studio">[${esc(cid)}] 3D ↗</button>`,
                    )
                    .join("")}
                </span>
              </div>`,
            )
            .join("")}
        </div>
      </div>`
    : "";

  const docs = c.documents;
  const cmp = `<div class="table-wrap"><table class="cmp">
    <thead><tr><th>Field</th>${docs.map((x) => `<th>${esc(TYPE_LABEL[x.fields.doc_type] || x.filename)}</th>`).join("")}</tr></thead>
    <tbody>
      ${c.comparison
        .map(
          (r) => `<tr>
            <td class="fname">${FIELD_LABEL[r.field]} ${r.conflict ? '<span class="tag conf">conflict</span>' : ""}</td>
            ${docs
              .map((x) => {
                const v = r.values[x.filename];
                const empty = v == null || v === "";
                return `<td class="${empty ? "empty" : r.conflict ? "conf" : ""}">${empty ? "—" : esc(r.field === "amount" ? money(v) : v)}</td>`;
              })
              .join("")}
          </tr>`,
        )
        .join("")}
    </tbody>
  </table></div>`;

  const doc = docs[activeDoc];
  const ocrBadge = doc.ocr_used ? `<span class="tag ocr">OCR · ${esc(doc.ocr_engine || "auto")}</span>` : "";
  const verifiedSet = new Set(doc.verified_fields || []);
  const conf = doc.confidence || {};

  const confCards = ["claimant", "policy_number", "claim_number", "incident_date", "amount", "provider"]
    .map((f) => {
      const val = doc.fields?.[f];
      const shown = f === "amount" && val != null ? money(val, c) : val || "—";
      const isVer = verifiedSet.has(f);
      return `<div class="conf-cell hitl-trigger" data-hitl-field="${f}" tabindex="0" role="button" title="Click to open split-pane [C-XX-YY] evidence &amp; HITL override">
        <div class="k"><span>${FIELD_LABEL[f]}</span>${renderConfPill(conf[f], isVer)}</div>
        <div class="v">${esc(shown)}</div>
      </div>`;
    })
    .join("");

  const evidenceSnippets = ["claimant", "policy_number", "claim_number", "incident_date", "amount", "provider"]
    .map((f) => {
      const sp = doc.spans?.[f];
      const isVer = verifiedSet.has(f);
      const rawTxt = doc.text || "";
      let snippet = "";
      if (sp && Array.isArray(sp) && sp.length === 2) {
        const s0 = Math.max(0, sp[0] - 28);
        const s1 = Math.min(rawTxt.length, sp[1] + 42);
        snippet = rawTxt.slice(s0, s1).replace(/\n/g, " ↵ ");
      } else {
        const firstLine = rawTxt.split("\n").find((ln) => ln.trim().length > 0) || "No span extracted";
        snippet = firstLine.slice(0, 78);
      }
      const citeId = `C-${String(activeDoc + 1).padStart(2, "0")}-01`;
      return `<div class="hitl-ev-row" data-ev-field="${f}">
        <div class="hitl-ev-top mono">
          <span class="hitl-cite-tag">[${citeId}] · ${esc(FIELD_LABEL[f].toUpperCase())}</span>
          <span class="hitl-stamp ${isVer ? "ver" : "unver"}">${isVer ? "VERIFIED (1.0)" : `UNVERIFIED (${(conf[f] ?? 0).toFixed(2)})`}</span>
        </div>
        <div class="hitl-ev-quote mono">“${esc(snippet)}”</div>
      </div>`;
    })
    .join("");

  const editorHtml = editingDocFields
    ? `<div class="hitl-split-drawer" id="hitlSplitDrawer">
        <div class="hitl-evidence-pane">
          <div class="hitl-pane-head mono"><span>[SOURCE EVIDENCE · ${esc(doc.filename)}]</span><span>CLICK FIELD TO HIGHLIGHT</span></div>
          <div class="hitl-ev-list">${evidenceSnippets}</div>
        </div>
        <form class="edit-grid hitl-override-pane" id="hitlForm">
          <div class="hitl-pane-head mono" style="grid-column:1/-1"><span>[INLINE HITL OVERRIDE]</span><span>AUDIT LOGGED</span></div>
          <div class="field-in">
            <label for="f_doc_type">Document type</label>
            <select id="f_doc_type" name="doc_type">
              ${Object.entries(TYPE_LABEL)
                .map(([k, lbl]) => `<option value="${k}" ${doc.fields.doc_type === k ? "selected" : ""}>${lbl}</option>`)
                .join("")}
            </select>
          </div>
          <div class="field-in">
            <label for="f_claimant">Claimant name</label>
            <input id="f_claimant" name="claimant" value="${esc(doc.fields.claimant || "")}">
          </div>
          <div class="field-in">
            <label for="f_policy">${c.jurisdiction === "UK" ? "UMR / Policy number" : "Policy number"}</label>
            <input id="f_policy" name="policy_number" value="${esc(doc.fields.policy_number || "")}">
          </div>
          <div class="field-in">
            <label for="f_claim">Claim reference</label>
            <input id="f_claim" name="claim_number" value="${esc(doc.fields.claim_number || "")}">
          </div>
          <div class="field-in">
            <label for="f_date">${c.jurisdiction === "UK" ? "Date of Loss (YYYY-MM-DD)" : "Incident date (YYYY-MM-DD)"}</label>
            <input id="f_date" name="incident_date" value="${esc(doc.fields.incident_date || "")}">
          </div>
          <div class="field-in">
            <label for="f_amount">Amount (${c.currency === "GBP" ? "£" : "$"})</label>
            <input id="f_amount" name="amount" value="${doc.fields.amount != null ? esc(doc.fields.amount) : ""}">
          </div>
          <div class="field-in" style="grid-column:1/-1">
            <label for="f_provider">Provider / Repairer / Hospital</label>
            <input id="f_provider" name="provider" value="${esc(doc.fields.provider || "")}">
          </div>
          <div style="grid-column:1/-1;display:flex;gap:8px;justify-content:flex-end">
            <button type="button" class="btn sm" id="cancelHitlBtn">Cancel</button>
            <button type="submit" class="btn sm primary">Save &amp; Verify (1.0)</button>
          </div>
        </form>
      </div>`
    : "";

  const profileOptions = (profiles.length ? profiles : [{ id: c.profile_id || "standard-tpa", name: c.profile_name || "Standard TPA" }])
    .map((p) => `<option value="${esc(p.id)}" ${p.id === c.profile_id ? "selected" : ""}>${esc(p.name)}</option>`)
    .join("");

  const view = document.getElementById("view");
  view.innerHTML = `
    <div class="crumb"><a href="#workspace" id="backToQueue">← Claims queue</a> <span>/</span> <span>${esc(c.claim_number || c.id)}</span></div>

    <div class="card pad head">
      <div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <div class="detail-title">${esc(c.claimant || "Unknown claimant")}</div>
          ${statusPill(c)}
          <span class="tag">${esc(c.line_of_business || "General")}</span>
          <span class="tag">${esc(c.jurisdiction || "US")} · ${c.currency === "GBP" ? "£ GBP" : "$ USD"}</span>
          <span class="tag ocr">${esc(c.routing_lane || "Docs Chase Queue")}</span>
          <button type="button" class="btn sm" id="openIn3dBtn">Map in 3D Damage Studio →</button>
        </div>
        <div class="meta">
          <div><span>Claim</span><b class="mono">${esc(c.claim_number || "—")}</b></div>
          <div><span>Policy</span><b class="mono">${esc(c.policy_number || "—")}</b></div>
          <div><span>Incident date</span><b class="mono">${esc(c.incident_date || "—")}</b></div>
          <div><span>Documents</span><b class="mono">${docs.length}</b></div>
          <div>
            <span>Carrier rulebook</span>
            <select class="sort-select" id="claimProfileSelect" aria-label="Carrier rulebook" style="padding:4px 8px;font-size:12px;margin-top:2px">
              ${profileOptions}
            </select>
          </div>
        </div>
      </div>
      ${gauge(c.risk)}
    </div>

    <div class="cols">
      <div class="grid">
        <div class="card pad">
          <h3><span>Findings &amp; recovery signals</span><span class="tag">${c.flags.length} issue${c.flags.length === 1 ? "" : "s"}</span></h3>
          ${signalsHtml}
          ${flags}
          ${conflictsHtml}
        </div>

        <div class="card pad">
          <h3><span>Cross-document comparison</span><span class="tag">${docs.length} docs</span></h3>
          ${cmp}
        </div>

        <div class="card pad">
          <h3>
            <span>Document inspector &amp; field verification</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn sm ${editingDocFields ? "primary" : ""}" id="toggleHitlBtn">${editingDocFields ? "Close editor" : "Verify / edit fields"}</button>
              <button type="button" class="btn sm" id="inspectChunksBtn" title="Inspect semantic document chunks & copy <llm_context> XML">Chunks &amp; XML Feed</button>
              <button type="button" class="btn sm" id="copyDocBtn">Copy text</button>
              <button type="button" class="btn sm" id="zoomDocBtn">Zoom</button>
            </div>
          </h3>
          <div id="chunkFeedBox" style="display:none;margin-bottom:14px"></div>
          <div class="tabs">
            ${docs
              .map(
                (x, i) =>
                  `<button type="button" class="tab ${i === activeDoc ? "on" : ""}" data-doc-idx="${i}">${esc(x.filename)}${x.ocr_used ? ' <span class="tag ocr">OCR</span>' : ""}</button>`,
              )
              .join("")}
          </div>
          ${editorHtml}
          <div class="conf-grid">${confCards}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:10px;flex-wrap:wrap">
            <div style="display:flex;gap:6px;align-items:center">
              <span class="tag">${esc(TYPE_LABEL[doc.fields.doc_type] || "Other")}</span>
              ${ocrBadge}
            </div>
            <div class="legend" title="Click a field tag to jump to it in the document">
              <button type="button" class="legend-btn" data-hl="claimant"><mark class="m-claimant">claimant</mark></button>
              <button type="button" class="legend-btn" data-hl="policy_number"><mark class="m-policy_number">policy #</mark></button>
              <button type="button" class="legend-btn" data-hl="incident_date"><mark class="m-incident_date">date</mark></button>
              <button type="button" class="legend-btn" data-hl="amount"><mark class="m-amount">amount</mark></button>
            </div>
          </div>
          <div class="doc" id="docViewer">${highlight(doc)}</div>
          ${doc.method === "ai" ? '<div class="note">Extracted with AI mode; source highlights not available.</div>' : ""}
          ${doc.ocr_used ? '<div class="note">Text extracted automatically via offline OCR from a scanned PDF or image.</div>' : ""}
        </div>
      </div>

      <div class="grid" style="align-content:start">
        <div class="card pad amounts">
          <h3>Amounts</h3>
          <div class="row"><span class="muted">Claimed</span><b class="mono">${money(c.claimed)}</b></div>
          <div class="row"><span class="muted">Supported by bills / estimates</span><b class="mono">${money(c.supported)}</b></div>
          <div class="bars">
            <div class="bar"><i style="width:${((c.claimed || 0) / maxAmt) * 100}%;background:var(--accent)"></i></div>
            <div class="bar"><i style="width:${((c.supported || 0) / maxAmt) * 100}%;background:var(--ink)"></i></div>
          </div>
          <div class="muted" style="font-size:13px">
            ${
              diff == null
                ? "No supporting amount to compare."
                : Math.abs(diff) <= 0.1
                  ? '<span style="color:var(--risk-low)">✓ Within tolerance.</span>'
                  : `Claimed is <b style="color:var(--risk-high)">${diff > 0 ? "+" : ""}${Math.round(diff * 100)}%</b> vs supporting documents.`
            }
          </div>
        </div>

        <div class="card pad no-print">
          <h3><span>Adjuster decision</span><span class="tag">Audit logged</span></h3>
          ${
            d
              ? `<div class="decision-banner">Decided: <b>${DECISION_META[d.type][0]}</b> on <span class="mono">${esc(fmtTime(d.t))}</span>${d.note ? `<br>“${esc(d.note)}”` : ""}</div>`
              : ""
          }
          <textarea id="note" placeholder="Add a note for the adjuster file (optional)"></textarea>
          <div class="actions">
            <button type="button" class="btn good" data-decide="approved">✓ Approve</button>
            <button type="button" class="btn warn" data-decide="docs">Request documents</button>
            <button type="button" class="btn bad" data-decide="escalated">Escalate to adjuster</button>
            ${d ? '<button type="button" class="btn" id="reopenBtn">Reopen</button>' : ""}
          </div>
          ${c.status === "Needs review" ? '<div class="note">This claim has high-severity findings. Review them before approving.</div>' : ""}
        </div>

        <div class="card pad no-print">
          <h3><span>Gap-chase follow-up draft</span><span class="tag">Copy only</span></h3>
          <div class="chase-box" id="chaseDraftBox">${esc(c.chase_draft || "")}</div>
          <div class="actions">
            <button type="button" class="btn sm primary" id="copyChaseBtn">Copy follow-up draft</button>
          </div>
          <div class="note">Drafted locally from this claim's exact flags. Never auto-sent.</div>
        </div>

        <div class="card pad no-print">
          <h3>Report &amp; actions</h3>
          <div class="actions">
            <button type="button" class="btn" id="printBtn">Print / save PDF</button>
            <button type="button" class="btn" id="exportJsonBtn">Download JSON</button>
            ${c.source === "upload" ? '<button type="button" class="btn bad" id="deleteClaimBtn">Delete claim</button>' : ""}
          </div>
        </div>

        <div class="card pad">
          <h3><span>Activity log</span><span class="tag">${(c.activity || []).length}</span></h3>
          <ul class="timeline">
            ${(c.activity || [])
              .map((a) => `<li><div>${esc(a.text)}<br><small>${esc(fmtTime(a.t))}</small></div></li>`)
              .join("")}
          </ul>
        </div>
      </div>
    </div>`;

  view.querySelector("#backToQueue")?.addEventListener("click", (e) => {
    e.preventDefault();
    go("queue");
  });
  view.querySelector("#claimProfileSelect")?.addEventListener("change", async (e) => {
    const profile_id = e.target.value;
    try {
      const res = await fetch(`/api/claims/${encodeURIComponent(c.id)}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_id }),
      });
      if (!res.ok) throw new Error("switch failed");
      const updated = upsertClaim(await res.json());
      toast(`Rulebook updated · Risk ${updated.risk}`);
      renderClaim(updated.id);
    } catch {
      toast("Could not switch carrier rulebook");
    }
  });
  view.querySelector("#toggleHitlBtn")?.addEventListener("click", () => {
    editingDocFields = !editingDocFields;
    renderClaim(c.id);
  });
  const focusHitlField = (f) => {
    const idMap = {
      claimant: "#f_claimant",
      policy_number: "#f_policy",
      claim_number: "#f_claim",
      incident_date: "#f_date",
      amount: "#f_amount",
      provider: "#f_provider",
    };
    view.querySelectorAll(".hitl-ev-row").forEach((r) => r.classList.toggle("active", r.dataset.evField === f));
    const inp = view.querySelector(idMap[f] || "#f_amount");
    if (inp) {
      inp.focus();
      inp.select?.();
    }
    const targetMark = view.querySelector(`#docViewer mark[data-field="${f}"]`);
    if (targetMark) {
      targetMark.scrollIntoView({ behavior: motionPaused ? "auto" : "smooth", block: "center" });
      targetMark.classList.add("pulse-hl");
      setTimeout(() => targetMark.classList.remove("pulse-hl"), 1200);
    }
  };
  view.querySelectorAll("[data-hitl-field]").forEach((cell) => {
    const trigger = () => {
      const f = cell.dataset.hitlField;
      const val = doc.fields?.[f];
      const isVer = verifiedSet.has(f);
      const rawTxt = doc.text || "";
      const totalLines = Math.max(1, rawTxt.split("\n").length);
      HitlDrawer.open({
        claimId: c.id,
        docIdx: activeDoc,
        fieldKey: f === "amount" ? "claimed_amount" : f,
        value: val != null ? String(val) : "",
        confidence: isVer ? 1.0 : Number(conf[f] ?? 0),
        jurisdiction: c.jurisdiction || "US",
        citationId: `[C-${String(activeDoc + 1).padStart(2, "0")}-01]`,
        docLabel: `${doc.filename} · L1–${totalLines}`,
        snippet: rawTxt,
        silenceRuleHalt: val == null || val === "",
      });
    };
    cell.addEventListener("click", trigger);
    cell.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        trigger();
      }
    });
  });
  view.querySelectorAll(".hitl-ev-row").forEach((row) =>
    row.addEventListener("click", () => focusHitlField(row.dataset.evField)),
  );
  view.querySelector("#openIn3dBtn")?.addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("vortex:load-claim-damage", { detail: c }));
    document.getElementById("damage")?.scrollIntoView({ behavior: motionPaused ? "auto" : "smooth", block: "start" });
  });
  view.querySelectorAll("[data-cite-id]").forEach((btn) =>
    btn.addEventListener("click", () => syncCitationTo3D(btn.dataset.citeId, c)),
  );
  view.querySelector("#inspectChunksBtn")?.addEventListener("click", async () => {
    const box = view.querySelector("#chunkFeedBox");
    if (!box) return;
    if (box.style.display === "block") {
      box.style.display = "none";
      return;
    }
    box.style.display = "block";
    box.innerHTML = `<div class="note mono">Chunking ${c.documents.length} document(s) &amp; packing real-time US/UK context…</div>`;
    try {
      const res = await fetch(`/api/claims/${encodeURIComponent(c.id)}/chunks`);
      if (!res.ok) throw new Error("chunk fetch failed");
      const data = await res.json();
      box.innerHTML = `
        <div class="card pad" style="background:#0a0a0a;border:1px solid rgba(255,255,255,0.22)">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
            <div>
              <b class="mono" style="font-size:12px;color:#fff">[REAL-TIME LLM CONTEXT FEED · ${esc(data.total_chunks)} CHUNKS · ${(data.conflicts || []).length} CONFLICT(S) · ~${esc(data.total_tokens_estimate)} TOKENS]</b>
              <div class="muted mono" style="font-size:11px;margin-top:2px">${esc(data.regulatory_context?.framework || "")}</div>
            </div>
            <button type="button" class="btn sm primary" id="copyXmlContextBtn">Copy &lt;llm_context&gt; XML</button>
          </div>
          <div style="display:grid;gap:8px;max-height:240px;overflow:auto">
            ${(data.chunks || [])
              .map(
                (ch) => `<div style="padding:10px;border:1px solid rgba(255,255,255,0.14);border-radius:10px;background:#050505">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11px;flex-wrap:wrap" class="mono">
                    <button type="button" class="cite-pill-btn" data-chunk-sync="${esc(ch.chunk_id)}" data-chunk-zone="${esc(ch.damage_zone?.zone || "")}" data-chunk-lob="${esc(ch.damage_zone?.lob || "")}" data-chunk-sev="${esc(ch.damage_zone?.severity || "severe")}">[${esc(ch.chunk_id)}] ${esc(ch.chunk_type === "table_row" ? "TABLE_ROW" : "PROSE")} · 3D ↗</button>
                    <span class="muted">${esc(ch.filename)} (L${ch.start_line}–${ch.end_line}) · ${esc(ch.section)}</span>
                  </div>
                  <div class="mono" style="font-size:11.5px;color:rgba(255,255,255,0.82);margin-top:6px;white-space:pre-wrap">${esc(ch.text)}</div>
                </div>`,
              )
              .join("")}
          </div>
        </div>`;
      box.querySelector("#copyXmlContextBtn")?.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(data.xml_context || "");
          toast("Copied <llm_context> XML feed to clipboard");
        } catch {
          toast("Clipboard unavailable");
        }
      });
      box.querySelectorAll("[data-chunk-sync]").forEach((b) =>
        b.addEventListener("click", () => {
          syncCitationTo3D(b.dataset.chunkSync, c, {
            zone: b.dataset.chunkZone || undefined,
            lob: b.dataset.chunkLob || undefined,
            severity: b.dataset.chunkSev || "severe",
          });
        }),
      );
    } catch {
      box.innerHTML = `<div class="note">Could not load document chunks.</div>`;
    }
  });
  view.querySelector("#cancelHitlBtn")?.addEventListener("click", () => {
    editingDocFields = false;
    renderClaim(c.id);
  });
  view.querySelector("#hitlForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd.entries());
    try {
      const res = await fetch(`/api/claims/${encodeURIComponent(c.id)}/documents/${activeDoc}/fields`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("verify failed");
      const updated = upsertClaim(await res.json());
      editingDocFields = false;
      toast(`Fields verified & re-checked · Risk ${updated.risk}`);
      renderClaim(updated.id);
    } catch {
      toast("Could not save verified fields");
    }
  });
  view.querySelector("#copyChaseBtn")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(c.chase_draft || "");
      toast("Follow-up draft copied");
    } catch {
      toast("Clipboard unavailable");
    }
  });
  view.querySelectorAll("[data-doc-idx]").forEach((btn) =>
    btn.addEventListener("click", () => {
      activeDoc = Number(btn.dataset.docIdx);
      editingDocFields = false;
      renderClaim(c.id);
    }),
  );
  view.querySelectorAll("[data-hl]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const target = view.querySelector(`#docViewer mark[data-field="${btn.dataset.hl}"]`);
      if (!target) {
        toast(`No ${FIELD_LABEL[btn.dataset.hl]} span in this document`);
        return;
      }
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.remove("pulse-hl");
      void target.offsetWidth;
      target.classList.add("pulse-hl");
      setTimeout(() => target.classList.remove("pulse-hl"), 1200);
    }),
  );
  view.querySelector("#copyDocBtn")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(doc.text || "");
      toast("Document text copied");
    } catch {
      toast("Clipboard unavailable");
    }
  });
  view.querySelector("#zoomDocBtn")?.addEventListener("click", openLightbox);
  view.querySelectorAll("[data-decide]").forEach((btn) =>
    btn.addEventListener("click", () => decide(btn.dataset.decide)),
  );
  view.querySelector("#reopenBtn")?.addEventListener("click", undo);
  view.querySelector("#printBtn")?.addEventListener("click", () => window.print());
  view.querySelector("#exportJsonBtn")?.addEventListener("click", exportJson);
  view.querySelector("#deleteClaimBtn")?.addEventListener("click", deleteCurrentClaim);
}

async function decide(type) {
  const note = document.getElementById("note")?.value.trim() || "";
  try {
    const res = await fetch(`/api/claims/${encodeURIComponent(current.id)}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, note }),
    });
    if (!res.ok) throw new Error("save failed");
    const updated = upsertClaim(await res.json());
    toast(DECISION_META[type][0]);
    renderClaim(updated.id);
  } catch {
    toast("Could not save decision");
  }
}

async function undo() {
  try {
    const res = await fetch(`/api/claims/${encodeURIComponent(current.id)}/decision`, { method: "DELETE" });
    if (!res.ok) throw new Error("reopen failed");
    const updated = upsertClaim(await res.json());
    toast("Claim reopened");
    renderClaim(updated.id);
  } catch {
    toast("Could not reopen claim");
  }
}

async function deleteCurrentClaim() {
  try {
    const res = await fetch(`/api/claims/${encodeURIComponent(current.id)}`, { method: "DELETE" });
    if (!res.ok) throw new Error("delete failed");
    claims = claims.filter((x) => x.id !== current.id);
    current = null;
    updateCountsAndStory();
    toast("Claim deleted");
    go("queue");
  } catch {
    toast("Could not delete claim");
  }
}

function exportJson() {
  const c = current;
  const data = { ...c, documents: c.documents.map(({ text, ...r }) => r) };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  a.download = `claim-${c.claim_number || c.id}.json`;
  a.click();
}

/* ---------- Upload Studio ---------- */
function fileExtBadge(name) {
  const ext = (name.split(".").pop() || "TXT").toUpperCase();
  return `<span class="tag ${["EML", "PDF", "PNG", "JPG", "JPEG", "TIFF", "TIF", "WEBP"].includes(ext) ? "ocr" : ""}">${esc(ext)}</span>`;
}

function renderUpload() {
  const profOpts = (profiles.length ? profiles : [{ id: "standard-tpa", name: "Sample Mutual — Standard TPA" }])
    .map((p) => `<option value="${esc(p.id)}" ${p.id === uploadProfileId ? "selected" : ""}>${esc(p.name)}</option>`)
    .join("");

  const view = document.getElementById("view");
  view.innerHTML = `
    <div class="card pad">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:16px">
        <div>
          <span class="mono" style="font-size:11px;color:var(--accent-bright);text-transform:uppercase;letter-spacing:0.08em">Target carrier rulebook</span>
          <div class="muted" style="font-size:12.5px">Applied automatically for variance tolerance, authority cap, police-report checks &amp; duplicate detection.</div>
        </div>
        <select class="sort-select" id="uploadProfileSelect" aria-label="Target carrier rulebook">${profOpts}</select>
      </div>

      <label class="drop" id="drop" for="fileIn">
        <div class="mono" style="color:var(--accent-bright);font-size:12px;letter-spacing:0.1em">DROP DOCUMENTS OR FORWARDED .EML EMAILS</div>
        <div class="big">Upload claim packet</div>
        <div class="muted">ACORD forms, estimates, hospital bills, police reports · EML, PDF (text or scanned), PNG, JPG, TIFF or TXT</div>
        <input id="fileIn" class="sr-only" type="file" multiple accept=".eml,.pdf,.txt,.png,.jpg,.jpeg,.webp,.tif,.tiff,.bmp">
      </label>

      <div class="files" id="files"></div>

      <div style="margin-top:18px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
        <button type="button" class="btn primary" id="runBtn" ${picked.length ? "" : "disabled"}>Analyze claim</button>
        <button type="button" class="btn" id="clearFilesBtn">Clear</button>
        <span class="muted mono" style="font-size:12px">${picked.length ? `${picked.length} file${picked.length === 1 ? "" : "s"} queued` : "No files selected"}</span>
      </div>

      <div class="pipeline-steps">
        <div class="p-step"><b>01 · PACKET INGEST</b>Unpacks forwarded broker emails, PDFs &amp; photos</div>
        <div class="p-step"><b>02 · VISION EXTRACTION</b>Reads scanned loss notices, schedules &amp; invoices</div>
        <div class="p-step"><b>03 · AUTHORITY &amp; SIU</b>Checks carrier limits, variance &amp; duplicate filings</div>
        <div class="p-step"><b>04 · AUDIT LEDGER</b>Logs confidence scores, routing lane &amp; chase draft</div>
      </div>

      <div class="note">This demo runs on fictional sample data. Only upload real customer documents with permission and in line with your data rules.</div>
    </div>`;

  view.querySelector("#uploadProfileSelect")?.addEventListener("change", (e) => {
    uploadProfileId = e.target.value;
  });
  view.querySelector("#fileIn")?.addEventListener("change", (e) => addFiles(e.target.files));
  view.querySelector("#runBtn")?.addEventListener("click", runUpload);
  view.querySelector("#clearFilesBtn")?.addEventListener("click", () => {
    picked = [];
    renderUpload();
  });

  const dz = view.querySelector("#drop");
  ["dragenter", "dragover"].forEach((ev) =>
    dz.addEventListener(ev, (e) => {
      e.preventDefault();
      dz.classList.add("over");
    }),
  );
  ["dragleave", "drop"].forEach((ev) =>
    dz.addEventListener(ev, (e) => {
      e.preventDefault();
      dz.classList.remove("over");
    }),
  );
  dz.addEventListener("drop", (e) => addFiles(e.dataTransfer.files));

  renderPickedFiles();
}

function addFiles(fs) {
  picked = [...picked, ...fs];
  renderUpload();
}

function renderPickedFiles() {
  const box = document.getElementById("files");
  if (!box) return;
  box.innerHTML = picked
    .map(
      (f, i) => `<div class="file">
        <div class="file-left">${fileExtBadge(f.name)} <b>${esc(f.name)}</b> <span class="muted mono">· ${(f.size / 1024).toFixed(1)} KB</span></div>
        <button type="button" class="btn sm" data-rm="${i}">Remove</button>
      </div>`,
    )
    .join("");
  box.querySelectorAll("[data-rm]").forEach((btn) =>
    btn.addEventListener("click", () => {
      picked.splice(Number(btn.dataset.rm), 1);
      renderUpload();
    }),
  );
}

async function runUpload() {
  const b = document.getElementById("runBtn");
  b.innerHTML = '<span class="spinner"></span> Analyzing &amp; running OCR…';
  b.disabled = true;
  const fd = new FormData();
  fd.append("profile_id", uploadProfileId || "standard-tpa");
  picked.forEach((f) => fd.append("files", f));
  try {
    const res = await fetch("/api/analyze", { method: "POST", body: fd });
    if (!res.ok) throw new Error("analyze failed");
    const c = upsertClaim(await res.json());
    picked = [];
    go("claim", c.id);
    toast("Claim packet verified and added to queue");
  } catch {
    b.textContent = "Analyze claim";
    b.disabled = false;
    toast("Could not analyze these files");
  }
}

/* ---------- Checks & Rules + Interactive Risk Simulator ---------- */
function calcSimScore() {
  let s = 0;
  if (simChecks.policy) s += 30;
  if (simChecks.claimant) s += 30;
  if (simChecks.date) s += 30;
  if (simChecks.amount) s += 30;
  if (simChecks.noForm) s += 15;
  if (simChecks.noBill) s += 15;
  if (simChecks.missingField) s += 5;
  return Math.min(100, s);
}

function renderRules() {
  const rules = [
    ["Policy number differs across documents", "High", "+30", "Exact match, case-insensitive"],
    ["Claimant name differs", "High", "+30", "Letters only, ignores spacing and punctuation"],
    ["Incident or service date differs", "High", "+30", "Normalized to YYYY-MM-DD"],
    ["Claimed amount vs bills and estimates", "High", "+30", "Flags differences over 10%"],
    ["No claim form in the file", "Medium", "+15", "Document type detected from content"],
    ["No supporting bill or estimate", "Medium", "+15", "Needed to verify the amount"],
    ["Document missing policy, claimant or amount", "Low", "+5", "Police reports excluded"],
  ];
  const sevClass = { High: "p-review", Medium: "p-incomplete", Low: "p-approved" };
  const simScore = calcSimScore();
  const simStatus =
    simChecks.policy || simChecks.claimant || simChecks.date || simChecks.amount
      ? "Needs review"
      : simScore > 0
        ? "Incomplete"
        : "Ready to approve";

  const hasUkPreset = profiles.some((p) => p.id === "lloyds-uk-coverholder");
  const view = document.getElementById("view");
  view.innerHTML = `
    <div class="card pad" style="margin-bottom:18px">
      <h3>
        <span>Multi-client carrier rulebooks (US &amp; UK)</span>
        <span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          ${!hasUkPreset ? `<button type="button" class="btn sm" id="loadUkPresetBtn">+ Load UK Lloyd's Coverholder (£)</button>` : `<span class="tag">UK Lloyd's v5.2 loaded</span>`}
          <span class="tag">${profiles.length} active rulebooks</span>
        </span>
      </h3>
      <div class="profiles-grid">
        ${profiles
          .map(
            (p) => `<div class="profile-card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                <div>
                  <h4>${esc(p.name)}</h4>
                  <span class="tag" style="margin-top:4px">${esc(p.line_of_business)}</span>
                </div>
                ${p.id !== "standard-tpa" ? `<button type="button" class="btn sm bad" data-del-prof="${esc(p.id)}">Remove</button>` : '<span class="tag ocr">Default</span>'}
              </div>
              <div class="profile-metrics">
                <div><span class="muted">Tolerance</span><br><b>${Math.round(p.amount_tolerance * 100)}%</b></div>
                <div><span class="muted">Authority cap</span><br><b>${p.authority_cap != null ? moneyWhole(p.authority_cap, p) : "None"}</b></div>
                <div><span class="muted">Police req. ≥</span><br><b>${p.require_police_over != null ? moneyWhole(p.require_police_over, p) : "Off"}</b></div>
                <div><span class="muted">Target SLA</span><br><b>${p.sla_hours}h</b></div>
              </div>
            </div>`,
          )
          .join("")}
      </div>

      <form class="profile-form" id="newProfileForm">
        <div class="field-in">
          <label for="p_name">New carrier / client name</label>
          <input id="p_name" name="name" placeholder="e.g. Beacon Commercial MGA" required>
        </div>
        <div class="field-in">
          <label for="p_lob">Line of business</label>
          <input id="p_lob" name="line_of_business" value="Auto & Property">
        </div>
        <div class="field-in">
          <label for="p_tol">Amount variance tolerance (%)</label>
          <input id="p_tol" name="tol_pct" type="number" min="0" max="100" step="1" value="8" required>
        </div>
        <div class="field-in">
          <label for="p_cap">Adjuster authority cap ($)</label>
          <input id="p_cap" name="authority_cap" type="number" min="0" step="100" placeholder="e.g. 5000">
        </div>
        <div class="field-in">
          <label for="p_pol">Require police report over ($)</label>
          <input id="p_pol" name="require_police_over" type="number" min="0" step="100" placeholder="optional">
        </div>
        <div style="display:flex;gap:8px;align-items:end">
          <div class="field-in" style="flex:1">
            <label for="p_sla">SLA (hours)</label>
            <input id="p_sla" name="sla_hours" type="number" min="1" max="720" value="24" required>
          </div>
          <button type="submit" class="btn primary" style="height:37px">Save rulebook</button>
        </div>
      </form>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table class="rules">
          <thead><tr><th>Check</th><th>Severity</th><th>Weight</th><th>How it works</th></tr></thead>
          <tbody>
            ${rules
              .map(
                (r) => `<tr>
                  <td><b>${r[0]}</b></td>
                  <td><span class="pill ${sevClass[r[1]]}">${r[1]}</span></td>
                  <td class="mono">${r[2]}</td>
                  <td class="muted">${r[3]}</td>
                </tr>`,
              )
              .join("")}
            <tr>
              <td><b>Claimed exceeds carrier authority cap</b></td>
              <td><span class="pill p-review">High</span></td>
              <td class="mono">+30</td>
              <td class="muted">Configurable per carrier rulebook; routes to Senior Adjuster / SIU</td>
            </tr>
            <tr>
              <td><b>Potential duplicate claim across active book</b></td>
              <td><span class="pill p-review">High</span></td>
              <td class="mono">+30</td>
              <td class="muted">Detects duplicate claim # or matching policy # + incident date</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="sim-grid">
      <div class="card pad">
        <h3><span>Interactive risk simulator</span><span class="tag">Live preview</span></h3>
        <div class="sim-checks">
          ${renderSimCheck("policy", "Policy number mismatch", "High · +30")}
          ${renderSimCheck("claimant", "Claimant name mismatch", "High · +30")}
          ${renderSimCheck("date", "Incident date mismatch", "High · +30")}
          ${renderSimCheck("amount", "Amount variance > tolerance", "High · +30")}
          ${renderSimCheck("noForm", "Missing claim form", "Medium · +15")}
          ${renderSimCheck("noBill", "Missing supporting bill / estimate", "Medium · +15")}
          ${renderSimCheck("missingField", "Document missing field", "Low · +5")}
        </div>
      </div>

      <div class="grid" style="align-content:start">
        <div class="card pad" style="display:flex;align-items:center;justify-content:space-between;gap:16px">
          <div>
            <div class="mono" style="font-size:11px;color:var(--accent-bright);text-transform:uppercase;letter-spacing:0.08em">Simulated outcome</div>
            <div style="margin:8px 0 10px"><span class="pill ${STATUS_CLASS[simStatus]}">${simStatus}</span></div>
            <div class="muted" style="font-size:13px">Toggle checks on the left to inspect how Vortex weights risk for adjusters.</div>
          </div>
          ${gauge(simScore)}
        </div>

        <div class="card pad">
          <h3><span>Regulatory &amp; governance standard</span><span class="tag ocr">US &amp; UK</span></h3>
          <div class="meta" style="margin-top:4px;gap:20px">
            <div><span>US Market</span><b class="mono">NAIC · ACORD 1/2/3</b></div>
            <div><span>UK Market</span><b class="mono">FCA ICOBS 8 · Lloyd's v5.2</b></div>
            <div><span>Adjudication</span><b class="mono">Human-in-the-Loop</b></div>
            <div><span>Rulebooks</span><b class="mono">${profiles.length} active</b></div>
          </div>
          <div class="note" style="margin-top:14px">Advisory triage and reserve-setting aid for licensed adjusters — flags discrepancies, missing documents, and authority breaches without auto-approving or auto-denying claims.</div>
        </div>
      </div>
    </div>`;

  view.querySelectorAll("[data-sim]").forEach((inp) =>
    inp.addEventListener("change", () => {
      simChecks[inp.dataset.sim] = inp.checked;
      renderRules();
    }),
  );

  view.querySelector("#loadUkPresetBtn")?.addEventListener("click", async () => {
    try {
      const res = await fetch("/api/profiles/presets/uk-coverholder", { method: "POST" });
      if (!res.ok) throw new Error("preset failed");
      const saved = await res.json();
      const idx = profiles.findIndex((p) => p.id === saved.id);
      if (idx >= 0) profiles[idx] = saved;
      else profiles.push(saved);
      toast(`Loaded UK rulebook: ${saved.name}`);
      renderRules();
    } catch {
      toast("Could not load UK rulebook preset");
    }
  });

  view.querySelector("#newProfileForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      name: String(fd.get("name") || "").trim(),
      line_of_business: String(fd.get("line_of_business") || "All").trim(),
      amount_tolerance: Number(fd.get("tol_pct") || 10) / 100,
      authority_cap: fd.get("authority_cap") ? Number(fd.get("authority_cap")) : null,
      require_police_over: fd.get("require_police_over") ? Number(fd.get("require_police_over")) : null,
      sla_hours: Number(fd.get("sla_hours") || 24),
    };
    try {
      const res = await fetch("/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("save failed");
      const saved = await res.json();
      const idx = profiles.findIndex((p) => p.id === saved.id);
      if (idx >= 0) profiles[idx] = saved;
      else profiles.push(saved);
      toast(`Rulebook saved: ${saved.name}`);
      renderRules();
    } catch {
      toast("Could not save carrier rulebook");
    }
  });

  view.querySelectorAll("[data-del-prof]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const pid = btn.dataset.delProf;
      try {
        const res = await fetch(`/api/profiles/${encodeURIComponent(pid)}`, { method: "DELETE" });
        if (!res.ok) throw new Error("delete failed");
        profiles = profiles.filter((p) => p.id !== pid);
        toast("Carrier rulebook removed");
        renderRules();
      } catch {
        toast("Could not remove rulebook");
      }
    }),
  );
}

function renderSimCheck(key, label, weight) {
  return `<label class="sim-toggle">
    <span><b>${label}</b> <span class="muted mono" style="font-size:11px;margin-left:6px">${weight}</span></span>
    <input type="checkbox" data-sim="${key}" ${simChecks[key] ? "checked" : ""}>
  </label>`;
}

/* ---------- Commercial Proof-of-Value & Buyer ROI View ---------- */
let roiState = {
  jurisdiction: "US",
  monthly_claims: 450,
  adjuster_hourly_rate: 68,
  minutes_saved_per_claim: 24,
  data: null,
};

async function renderRoiView() {
  const view = document.getElementById("view");
  if (!view) return;
  view.innerHTML = `<div class="card pad"><div class="note mono">Computing deterministic Proof-of-Value &amp; ROI from active claims book…</div></div>`;
  try {
    const qs = new URLSearchParams({
      jurisdiction: roiState.jurisdiction,
      monthly_claims: String(roiState.monthly_claims),
      adjuster_hourly_rate: String(roiState.adjuster_hourly_rate),
      minutes_saved_per_claim: String(roiState.minutes_saved_per_claim),
    });
    const res = await fetch(`/api/commercial/roi?${qs.toString()}`);
    if (!res.ok) throw new Error("roi fetch failed");
    const d = await res.json();
    roiState.data = d;
    const sym = d.currency_symbol || "$";
    const ab = d.active_book || {};
    const rm = d.roi_model || {};
    const isUk = d.jurisdiction === "UK";

    view.innerHTML = `
      <div class="card pad" style="margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:14px">
          <div>
            <span class="mono" style="font-size:10.5px;letter-spacing:0.14em;color:rgba(255,255,255,0.60)">[COMMERCIAL PROOF-OF-VALUE &amp; ROI LEDGER]</span>
            <h3 style="margin:4px 0 0;font-family:var(--display);font-weight:300;font-size:24px;letter-spacing:0.08em;color:#fff !important">LIVE LEAKAGE CAUGHT &amp; BUYER ROI CALCULATOR</h3>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button type="button" class="dmg-jur ${!isUk ? "on" : ""}" data-roi-jur="US">US TPA / MGA ($ USD)</button>
            <button type="button" class="dmg-jur ${isUk ? "on" : ""}" data-roi-jur="UK">UK Coverholder / DCA (£ GBP)</button>
            <button type="button" class="btn sm primary" id="copyBuyerProposalBtn">Copy 10-Claim Proof Proposal</button>
          </div>
        </div>

        <div class="k5" style="margin-bottom:16px">
          <div class="kpi">
            <div class="label">US Leakage Caught</div>
            <div class="val" style="color:var(--accent-bright)">$${Number(ab.us_leakage_caught_usd || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</div>
            <div class="hint">Claimed above bills/estimates</div>
          </div>
          <div class="kpi">
            <div class="label">UK Leakage Caught</div>
            <div class="val" style="color:var(--accent-bright)">£${Number(ab.uk_leakage_caught_gbp || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</div>
            <div class="hint">Above ABI / Thatcham support</div>
          </div>
          <div class="kpi">
            <div class="label">Subrogation Radar</div>
            <div class="val">${(ab.subrogation_claims || []).length} File(s)</div>
            <div class="hint">£${Number(ab.subrogation_recovery_gbp || 0).toLocaleString("en-US")} / $${Number(ab.subrogation_recovery_usd || 0).toLocaleString("en-US")} target</div>
          </div>
          <div class="kpi">
            <div class="label">Bordereaux v5.2 Gate</div>
            <div class="val">${ab.bordereaux_ready ? "READY" : "HOLD"}</div>
            <div class="hint">${ab.bordereaux_pass_count || 0} PASS · ${ab.bordereaux_hold_count || 0} HOLD · ${ab.bordereaux_fail_count || 0} FAIL</div>
          </div>
          <div class="kpi">
            <div class="label">Modeled Annual Savings</div>
            <div class="val">${sym}${Number(rm.annual_labor_savings || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</div>
            <div class="hint">${rm.monthly_hours_saved} hrs/mo adjuster time saved</div>
          </div>
        </div>

        <form class="profile-form" id="roiCalcForm" style="padding-top:12px;border-top:1px solid rgba(255,255,255,0.12)">
          <div class="field-in">
            <label for="roi_vol">Monthly claim packet volume</label>
            <input id="roi_vol" name="monthly_claims" type="number" min="10" max="50000" step="25" value="${rm.monthly_claims}">
          </div>
          <div class="field-in">
            <label for="roi_rate">Desk adjuster hourly cost (${sym})</label>
            <input id="roi_rate" name="adjuster_hourly_rate" type="number" min="15" max="500" step="5" value="${Number(rm.adjuster_hourly_rate)}">
          </div>
          <div class="field-in" style="display:flex;gap:8px;align-items:end">
            <div style="flex:1">
              <label for="roi_mins">Minutes saved per packet</label>
              <input id="roi_mins" name="minutes_saved_per_claim" type="number" min="2" max="180" step="2" value="${Number(rm.minutes_saved_per_claim)}">
            </div>
            <button type="submit" class="btn primary" style="height:37px">Recalculate ROI</button>
          </div>
        </form>
      </div>

      <div class="chart-grid" style="margin-bottom:16px">
        <div class="card pad">
          <h3><span>Commercial Packaging Ladder (${d.jurisdiction} · ${d.currency})</span><span class="tag">Pilot-First</span></h3>
          <div style="display:grid;gap:10px">
            ${(d.commercial_ladder || [])
              .map(
                (t, i) => `<div style="padding:12px 14px;border:1px solid ${i === 1 ? "#ffffff" : "rgba(255,255,255,0.12)"};border-radius:12px;background:#050505;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
                  <div>
                    <div class="mono" style="font-size:10px;color:rgba(255,255,255,0.60)">STAGE 0${i + 1}</div>
                    <b style="font-size:14.5px;color:#fff">${esc(t.tier)}</b>
                    <div class="muted" style="font-size:12px;margin-top:2px">${esc(t.fit)}</div>
                  </div>
                  <b class="mono" style="font-size:15px;color:#fff">${esc(t.price)}</b>
                </div>`,
              )
              .join("")}
          </div>
        </div>

        <div class="card pad">
          <h3><span>Who We Sell To &amp; What Problem We Solve</span><span class="tag">US &amp; UK ICP</span></h3>
          <div style="display:grid;gap:10px;font-size:12.5px;line-height:1.55">
            <div style="padding:10px 12px;border:1px solid rgba(255,255,255,0.12);border-radius:10px">
              <b class="mono" style="color:#fff">1. THE PROBLEM WE SOLVE</b>
              <div class="muted" style="margin-top:3px">Intake coordinators and desk adjusters spend 20–35 minutes per claim manually reading scanned PDFs, <code class="mono">.eml</code> broker threads, and repair tables—missing billing inflation (+10–190%), subrogation recovery cues, and policy typos, or failing Lloyd's Bordereaux v5.2 math gates.</div>
            </div>
            <div style="padding:10px 12px;border:1px solid rgba(255,255,255,0.12);border-radius:10px">
              <b class="mono" style="color:#fff">2. IDEAL BUYERS (WHO TO TARGET)</b>
              <div class="muted" style="margin-top:3px"><b>US ($ USD):</b> VP of Claims / Operations Director at mid-market TPAs, MGAs, and Independent Adjusting (IA) firms (20–250 adjusters).<br><b>UK (£ GBP):</b> Claims Manager / Delegated Authority Director at Lloyd's Coverholders, DCAs, and UK Motor/Property Loss Adjusters.</div>
            </div>
            <div style="padding:10px 12px;border:1px solid rgba(255,255,255,0.12);border-radius:10px">
              <b class="mono" style="color:#fff">3. WHY BUYERS SAY YES (3 CORE IDEOLOGIES)</b>
              <div class="muted" style="margin-top:3px"><b>Silence Rule:</b> Never guesses missing Deductible/Excess (<code class="mono">net = null</code>). <b>100% On-Premise Privacy:</b> Zero customer data sent to third-party clouds. <b>Human-in-the-Loop Only:</b> Adjusters verify every field with a 1-click audit stamp.</div>
            </div>
          </div>
        </div>
      </div>`;

    view.querySelectorAll("[data-roi-jur]").forEach((btn) =>
      btn.addEventListener("click", () => {
        roiState.jurisdiction = btn.dataset.roiJur;
        roiState.adjuster_hourly_rate = roiState.jurisdiction === "UK" ? 55 : 68;
        renderRoiView();
      }),
    );
    view.querySelector("#roiCalcForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      roiState.monthly_claims = Number(fd.get("monthly_claims") || 450);
      roiState.adjuster_hourly_rate = Number(fd.get("adjuster_hourly_rate") || 68);
      roiState.minutes_saved_per_claim = Number(fd.get("minutes_saved_per_claim") || 24);
      renderRoiView();
    });
    view.querySelector("#copyBuyerProposalBtn")?.addEventListener("click", async () => {
      const proposal = [
        `VORTEX^ CLAIMS — 10-CLAIM PROOF-OF-VALUE & PILOT PROPOSAL (${d.jurisdiction} · ${d.currency})`,
        `1. Live Proof Book Audit (${ab.total_claims} files): US Leakage Caught $${ab.us_leakage_caught_usd} | UK Leakage Caught £${ab.uk_leakage_caught_gbp} | Subrogation Targets: ${(ab.subrogation_claims || []).length}`,
        `2. Modeled Desk-Adjuster Savings (${rm.monthly_claims} claims/mo @ ${rm.minutes_saved_per_claim} min saved): ${rm.monthly_hours_saved} hrs/mo = ${sym}${rm.monthly_labor_savings}/mo (${sym}${rm.annual_labor_savings}/yr)`,
        `3. Next Step: Send 10 anonymized historical claim packets (PDF/scans/.eml). We deliver a free side-by-side discrepancy, subrogation, and Bordereaux v5.2 pre-flight audit within 48 hours.`,
      ].join("\n");
      try {
        await navigator.clipboard.writeText(proposal);
        toast("Copied 10-Claim Buyer Proposal to clipboard");
      } catch {
        toast("Clipboard unavailable");
      }
    });
  } catch {
    view.innerHTML = `<div class="card pad"><div class="note">Could not load ROI ledger.</div></div>`;
  }
}

/* ---------- Bidirectional Citation-to-3D Sync, Silence Unlock & Bordereaux Pre-Flight ---------- */
function inferZoneFromText(txt, claimObj) {
  const s = String(txt || "").toLowerCase();
  const isProp = String(claimObj?.line_of_business || "").toLowerCase() === "property";
  if (/front\s+bumper|fascia|grille/.test(s)) return { zone: "front_bumper", lob: "auto", severity: "severe" };
  if (/hood|bonnet/.test(s)) return { zone: "hood", lob: "auto", severity: "moderate" };
  if (/windshield|windscreen|glass/.test(s)) return { zone: "windshield", lob: "auto", severity: "minor" };
  if (/nearside|left\s+door|wing/.test(s)) return { zone: "left_doors", lob: "auto", severity: "moderate" };
  if (/offside|right\s+door/.test(s)) return { zone: "right_doors", lob: "auto", severity: "moderate" };
  if (/rear\s+bumper|rear-end|rear\s+end/.test(s)) return { zone: "rear_bumper", lob: "auto", severity: "severe" };
  if (/trunk|boot|tailgate/.test(s)) return { zone: "trunk", lob: "auto", severity: "moderate" };
  if (/quarter/.test(s)) return { zone: "rear_quarter", lob: "auto", severity: "moderate" };
  if (/wheel|suspension|tyre|tire/.test(s)) return { zone: "wheels", lob: "auto", severity: "moderate" };
  if (/water|pipe|leak|flood/.test(s)) return { zone: "interior_water", lob: "property", severity: "severe" };
  if (/kitchen|cabinet/.test(s)) return { zone: "kitchen", lob: "property", severity: "moderate" };
  if (/roof|slate|shingle/.test(s)) return { zone: "roof", lob: isProp ? "property" : "auto", severity: "severe" };
  if (/window|glazing/.test(s)) return { zone: "windows", lob: "property", severity: "minor" };
  return {
    zone: isProp ? "interior_water" : "front_bumper",
    lob: isProp ? "property" : "auto",
    severity: "severe",
  };
}

function syncCitationTo3D(citeId, claimObj, explicitZone = null) {
  const targetClaim = claimObj || current || claims[0];
  let docText = "";
  const m = /^C-(\d+)-(\d+)$/i.exec(String(citeId || "").trim());
  if (m && targetClaim?.documents) {
    const docIdx = Math.max(0, Number(m[1]) - 1);
    docText = targetClaim.documents[docIdx]?.text || "";
  }
  const resolved = explicitZone?.zone
    ? {
        zone: explicitZone.zone,
        lob: explicitZone.lob || (String(targetClaim?.line_of_business || "").toLowerCase() === "property" ? "property" : "auto"),
        severity: explicitZone.severity || "severe",
      }
    : inferZoneFromText(docText, targetClaim);

  if (targetClaim) {
    window.dispatchEvent(new CustomEvent("vortex:load-claim-damage", { detail: targetClaim }));
  }
  window.dispatchEvent(
    new CustomEvent("vortex:focus-damage-zone", {
      detail: {
        ...resolved,
        jur: targetClaim?.jurisdiction || "US",
        citeId,
      },
    }),
  );
  document.getElementById("damage")?.scrollIntoView({ behavior: motionPaused ? "auto" : "smooth", block: "start" });
  toast(`Synced [${citeId}] → 3D Studio (${resolved.zone.replace(/_/g, " ").toUpperCase()} · ${resolved.severity.toUpperCase()})`);
}

const HitlDrawer = (() => {
  const els = {
    backdrop: document.getElementById("hitl-backdrop"),
    drawer: document.getElementById("hitl-drawer"),
    title: document.getElementById("hitl-title"),
    statusPill: document.getElementById("hitl-status-pill"),
    citationId: document.getElementById("hitl-citation-id"),
    docName: document.getElementById("hitl-doc-name"),
    evidenceText: document.getElementById("hitl-evidence-text"),
    confidenceVal: document.getElementById("hitl-confidence-val"),
    silenceBanner: document.getElementById("hitl-silence-banner"),
    originalVal: document.getElementById("hitl-original-val"),
    currencyPrefix: document.getElementById("hitl-currency-prefix"),
    overrideInput: document.getElementById("hitl-override-input"),
    noteInput: document.getElementById("hitl-note-input"),
    errorMsg: document.getElementById("hitl-error-msg"),
    form: document.getElementById("hitl-override-form"),
    closeBtn: document.getElementById("hitl-close-btn"),
    cancelBtn: document.getElementById("hitl-cancel-btn"),
    submitBtn: document.getElementById("hitl-submit-btn"),
  };

  const FIELD_LABELS = {
    US: {
      deductible: "DEDUCTIBLE",
      coverage_limit: "COVERAGE LIMIT",
      effective_date: "EFFECTIVE DATE",
      expiration_date: "EXPIRATION DATE",
      incident_date: "INCIDENT DATE",
      claimed_amount: "CLAIMED AMOUNT",
      amount: "CLAIMED AMOUNT",
      policy_number: "POLICY NUMBER",
      claim_number: "CLAIM NUMBER",
      claimant: "CLAIMANT NAME",
      provider: "PROVIDER / REPAIRER",
    },
    UK: {
      deductible: "POLICY EXCESS",
      coverage_limit: "LIMIT OF INDEMNITY",
      effective_date: "INCEPTION DATE",
      expiration_date: "EXPIRY DATE",
      incident_date: "DATE OF LOSS",
      claimed_amount: "CLAIMED AMOUNT",
      amount: "CLAIMED AMOUNT",
      policy_number: "UMR / POLICY NUMBER",
      claim_number: "CLAIM REFERENCE",
      claimant: "INSURED / CLAIMANT NAME",
      provider: "APPROVED REPAIRER / PROVIDER",
    },
  };

  const CURRENCY_FIELDS = new Set(["deductible", "coverage_limit", "claimed_amount", "amount"]);
  let activeState = null;

  // XSS-safe rendering of cited snippet with crimson underline on matched value
  function renderSafeEvidence(container, rawText, matchValue) {
    if (!container) return;
    container.textContent = "";
    const text = String(rawText || "No source excerpt available for this field.");
    const needle = String(matchValue || "").trim();

    if (!needle) {
      container.textContent = text;
      return;
    }

    const idx = text.toLowerCase().indexOf(needle.toLowerCase());
    if (idx === -1) {
      container.textContent = text;
      return;
    }

    container.appendChild(document.createTextNode(text.slice(0, idx)));
    const mark = document.createElement("mark");
    mark.className = "hitl-evidence-mark";
    mark.textContent = text.slice(idx, idx + needle.length);
    container.appendChild(mark);
    container.appendChild(document.createTextNode(text.slice(idx + needle.length)));
  }

  function open(payload) {
    if (!els.drawer) return;
    activeState = payload;
    const market = payload.jurisdiction === "UK" ? "UK" : "US";
    const label = (FIELD_LABELS[market] && FIELD_LABELS[market][payload.fieldKey])
      || payload.fieldKey.replace(/_/g, " ").toUpperCase();

    els.title.textContent = label;
    els.citationId.textContent = payload.citationId || "[C-01-01]";
    els.docName.textContent = payload.docLabel || "Source Document";
    els.confidenceVal.textContent = Number(payload.confidence ?? 0).toFixed(2);
    els.originalVal.textContent = payload.value || "MISSING";
    els.overrideInput.value = payload.value ?? "";
    els.noteInput.value = "";
    els.errorMsg.hidden = true;

    const isCurrency = CURRENCY_FIELDS.has(payload.fieldKey);
    els.currencyPrefix.hidden = !isCurrency;
    els.currencyPrefix.textContent = market === "UK" ? "£" : "$";

    els.silenceBanner.hidden = !payload.silenceRuleHalt;
    els.statusPill.className = "hitl-pill";
    if (payload.silenceRuleHalt) {
      els.statusPill.textContent = "SILENCE RULE HALT";
      els.statusPill.classList.add("is-halt");
    } else if (Number(payload.confidence) >= 1.0) {
      els.statusPill.textContent = "VERIFIED · 1.0";
      els.statusPill.classList.add("is-verified");
    } else {
      els.statusPill.textContent = "UNVERIFIED";
    }

    renderSafeEvidence(els.evidenceText, payload.snippet, payload.value);

    els.backdrop.hidden = false;
    els.drawer.classList.add("is-open");
    els.drawer.setAttribute("aria-hidden", "false");
    els.overrideInput.focus();
  }

  function close() {
    if (!els.drawer) return;
    els.drawer.classList.remove("is-open");
    els.drawer.setAttribute("aria-hidden", "true");
    els.backdrop.hidden = true;
    activeState = null;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!activeState) return;

    const nextValue = els.overrideInput.value.trim();
    if (!nextValue) {
      els.errorMsg.textContent = "A verified value is required to release the field lock.";
      els.errorMsg.hidden = false;
      return;
    }

    els.submitBtn.disabled = true;
    els.submitBtn.textContent = "SAVING...";
    els.errorMsg.hidden = true;

    try {
      const url = `/api/claims/${encodeURIComponent(activeState.claimId)}/documents/${activeState.docIdx}/fields`;
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fields: { [activeState.fieldKey]: nextValue },
          note: els.noteInput.value.trim() || undefined,
          verified: true,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Verification failed (HTTP ${res.status})`);
      }

      const updatedClaim = await res.json();
      window.dispatchEvent(new CustomEvent("vortex:field-verified", {
        detail: { claimId: activeState.claimId, fieldKey: activeState.fieldKey, value: nextValue, claim: updatedClaim },
      }));
      close();
    } catch (err) {
      els.errorMsg.textContent = err.message;
      els.errorMsg.hidden = false;
    } finally {
      els.submitBtn.disabled = false;
      els.submitBtn.textContent = "VERIFY & LOCK (1.0)";
    }
  }

  els.form?.addEventListener("submit", handleSubmit);
  els.closeBtn?.addEventListener("click", close);
  els.cancelBtn?.addEventListener("click", close);
  els.backdrop?.addEventListener("click", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && activeState) close();
  });

  return { open, close };
})();

window.addEventListener("vortex:field-verified", (ev) => {
  const { claimId, fieldKey, value, claim } = ev.detail || {};
  if (claim) {
    const saved = upsertClaim(claim);
    if (currentView === "claim" && current?.id === saved.id) {
      renderClaim(saved.id);
    }
    toast(`Verified ${fieldKey.replace(/_/g, " ").toUpperCase()} · Locked (1.0)`);
  }
  const policyFieldMap = {
    deductible: "deductible",
    coverage_limit: "coverage_limit",
    effective_date: "effective_date",
    expiration_date: "expiration_date",
    incident_date: "incident_date",
  };
  const targetInputName = policyFieldMap[fieldKey];
  if (targetInputName && value) {
    const inp = document.querySelector(`#dmgPolicy input[name="${targetInputName}"]`);
    if (inp) {
      inp.value = value;
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
});

window.addEventListener("vortex:silence-unlock", (ev) => {
  const d = ev.detail || {};
  const targetId = d.claimId || current?.id || claims[0]?.id;
  const targetClaim = claims.find((x) => x.id === targetId) || current || claims[0];
  if (!targetClaim) return;
  const doc = targetClaim.documents?.[0] || { filename: "1-claim-form.txt", fields: {}, confidence: {}, text: "" };
  const rawTxt = doc.text || "";
  const totalLines = Math.max(1, rawTxt.split("\n").length);
  const fld = d.field || "deductible";
  HitlDrawer.open({
    claimId: targetClaim.id,
    docIdx: 0,
    fieldKey: fld,
    value: doc.fields?.[fld] != null ? String(doc.fields[fld]) : "",
    confidence: Number(doc.confidence?.[fld] ?? 0),
    jurisdiction: targetClaim.jurisdiction || "US",
    citationId: "[C-01-01]",
    docLabel: `${doc.filename} · L1–${totalLines}`,
    snippet: rawTxt,
    silenceRuleHalt: true,
  });
});

async function openBordereauxModal() {
  cmdOpen = false;
  lightboxOpen = false;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop" id="bdxBackdrop" role="dialog" aria-modal="true" aria-label="Bordereaux v5.2 Pre-Flight Gate">
      <div class="modal-card wide vana-cmd-modal">
        <div class="modal-head" style="justify-content:space-between">
          <div>
            <span class="mono" style="font-size:10.5px;letter-spacing:0.16em;color:var(--accent-bright)">[PRE-FLIGHT COMPLIANCE GATE]</span>
            <h3 style="margin:4px 0 0;font-family:var(--display);font-weight:300;letter-spacing:0.1em;text-transform:uppercase">US ACORD &amp; UK LLOYD'S BORDEREAUX V5.2</h3>
          </div>
          <button type="button" class="modal-close" id="bdxCloseBtn">Close (Esc)</button>
        </div>
        <div class="note mono">Running Decimal (ROUND_HALF_UP) paid + outstanding == incurred reconciliation…</div>
      </div>
    </div>`;
  root.querySelector("#bdxCloseBtn")?.addEventListener("click", () => (root.innerHTML = ""));
  root.querySelector("#bdxBackdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "bdxBackdrop") root.innerHTML = "";
  });

  try {
    const res = await fetch("/api/claims/export/validate");
    if (!res.ok) throw new Error("validate failed");
    const data = await res.json();
    const usd = data.totals?.USD || { paid: "0.00", outstanding: "0.00", incurred: "0.00", reconciled: true };
    const gbp = data.totals?.GBP || { paid: "0.00", outstanding: "0.00", incurred: "0.00", reconciled: true };
    root.innerHTML = `
      <div class="modal-backdrop" id="bdxBackdrop" role="dialog" aria-modal="true" aria-label="Bordereaux v5.2 Pre-Flight Gate">
        <div class="modal-card wide vana-cmd-modal">
          <div class="modal-head" style="justify-content:space-between">
            <div>
              <span class="mono" style="font-size:10.5px;letter-spacing:0.16em;color:var(--accent-bright)">[${esc(data.schema_version)}]</span>
              <h3 style="margin:4px 0 0;font-family:var(--display);font-weight:300;letter-spacing:0.1em;text-transform:uppercase">BORDEREAUX V5.2 PRE-FLIGHT DIAGNOSTICS</h3>
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              <a class="btn sm primary" href="/api/claims/export.csv" download="vortex-claims-export.csv" style="text-decoration:none">Download Verified CSV</a>
              <button type="button" class="modal-close" id="bdxCloseBtn">Esc</button>
            </div>
          </div>
          <div class="bdx-summary-grid">
            <div class="bdx-stat"><span>PRE-FLIGHT GATE</span><b>${data.ready_for_export ? "READY" : `${data.fail_count} BLOCKING`}</b><small>${data.pass_count} PASS · ${data.hold_count} HOLD · ${data.fail_count} FAIL</small></div>
            <div class="bdx-stat"><span>US BOOK ($ USD)</span><b>$${esc(usd.incurred)}</b><small>Paid $${esc(usd.paid)} + Out $${esc(usd.outstanding)}</small></div>
            <div class="bdx-stat"><span>UK BOOK (£ GBP)</span><b>£${esc(gbp.incurred)}</b><small>Paid £${esc(gbp.paid)} + Out £${esc(gbp.outstanding)}</small></div>
          </div>
          <div class="table-wrap" style="max-height:380px;overflow:auto;border:1px solid rgba(255,255,255,0.16);border-radius:12px">
            <table>
              <thead>
                <tr>
                  <th>Claim</th>
                  <th>UMR / Policy</th>
                  <th>Jur</th>
                  <th>Paid</th>
                  <th>Outstanding</th>
                  <th>Incurred</th>
                  <th>Gate</th>
                </tr>
              </thead>
              <tbody>
                ${(data.rows || [])
                  .map(
                    (r) => `<tr data-bdx-claim="${esc(r.claim_id)}" style="cursor:pointer">
                      <td><b class="mono">${esc(r.claim_number)}</b><div class="muted" style="font-size:11px">${esc(r.claimant)}</div></td>
                      <td class="mono">${esc(r.policy_number)}</td>
                      <td class="mono">${esc(r.jurisdiction)} · ${esc(r.currency)}</td>
                      <td class="mono">${esc(r.currency_symbol)}${esc(r.paid)}</td>
                      <td class="mono">${esc(r.currency_symbol)}${esc(r.outstanding)}</td>
                      <td class="mono"><b>${esc(r.currency_symbol)}${esc(r.incurred)}</b></td>
                      <td>
                        <span class="bdx-pill bdx-${esc(r.status.toLowerCase())}">${esc(r.status)}</span>
                        ${(r.issues || []).map((i) => `<div class="mono" style="font-size:10px;color:${i.severity === "blocking" ? "var(--accent-bright)" : "rgba(255,255,255,0.65)"};margin-top:3px">${esc(i.code)}</div>`).join("")}
                      </td>
                    </tr>`,
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;
    root.querySelector("#bdxCloseBtn")?.addEventListener("click", () => (root.innerHTML = ""));
    root.querySelector("#bdxBackdrop")?.addEventListener("click", (e) => {
      if (e.target.id === "bdxBackdrop") root.innerHTML = "";
    });
    root.querySelectorAll("[data-bdx-claim]").forEach((tr) =>
      tr.addEventListener("click", () => {
        const cid = tr.dataset.bdxClaim;
        root.innerHTML = "";
        go("claim", cid, true);
      }),
    );
  } catch {
    root.innerHTML = "";
    toast("Could not run Bordereaux v5.2 pre-flight validation");
  }
}

/* ---------- Command Search & Adjuster Command Palette Modal (Ctrl+K) ---------- */
function openCmdModal() {
  cmdOpen = true;
  renderCmdModal();
  setTimeout(() => document.getElementById("cmdInput")?.focus(), 20);
}

function closeCmdModal() {
  cmdOpen = false;
  document.getElementById("modalRoot").innerHTML = "";
}

function renderCmdModal() {
  const root = document.getElementById("modalRoot");
  if (!cmdOpen) {
    root.innerHTML = "";
    return;
  }

  const hits = claims
    .filter((c) => {
      const st = c.decision ? "decided" : c.status;
      if (cmdStatus !== "all" && st !== cmdStatus) return false;
      if (c.risk < cmdMinRisk) return false;
      const q = cmdQuery.trim().toLowerCase();
      if (!q) return true;
      const docText = (c.documents || []).map((d) => d.filename + " " + (d.text || "")).join(" ");
      return [c.id, c.claimant, c.policy_number, c.claim_number, c.incident_date, docText]
        .join(" ")
        .toLowerCase()
        .includes(q);
    })
    .sort((a, b) => b.risk - a.risk);

  const facet = (val, label) =>
    `<button type="button" class="facet-pill ${cmdStatus === val ? "on" : ""}" data-cstatus="${val}">${label}</button>`;

  root.innerHTML = `
  <div class="modal-backdrop" id="cmdBackdrop" role="dialog" aria-modal="true" aria-label="Adjuster Command Palette">
    <div class="modal-card vana-cmd-modal">
      <div class="modal-head">
        <input class="modal-input" id="cmdInput" placeholder="Type command or search claims, policies, UMRs, or document text…" value="${esc(cmdQuery)}">
        <button type="button" class="modal-close" id="cmdCloseBtn">Esc</button>
      </div>
      <div class="cmd-actions-bar" role="group" aria-label="Quick adjuster actions">
        <button type="button" class="cmd-act-btn" data-cmd-act="switch-us">Switch 3D → US ($ USD)</button>
        <button type="button" class="cmd-act-btn" data-cmd-act="switch-uk">Switch 3D → UK (£ GBP)</button>
        <button type="button" class="cmd-act-btn" data-cmd-act="load-uk">+ Load UK Sample (£)</button>
        <button type="button" class="cmd-act-btn" data-cmd-act="bordereaux">Run Bordereaux v5.2 Pre-Flight</button>
        <button type="button" class="cmd-act-btn" data-cmd-act="copy-chase">Copy Gap-Chase Draft</button>
        <button type="button" class="cmd-act-btn" data-cmd-act="toggle-motion">Toggle 3D Motion (${motionPaused ? "OFF" : "ON"})</button>
      </div>
      <div class="facet-row">
        <div class="facet-group">
          ${facet("all", "All")}
          ${facet("Needs review", "Needs review")}
          ${facet("Incomplete", "Incomplete")}
          ${facet("Ready to approve", "Ready")}
          ${facet("decided", "Decided")}
        </div>
        <label class="risk-slider">
          Min risk: <b id="cmdRiskVal">${cmdMinRisk}</b>
          <input type="range" id="cmdRiskSlider" min="0" max="100" step="5" value="${cmdMinRisk}">
        </label>
      </div>
      <div class="hit-list">
        ${
          hits.length
            ? hits
                .map(
                  (c) => `<div class="hit-row" data-hit-id="${esc(c.id)}" tabindex="0" role="button">
                    <div>
                      <div><b class="mono">${esc(c.claim_number || c.id)}</b> · ${esc(c.claimant || "Unknown")} <span class="tag">${esc(c.jurisdiction || "US")} · ${c.currency === "GBP" ? "£" : "$"}</span></div>
                      <div class="muted mono" style="font-size:11.5px">${esc(c.policy_number || "—")} · ${c.documents.length} docs · Risk ${c.risk}</div>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px">
                      <b class="mono" style="color:var(--accent-bright)">${money(c.claimed, c)}</b>
                      ${statusPill(c)}
                    </div>
                  </div>`,
                )
                .join("")
            : `<div class="muted" style="text-align:center;padding:28px">No matching claims found.</div>`
        }
      </div>
    </div>
  </div>`;

  root.querySelector("#cmdBackdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "cmdBackdrop") closeCmdModal();
  });
  root.querySelector("#cmdCloseBtn")?.addEventListener("click", closeCmdModal);
  root.querySelectorAll("[data-cmd-act]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const act = btn.dataset.cmdAct;
      if (act === "switch-us" || act === "switch-uk") {
        const jur = act === "switch-uk" ? "UK" : "US";
        closeCmdModal();
        window.dispatchEvent(new CustomEvent("vortex:set-jur", { detail: { jur } }));
        document.getElementById("damage")?.scrollIntoView({ behavior: motionPaused ? "auto" : "smooth", block: "start" });
        toast(`Switched 3D Studio to ${jur} (${jur === "UK" ? "£ GBP" : "$ USD"})`);
      } else if (act === "load-uk") {
        closeCmdModal();
        try {
          const res = await fetch("/api/sample-uk", { method: "POST" });
          if (res.ok) {
            const uk = upsertClaim(await res.json());
            go("claim", uk.id, true);
            toast(`Loaded UK Sample: ${uk.claim_number} (£ GBP)`);
          }
        } catch {
          toast("Could not load UK sample claim");
        }
      } else if (act === "bordereaux") {
        closeCmdModal();
        openBordereauxModal();
      } else if (act === "copy-chase") {
        const target = current || claims[0];
        closeCmdModal();
        if (target?.chase_draft) {
          try {
            await navigator.clipboard.writeText(target.chase_draft);
            toast(`Copied gap-chase draft for ${target.claim_number || target.id}`);
          } catch {
            toast("Clipboard unavailable");
          }
        }
      } else if (act === "toggle-motion") {
        document.getElementById("dockMotionBtn")?.click();
        renderCmdModal();
      }
    }),
  );
  root.querySelector("#cmdInput")?.addEventListener("input", (e) => {
    cmdQuery = e.target.value;
    renderCmdModal();
    const inp = document.getElementById("cmdInput");
    inp?.focus();
    inp?.setSelectionRange(inp.value.length, inp.value.length);
  });
  root.querySelector("#cmdRiskSlider")?.addEventListener("input", (e) => {
    cmdMinRisk = Number(e.target.value);
    renderCmdModal();
  });
  root.querySelectorAll("[data-cstatus]").forEach((btn) =>
    btn.addEventListener("click", () => {
      cmdStatus = btn.dataset.cstatus;
      renderCmdModal();
    }),
  );
  root.querySelectorAll("[data-hit-id]").forEach((row) => {
    const openHit = () => {
      const id = row.dataset.hitId;
      closeCmdModal();
      go("claim", id, true);
    };
    row.addEventListener("click", openHit);
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openHit();
      }
    });
  });
}

/* ---------- Matte Document Lightbox ---------- */
function openLightbox() {
  if (!current || !current.documents[activeDoc]) return;
  lightboxOpen = true;
  lightboxZoomIdx = 1;
  renderLightbox();
}

function closeLightbox() {
  lightboxOpen = false;
  document.getElementById("modalRoot").innerHTML = "";
}

function renderLightbox() {
  const root = document.getElementById("modalRoot");
  if (!lightboxOpen || !current) {
    root.innerHTML = "";
    return;
  }
  const doc = current.documents[activeDoc];
  const fontSize = LIGHTBOX_SIZES[lightboxZoomIdx] || 13.5;
  const pct = Math.round((fontSize / 13.5) * 100);

  root.innerHTML = `
  <div class="modal-backdrop" id="lbBackdrop" role="dialog" aria-modal="true" aria-label="${esc(doc.filename)}">
    <div class="modal-card wide">
      <div class="modal-head" style="justify-content:space-between">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <b class="mono">${esc(doc.filename)}</b>
          <span class="tag">${esc(TYPE_LABEL[doc.fields.doc_type] || "Other")}</span>
          ${doc.ocr_used ? `<span class="tag ocr">OCR · ${esc(doc.ocr_engine || "auto")}</span>` : ""}
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn sm" id="lbZoomOut" ${lightboxZoomIdx === 0 ? "disabled" : ""}>−</button>
          <span class="mono" style="font-size:12px;min-width:44px;text-align:center">${pct}%</span>
          <button type="button" class="btn sm" id="lbZoomIn" ${lightboxZoomIdx === LIGHTBOX_SIZES.length - 1 ? "disabled" : ""}>+</button>
          <button type="button" class="btn sm" id="lbCopy">Copy</button>
          <button type="button" class="modal-close" id="lbClose">Close (Esc)</button>
        </div>
      </div>
      <div class="lightbox-doc" style="font-size:${fontSize}px">${highlight(doc)}</div>
    </div>
  </div>`;

  root.querySelector("#lbBackdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "lbBackdrop") closeLightbox();
  });
  root.querySelector("#lbClose")?.addEventListener("click", closeLightbox);
  root.querySelector("#lbZoomOut")?.addEventListener("click", () => {
    lightboxZoomIdx = Math.max(0, lightboxZoomIdx - 1);
    renderLightbox();
  });
  root.querySelector("#lbZoomIn")?.addEventListener("click", () => {
    lightboxZoomIdx = Math.min(LIGHTBOX_SIZES.length - 1, lightboxZoomIdx + 1);
    renderLightbox();
  });
  root.querySelector("#lbCopy")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(doc.text || "");
      toast("Copied full document text");
    } catch {
      toast("Clipboard unavailable");
    }
  });
}

/* ---------- Local Claims Triage Assistant ---------- */
function answerLocally(q) {
  const low = q.toLowerCase();
  const sorted = [...claims].sort((a, b) => b.risk - a.risk);
  const open = claims.filter((c) => !c.decision);
  const totalClaimed = claims.reduce((s, c) => s + (c.claimed || 0), 0);
  const totalUnsupported = claims.reduce((s, c) => s + Math.max(0, (c.claimed || 0) - (c.supported || 0)), 0);

  if (low.includes("current") || low.includes("this claim") || (current && low.includes((current.claim_number || "").toLowerCase()))) {
    if (!current) return "Open any claim in the console first and I'll summarize its findings and amounts.";
    const flagLines = current.flags.length
      ? current.flags.map((f) => `• [${f.severity.toUpperCase()}] ${f.check}: ${f.detail}`).join("\n")
      : "• No issues flagged — all automated checks passed.";
    return `${current.claim_number || current.id} (${current.claimant || "Unknown"}) — Risk ${current.risk}/100, status: ${current.status}.\nClaimed ${money(current.claimed)} vs supported ${money(current.supported)}.\n${flagLines}`;
  }
  if (low.includes("risk") || low.includes("highest") || low.includes("priority")) {
    return (
      `Top risk claims:\n` +
      sorted.slice(0, 3).map((c) => `• ${c.claim_number || c.id} (${c.claimant || "Unknown"}) — Risk ${c.risk}, ${c.flags.length} flag(s)`).join("\n")
    );
  }
  if (low.includes("exposure") || low.includes("amount") || low.includes("money") || low.includes("unsupported")) {
    return `Active book exposure (${claims.length} claims):\n• Total claimed: ${money(totalClaimed)}\n• Unsupported exposure: ${money(totalUnsupported)}\n• Open undecided claims: ${open.length}`;
  }
  if (low.includes("ocr") || low.includes("scan") || low.includes("pdf")) {
    const ocrCount = claims.reduce((s, c) => s + c.documents.filter((d) => d.ocr_used).length, 0);
    return `Document vision intake ready.\n${ocrCount} scanned document(s) verified in the active claims book.`;
  }
  if (low.includes("missing") || low.includes("incomplete")) {
    const inc = claims.filter((c) => c.flags.some((f) => f.check.toLowerCase().includes("missing")));
    if (!inc.length) return "No claims currently have missing-document flags.";
    return (
      `Claims with missing docs/fields:\n` +
      inc.map((c) => `• ${c.claim_number || c.id} (${c.claimant || "Unknown"}): ${c.flags.filter((f) => f.check.toLowerCase().includes("missing")).map((f) => f.check).join(", ")}`).join("\n")
    );
  }
  return `Queue summary (${claims.length} claims, ${open.length} open):\n• Highest risk: ${sorted[0]?.claim_number || "none"} (Risk ${sorted[0]?.risk ?? 0})\n• Unsupported exposure: ${money(totalUnsupported)}\nTry: "highest risk", "exposure", "missing docs", or "this claim".`;
}

function formatAiMsgHtml(text) {
  return esc(text).replace(
    /\[((?:C-\d{2}-\d{2}|REG-(?:UK|US)-\d{2}))([^\]]*)\]/g,
    (_m, cid, rest) =>
      `<button type="button" class="cite-pill-btn chat-cite-pill" data-chat-cite="${cid}" title="Sync [${cid}] to 3D Damage Studio">[${cid}${rest}] 3D ↗</button>`,
  );
}

function renderChatPanel() {
  const root = document.getElementById("chatRoot");
  if (!chatOpen) {
    root.innerHTML = "";
    return;
  }
  const activeClaimLabel = current ? `${current.claim_number || current.id} (${current.jurisdiction || "US"} · ${current.currency || "USD"})` : "ACTIVE CLAIMS BOOK";
  root.innerHTML = `
  <aside class="chat-panel vortex-agent-drawer" role="dialog" aria-label="VORTEX Eye Agent">
    <div class="chat-head">
      <div>
        <span class="mono" style="font-size:10px;letter-spacing:0.14em;color:rgba(255,255,255,0.60)">[VORTEX EYE AGENT · CITATION-LOCKED]</span>
        <strong style="margin-top:2px">VORTEX Eye Agent</strong>
        <small>${esc(activeClaimLabel)}</small>
      </div>
      <button type="button" class="modal-close" id="chatCloseBtn" style="padding:5px 11px;border-radius:999px">ESC ×</button>
    </div>
    <div class="chat-body" id="chatBody">
      ${chatMessages
        .map((m) => {
          if (m.role === "user") {
            return `<div class="msg-user">${esc(m.text)}</div>`;
          }
          const toolsHtml = (m.tools || []).length
            ? `<div class="agent-tool-strip">${m.tools.map((t) => `<span class="agent-tool-pill mono">${esc(t.label || t.tool)}</span>`).join("")}</div>`
            : "";
          const citesHtml = (m.citations || []).length
            ? `<div class="agent-cite-strip">${m.citations
                .map(
                  (c) =>
                    `<button type="button" class="cite-pill-btn chat-cite-pill" data-chat-cite="${esc(c.chunk_id)}" data-chat-zone="${esc(c.damage_zone?.zone || "")}" title="${esc(c.filename || "")}">[${esc(c.chunk_id)}] 3D ↗</button>`,
                )
                .join("")}</div>`
            : "";
          return `<div class="msg-ai">${toolsHtml}<div class="agent-msg-text">${formatAiMsgHtml(m.text || "")}</div>${citesHtml}</div>`;
        })
        .join("")}
    </div>
    <div class="chat-quick">
      <button type="button" class="chat-chip" data-ask="Audit this claim for ICOBS 8 gaps">Audit this claim for ICOBS 8 gaps</button>
      <button type="button" class="chat-chip" data-ask="Audit this claim for gaps">Audit this claim for gaps</button>
      <button type="button" class="chat-chip" data-ask="Draft Gap-Chase email">Draft Gap-Chase email</button>
    </div>
    <form class="chat-form" id="chatForm">
      <input class="chat-input" id="chatInput" placeholder="Ask VORTEX Eye Agent to audit reserves, rules, or 3D zones…">
      <button type="submit" class="chat-send">Run</button>
    </form>
  </aside>`;

  const body = root.querySelector("#chatBody");
  if (body) body.scrollTop = body.scrollHeight;

  root.querySelector("#chatCloseBtn")?.addEventListener("click", () => {
    chatOpen = false;
    renderChatPanel();
  });
  root.querySelectorAll("[data-chat-cite]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const z = btn.dataset.chatZone;
      syncCitationTo3D(btn.dataset.chatCite, current || claims[0], z ? { zone: z } : null);
    }),
  );
  root.querySelectorAll("[data-ask]").forEach((btn) =>
    btn.addEventListener("click", () => submitChat(btn.dataset.ask)),
  );
  root.querySelector("#chatForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = root.querySelector("#chatInput");
    const q = inp?.value.trim();
    if (!q) return;
    submitChat(q);
  });
}

async function submitChat(q) {
  chatMessages.push({ role: "user", text: q });
  const aiMsg = { role: "ai", text: "", tools: [], citations: [] };
  chatMessages.push(aiMsg);
  renderChatPanel();

  const targetClaimId = current ? current.id : (q.toLowerCase().includes("uk") || q.toLowerCase().includes("icobs") ? (claims.find((x) => x.jurisdiction === "UK")?.id || claims[0]?.id) : claims[0]?.id);

  try {
    const res = await fetch("/api/agent/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: q, claim_id: targetClaimId || null, top_k: 4 }),
    });
    if (!res.ok || !res.body) throw new Error("stream unavailable");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const blocks = buf.split("\n\n");
      buf = blocks.pop() || "";
      for (const blk of blocks) {
        const dataLine = blk.split("\n").find((ln) => ln.startsWith("data:"));
        if (!dataLine) continue;
        try {
          const ev = JSON.parse(dataLine.slice(5).trim());
          if (ev.type === "tool_call") {
            aiMsg.tools.push(ev);
          } else if (ev.type === "citation") {
            if (!aiMsg.citations.some((c) => c.chunk_id === ev.chunk_id)) {
              aiMsg.citations.push(ev);
            }
          } else if (ev.type === "ui_action" && ev.action === "focus_3d_zone") {
            syncCitationTo3D(ev.citation_id || "C-01-01", current || claims.find((x) => x.id === targetClaimId) || claims[0], {
              zone: ev.zone,
              lob: ev.lob,
              severity: ev.severity,
            });
          } else if (ev.type === "token") {
            aiMsg.text += ev.text || "";
          }
        } catch {}
      }
      renderChatPanel();
    }
    if (!aiMsg.text.trim()) {
      aiMsg.text = answerLocally(q);
      renderChatPanel();
    }
  } catch {
    aiMsg.text = answerLocally(q);
    renderChatPanel();
  }
}

function initMagneticButtons() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!window.matchMedia("(pointer: fine)").matches) return;
  document.querySelectorAll("[data-magnet]").forEach((el) => {
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      const dx = ((e.clientX - r.left) / r.width - 0.5) * 8;
      const dy = ((e.clientY - r.top) / r.height - 0.5) * 6;
      el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    });
    el.addEventListener("pointerleave", () => {
      el.style.transform = "";
    });
  });
}

function initInteractive3DPosters() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.querySelectorAll("[data-poster-3d]").forEach((card) => {
    const launch = () => {
      if (card.dataset.launchClaim) go("claim", card.dataset.launchClaim, true);
      else if (card.dataset.launchView) go(card.dataset.launchView, null, true);
    };
    card.addEventListener("click", launch);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        launch();
      }
    });

    if (reduced) return;
    const onMove = (e) => {
      if (e.pointerType === "touch") return;
      const r = card.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
      const ny = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
      const rx = (-ny * 12).toFixed(2);
      const ry = (nx * 14).toFixed(2);
      card.style.transform = `perspective(1100px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-4px)`;
      card.style.setProperty("--px", `${(-nx * 16).toFixed(1)}px`);
      card.style.setProperty("--py", `${(-ny * 14).toFixed(1)}px`);
      card.style.setProperty("--gx", `${((nx + 0.5) * 100).toFixed(1)}%`);
      card.style.setProperty("--gy", `${((ny + 0.5) * 100).toFixed(1)}%`);
      card.classList.add("tilting");
    };
    const onLeave = () => {
      card.style.transform = "";
      card.style.setProperty("--px", "0px");
      card.style.setProperty("--py", "0px");
      card.classList.remove("tilting");
    };
    card.addEventListener("pointermove", onMove);
    card.addEventListener("mousemove", onMove);
    card.addEventListener("pointerleave", onLeave);
    card.addEventListener("mouseleave", onLeave);
  });
}

/* ---------- 1-Click UK ICOBS 8 + 3D Demo Trigger & 4-Question Conversational Pilot Intake Agent ---------- */
async function triggerUkIcobsDemo() {
  try {
    let ukClaim = claims.find((x) => x.id === "uk-motor-claim");
    if (!ukClaim) {
      const res = await fetch("/api/sample-uk", { method: "POST" });
      if (res.ok) {
        ukClaim = upsertClaim(await res.json());
      }
    }
    if (ukClaim) {
      go("claim", ukClaim.id, true);
    }
    chatOpen = true;
    renderChatPanel();
    await submitChat("Audit this claim for ICOBS 8 gaps");
  } catch {
    toast("Could not launch UK ICOBS 8 demo");
  }
}

let pilotIntakeState = {
  step: 1,
  market: "US_TPA_MGA",
  monthly_volume: "300-1000",
  bottleneck: "Leakage & Subrogation Recovery",
  contact_email: "",
  result: null,
};

function openPilotIntakeModal() {
  cmdOpen = false;
  lightboxOpen = false;
  pilotIntakeState = {
    step: 1,
    market: "US_TPA_MGA",
    monthly_volume: "300-1000",
    bottleneck: "Leakage & Subrogation Recovery",
    contact_email: "",
    result: null,
  };
  renderPilotIntakeModal();
}

function renderPilotIntakeModal() {
  const root = document.getElementById("modalRoot");
  if (!root) return;
  const s = pilotIntakeState;

  const historyBubbles = [];
  historyBubbles.push(
    `<div class="pi-msg-ai"><b>VORTEX Pilot Intake Agent</b> · 4 questions to scope your 10-Claim Anonymized Proof Run ($0 / £0). Fixed published pricing; zero legal or coverage advice.</div>`,
  );
  if (s.step >= 2) {
    historyBubbles.push(
      `<div class="pi-msg-user">1. Market: ${s.market === "UK_COVERHOLDER_DCA" ? "UK Lloyd's Coverholder / DCA (£ GBP)" : "US TPA / MGA ($ USD)"}</div>`,
    );
  }
  if (s.step >= 3) {
    historyBubbles.push(`<div class="pi-msg-user">2. Monthly Volume: ${esc(s.monthly_volume)} claim packets/mo</div>`);
  }
  if (s.step >= 4) {
    historyBubbles.push(`<div class="pi-msg-user">3. Primary Bottleneck: ${esc(s.bottleneck)}</div>`);
  }

  let stepControls = "";
  if (s.step === 1) {
    stepControls = `
      <div class="pi-q-title mono">QUESTION 01 / 04 · SELECT OPERATING MARKET</div>
      <div class="pi-prompt">Are you operating as a US TPA / MGA ($ USD) or a UK Lloyd's Coverholder / DCA (£ GBP)?</div>
      <div class="pi-choices">
        <button type="button" class="pi-choice-btn" data-pi-market="US_TPA_MGA">US TPA / MGA ($ USD · NAIC / ACORD 1-2-3)</button>
        <button type="button" class="pi-choice-btn" data-pi-market="UK_COVERHOLDER_DCA">UK Coverholder / DCA (£ GBP · FCA ICOBS 8 / Lloyd's v5.2)</button>
      </div>`;
  } else if (s.step === 2) {
    stepControls = `
      <div class="pi-q-title mono">QUESTION 02 / 04 · MONTHLY PACKET VOLUME</div>
      <div class="pi-prompt">What is your rough monthly claim packet volume?</div>
      <div class="pi-choices">
        <button type="button" class="pi-choice-btn" data-pi-vol="100-300">100 – 300 packets / mo</button>
        <button type="button" class="pi-choice-btn" data-pi-vol="300-1000">300 – 1,000 packets / mo</button>
        <button type="button" class="pi-choice-btn" data-pi-vol="1000+">1,000+ packets / mo</button>
      </div>`;
  } else if (s.step === 3) {
    stepControls = `
      <div class="pi-q-title mono">QUESTION 03 / 04 · BIGGEST BOTTLENECK</div>
      <div class="pi-prompt">Which operational bottleneck hurts your desk adjusters most right now?</div>
      <div class="pi-choices">
        <button type="button" class="pi-choice-btn" data-pi-bot="Bordereaux v5.2 &amp; CMS Compliance">Bordereaux v5.2 / CMS Reconciliation</button>
        <button type="button" class="pi-choice-btn" data-pi-bot="Intake Speed (Scanned PDFs &amp; .eml)">Intake Speed (Scanned PDFs &amp; .eml)</button>
        <button type="button" class="pi-choice-btn" data-pi-bot="Leakage &amp; Subrogation Recovery">Leakage &amp; Subrogation Recovery</button>
      </div>`;
  } else if (s.step === 4) {
    stepControls = `
      <div class="pi-q-title mono">QUESTION 04 / 04 · LOCK YOUR 10-CLAIM PROOF SLOT</div>
      <div class="pi-prompt">Drop your work email (or preferred 10-minute audit slot) to lock your free 10-Claim Anonymized Proof Run:</div>
      <form id="piEmailForm" style="display:flex;gap:8px;margin-top:8px">
        <input id="piEmailInput" class="modal-input" type="text" placeholder="e.g. claims-director@firm.com · Thu 14:00" required>
        <button type="submit" class="btn primary">Lock Proof Slot →</button>
      </form>`;
  } else if (s.step === 5 && s.result) {
    stepControls = `
      <div class="pi-q-title mono">[PILOT BRIEF LOCKED · ${esc(s.result.lead?.id || "READY")}]</div>
      <pre class="pi-brief-box mono">${esc(s.result.brief || "")}</pre>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px">
        <button type="button" class="btn sm" id="piCopyBriefBtn">Copy Pilot Brief</button>
        <button type="button" class="btn sm primary" id="piOpenRoiBtn">Open Live Buyer ROI Ledger →</button>
      </div>`;
  }

  root.innerHTML = `
    <div class="modal-backdrop" id="piBackdrop" role="dialog" aria-modal="true" aria-label="Conversational Pilot Intake Agent">
      <div class="modal-card vana-cmd-modal">
        <div class="modal-head" style="justify-content:space-between">
          <div>
            <span class="mono" style="font-size:10px;letter-spacing:0.14em;color:rgba(255,255,255,0.60)">[CONVERSATIONAL PILOT INTAKE AGENT · 4 QUESTIONS]</span>
            <h3 style="margin:3px 0 0;font-family:var(--display);font-weight:300;letter-spacing:0.08em;text-transform:uppercase">SCOPE YOUR 10-CLAIM PROOF RUN</h3>
          </div>
          <button type="button" class="modal-close" id="piCloseBtn">ESC ×</button>
        </div>
        <div class="pi-chat-log">${historyBubbles.join("")}</div>
        <div class="pi-step-box">${stepControls}</div>
      </div>
    </div>`;

  root.querySelector("#piCloseBtn")?.addEventListener("click", () => (root.innerHTML = ""));
  root.querySelector("#piBackdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "piBackdrop") root.innerHTML = "";
  });
  root.querySelectorAll("[data-pi-market]").forEach((btn) =>
    btn.addEventListener("click", () => {
      pilotIntakeState.market = btn.dataset.piMarket;
      pilotIntakeState.step = 2;
      renderPilotIntakeModal();
    }),
  );
  root.querySelectorAll("[data-pi-vol]").forEach((btn) =>
    btn.addEventListener("click", () => {
      pilotIntakeState.monthly_volume = btn.dataset.piVol;
      pilotIntakeState.step = 3;
      renderPilotIntakeModal();
    }),
  );
  root.querySelectorAll("[data-pi-bot]").forEach((btn) =>
    btn.addEventListener("click", () => {
      pilotIntakeState.bottleneck = btn.dataset.piBot;
      pilotIntakeState.step = 4;
      renderPilotIntakeModal();
      setTimeout(() => document.getElementById("piEmailInput")?.focus(), 20);
    }),
  );
  root.querySelector("#piEmailForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const emailVal = document.getElementById("piEmailInput")?.value.trim();
    if (!emailVal) return;
    pilotIntakeState.contact_email = emailVal;
    try {
      const res = await fetch("/api/commercial/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          market: pilotIntakeState.market,
          monthly_volume: pilotIntakeState.monthly_volume,
          bottleneck: pilotIntakeState.bottleneck,
          contact_email: pilotIntakeState.contact_email,
        }),
      });
      if (!res.ok) throw new Error("intake failed");
      pilotIntakeState.result = await res.json();
      pilotIntakeState.step = 5;
      renderPilotIntakeModal();
      toast(`Pilot slot locked: ${pilotIntakeState.result.lead?.id}`);
    } catch {
      toast("Could not save pilot intake");
    }
  });
  root.querySelector("#piCopyBriefBtn")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pilotIntakeState.result?.brief || "");
      toast("Copied Pilot Brief to clipboard");
    } catch {
      toast("Clipboard unavailable");
    }
  });
  root.querySelector("#piOpenRoiBtn")?.addEventListener("click", () => {
    roiState.jurisdiction = pilotIntakeState.market === "UK_COVERHOLDER_DCA" ? "UK" : "US";
    root.innerHTML = "";
    go("roi", null, true);
  });
}

/* ---------- Bootstrap ---------- */
async function load() {
  corridorApi = initCorridorCanvas(document.getElementById("corridorCanvas"));
  initCursorGlow(document.getElementById("cursorGlow"));
  initScrollEngine();
  initMagneticButtons();
  initInteractive3DPosters();

  // Top nav & workspace tab clicks
  document.querySelectorAll("[data-view]").forEach((btn) =>
    btn.addEventListener("click", () => {
      go(btn.dataset.view, null, btn.dataset.scroll === "1");
    }),
  );

  // Hero CTAs & Dual-Agent Triggers
  document.getElementById("heroOpenQueue")?.addEventListener("click", () => go("queue", null, true));
  document.getElementById("heroNewClaim")?.addEventListener("click", () => go("upload", null, true));
  document.getElementById("heroUkDemoBtn")?.addEventListener("click", triggerUkIcobsDemo);
  document.getElementById("heroPilotIntakeBtn")?.addEventListener("click", openPilotIntakeModal);
  document.getElementById("dockPilotBtn")?.addEventListener("click", openPilotIntakeModal);

  // Floating minimal command bar
  document.getElementById("dockSearchBtn")?.addEventListener("click", openCmdModal);
  document.getElementById("dockAssistBtn")?.addEventListener("click", () => {
    chatOpen = !chatOpen;
    renderChatPanel();
  });
  document.getElementById("mqAgentBtn")?.addEventListener("click", () => {
    chatOpen = !chatOpen;
    renderChatPanel();
  });
  document.getElementById("dockMotionBtn")?.addEventListener("click", (e) => {
    motionPaused = !motionPaused;
    document.body.classList.toggle("motion-off", motionPaused);
    document.body.setAttribute("data-motion", motionPaused ? "off" : "on");
    corridorApi?.setPaused(motionPaused);
    eyeFlowApi?.setPaused(motionPaused);
    window.dispatchEvent(new CustomEvent("vortex:motion-toggle", { detail: { paused: motionPaused } }));
    e.currentTarget.innerHTML = motionPaused ? "3D <b>OFF</b>" : "3D <b>ON</b>";
  });
  document.getElementById("dockUploadBtn")?.addEventListener("click", () => go("upload", null, true));

  // Global keyboard shortcuts (Cmd/Ctrl+K Command Palette + J/K Queue Navigation)
  let queueCursorIdx = -1;
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (cmdOpen) closeCmdModal();
      else openCmdModal();
      return;
    }
    if (e.key === "Escape") {
      if (cmdOpen) closeCmdModal();
      else if (lightboxOpen) closeLightbox();
      else if (chatOpen) {
        chatOpen = false;
        renderChatPanel();
      }
      return;
    }
    const tag = (e.target?.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable || cmdOpen || lightboxOpen) {
      return;
    }
    if (currentView === "queue" && (e.key === "j" || e.key === "k" || e.key === "J" || e.key === "K")) {
      const rows = Array.from(document.querySelectorAll("#rows tr[data-claim-id]"));
      if (!rows.length) return;
      e.preventDefault();
      if (e.key.toLowerCase() === "j") {
        queueCursorIdx = Math.min(rows.length - 1, queueCursorIdx + 1);
      } else {
        queueCursorIdx = Math.max(0, queueCursorIdx <= 0 ? 0 : queueCursorIdx - 1);
      }
      rows.forEach((r, idx) => r.classList.toggle("kbd-focus", idx === queueCursorIdx));
      const targetRow = rows[queueCursorIdx];
      if (targetRow) {
        targetRow.focus();
        targetRow.scrollIntoView({ behavior: motionPaused ? "auto" : "smooth", block: "nearest" });
      }
    }
  });

  // Load real SQLite claims, carrier rulebooks & system status
  const [claimsRes, profilesRes, statusRes] = await Promise.all([
    fetch("/api/claims"),
    fetch("/api/profiles").catch(() => null),
    fetch("/api/status").catch(() => null),
  ]);
  claims = await claimsRes.json();
  if (profilesRes && profilesRes.ok) profiles = await profilesRes.json();

  if (statusRes && statusRes.ok) {
    sysStatus = await statusRes.json();
  }

  updateCountsAndStory();
  startHeroAutoCycle();
  go("queue");
}

load();
