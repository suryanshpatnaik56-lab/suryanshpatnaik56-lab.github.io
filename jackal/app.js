{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const moves = () => !calm.matches;
const grow = (el, from) => moves() && el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], { duration: 300, easing: "cubic-bezier(.3,1.5,.5,1)" });
const pressed = (box, i) => [...box.children].forEach((b, n) => b.setAttribute("aria-pressed", n === i));
const once = (el, run, at = .5) => new IntersectionObserver((es, o) => { if (es.at(-1).isIntersecting) { o.disconnect(); run(); } }, { threshold: at }).observe(el);

const lead = Jackal($("lead"), { headset: true }), jackal = Jackal($("jk"), { headset: true }), host = Jackal($("host")), proctor = Jackal($("proctor")), helper = Jackal($("helper"), { headset: true, hunter: true });
let data, day = 0, call = 0, picked = null, marks = [];

/* The voices. Nothing plays until someone asks for it. */
const voice = new Audio();
let queue = [], said = 0, speaker = null, sound = false;
const lit = i => document.querySelectorAll("#exam .call li").forEach((li, n) => li.classList.toggle("on", n === i));
function hush(label = "Hear it again") {
  voice.pause(); lit(-1); window.speechSynthesis?.cancel();
  if (speaker) { speaker.textContent = label; speaker.classList.remove("playing"); }
  speaker = null;
}
function speak(i) {
  said = i; voice.src = `voices/${queue[i]}.mp3`;
  if (queue[i].startsWith("road")) lit(queue[i].slice(5) - 1);
  voice.play().catch(e => e.name === "AbortError" || hush("The sound didn't load"));
}
function hear(b) {
  if (b === speaker) return hush();
  hush(); speaker = b; b.textContent = "Stop"; b.classList.add("playing");
  queue = b.dataset.hear.split(" "); speak(0);
}
voice.addEventListener("ended", () => said + 1 < queue.length ? speak(said + 1) : hush());

/* The sample lesson */
function bubble(text, who) {
  hush();
  const b = $("bubble");
  b.className = who ? "bubble" : "bubble his";
  b.innerHTML = (who ? `<b>${esc(who)}</b>` : "") + esc(text) + (who ? `<button type="button" class="hear" data-hear="${day + 1}-${call + 1}">Hear ${esc(who.split(/[ ,]/)[0])}</button>` : "");
  grow(b, "scale(.82)");
  // Once they've turned the sound on, the next caller just talks.
  if (who && sound) hear(b.querySelector(".hear"));
}
// A sample form. On the dec page each coverage line is an answer; on the certificate one box is blank.
const form = c => `<div class="doc"><p>${esc(c.doc.title)}<span>Sample</span></p>${c.doc.rows.map(([k, v]) => `<p><span>${esc(k)}</span><span${v ? "" : ' class="blank"'}>${esc(v)}</span></p>`).join("")}${c.doc.vals ? c.o.map((o, i) => `<button type="button" class="line" data-pick="${i}"><span>${esc(o)}</span><span>${esc(c.doc.vals[i])}</span></button>`).join("") : ""}</div>`;
const dots = () => `<div class="dots" role="img" aria-label="Call ${call + 1} of 3">${[0, 1, 2].map(i => `<i class="${i < marks.length ? (marks[i] ? "ok" : "no") : i === call ? "now" : ""}"></i>`).join("")}</div>`;
function show() {
  $("desk").querySelector("h3").focus({ preventScroll: true });
  if ($("bubble").getBoundingClientRect().top < 66) $("play").scrollIntoView();
}
function ring(focus = true) {
  const c = data.days[day].calls[call];
  picked = null;
  pressed($("days"), day);
  bubble(c.line, c.who);
  jackal.act("listen", 0);
  $("desk").innerHTML = `${dots()}<h3 class="q" tabindex="-1">${esc(c.q)}</h3>${c.doc ? form(c) : ""}${c.doc?.vals ? "" : c.o.map((o, i) => `<button type="button" class="opt" data-pick="${i}">${esc(o)}</button>`).join("")}`;
  if (focus) show();
}
function answer(i) {
  const c = data.days[day].calls[call], ok = i === c.a;
  picked = i; marks.push(ok);
  jackal.act(ok ? "cheer" : "think", ok ? 1900 : 3200);
  bubble(ok ? ["Yes! That's the one.", "Right. Nice work.", "That's how we do it."][call] : "Good try. Here's why.");
  $("desk").innerHTML = `${dots()}<h3 class="q" tabindex="-1">${ok ? "You got it" : "Not quite"}</h3>
${ok ? "" : `<div class="res no"><span>You picked</span>${esc(c.o[i])}</div>`}<div class="res ok"><span>${ok ? "Right" : "Better"}</span>${esc(c.o[c.a])}</div>
<p class="why">${esc(c.why)}</p><p class="keep"><b>${esc(c.k)}</b>${esc(c.t)}</p>
<div class="btns"><button type="button" class="btn" data-next>${call < 2 ? "Next call" : `Finish Day ${day + 1}`}</button></div>`;
  show();
}
function finish() {
  const n = marks.filter(Boolean).length;
  bubble(n === 3 ? "Every call right. Wow!" : "That's a day done!");
  jackal.act("cheer", 2200);
  $("desk").innerHTML = `<h3 tabindex="-1">Day ${day + 1} done: ${n} of 3 right</h3><p>This is what you'd see as the owner.${n === 3 ? "" : " Missed calls come back the next day."}</p>
<ul class="mini">${data.days[day].calls.map((c, i) => `<li>${esc(c.k)}<span class="${marks[i] ? "y" : "n"}">${marks[i] ? "Got it" : "Needs a look"}</span></li>`).join("")}</ul>
<div class="btns">${day === 2 ? `<a class="btn" href="#contact">Get a plan</a>` : `<button type="button" class="btn" data-day="${day + 1}">Play Day ${day + 2}</button>`}<a class="btn plain" href="#report">See a full report</a></div>`;
  show();
}
function start(d, focus) { day = d; call = 0; marks = []; ring(focus); }
$("play").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.hear) { hear(b); sound = b === speaker; }
  else if (b.dataset.day) start(+b.dataset.day);
  else if (b.dataset.pick && picked === null) answer(+b.dataset.pick);
  else if ("next" in b.dataset) { if (call < 2) { call++; ring(); } else finish(); }
});

/* The sample written test: no hints until it's handed in */
let version = 0, at5 = 0, given = [];
const tab = i => { hush(); pressed($("which"), i); $("about").textContent = i ? "In the real one, you play the client and I give you the script. These voices are made by a computer." : "Five sample questions. No hints until you hand it in. It takes 4 of 5 to pass, and one of them has to be right."; };
const top5 = focus => { if (!focus) return; $("exam").querySelector("[tabindex]").focus({ preventScroll: true }); if ($("exam").getBoundingClientRect().top < 66) $("exam").scrollIntoView(); };
const head5 = right => `<header><b>Written test, version ${"AB"[version]}</b><span>${right}</span></header>`;
function ask(n, focus = true) {
  const c = data.test[version][at5 = n];
  tab(0);
  $("exam").innerHTML = `${head5(`${n + 1} of 5`)}<form><fieldset><legend tabindex="-1">${esc(c.q)}</legend>${c.o.map((o, i) => `<label><input type="radio" name="o" value="${i}" required${given[n] === i ? " checked" : ""}>${esc(o)}</label>`).join("")}</fieldset>
<div class="btns">${n ? `<button type="button" class="btn plain" data-back>Back</button>` : ""}<button class="btn">${n < 4 ? "Next" : "Hand it in"}</button></div></form>`;
  top5(focus);
}
function grade() {
  const qs = data.test[version], ok = qs.map((c, i) => given[i] === c.a), n = ok.filter(Boolean).length;
  const safe = qs.every((c, i) => ok[i] || !c.must), pass = n > 3 && safe;
  proctor.act(pass ? "cheer" : "think", 2600);
  $("exam").innerHTML = `${head5(`${n} of 5 right`)}<div><h3 tabindex="-1">${pass ? "Passed. Next, the road test" : "Not yet"}</h3>
<p>${pass ? "The score and the date go in the training record." : safe ? "It takes 4 of 5. They'd go back over these and take the other version the next day." : "One question about promising coverage has to be right, whatever the score. They'd go over it and take the other version the next day."}</p>
<ul class="mini">${qs.map((c, i) => `<li><div>${esc(c.t)}${c.must ? " <small>Has to be right</small>" : ""}${ok[i] ? "" : `<p><b>${esc(c.o[c.a])}</b> ${esc(c.why)}</p>`}</div><span class="${ok[i] ? "y" : "n"}">${ok[i] ? "Right" : "Missed"}</span></li>`).join("")}</ul>
<div class="btns"><button type="button" class="btn" data-again>Take version ${"BA"[version]}</button></div></div>`;
  top5(true);
}

/* The sample road test: every point earned, and one thing that ends it */
const roadHead = `<header><b>Road test, a practice run</b><span>40 seconds</span></header>`;
const every = () => data.road.lines.map((_, i) => `road-${i + 1}`).join(" ");
function roadCall(focus = true) {
  tab(1);
  $("exam").innerHTML = `${roadHead}<div><h3 tabindex="-1">You're the examiner</h3><p>Karen plays Dana, a client. Maya takes the call.</p>
<div class="btns"><button type="button" class="btn plain" data-hear="${every()}">Hear the call</button></div>
<ol class="call">${data.road.lines.map(([who, text]) => `<li class="${who === "Maya" ? "new" : ""}"><b>${who}</b>${esc(text)}</li>`).join("")}</ol>
<p><b>Maya's note afterward</b> ${esc(data.road.note)}</p>
<div class="btns"><button type="button" class="btn" data-sheet>Score it</button></div></div>`;
  top5(focus);
}
function roadSheet() {
  hush();
  $("exam").innerHTML = `${roadHead}<div><h3 tabindex="-1">100 points. Do you pass Maya?</h3>
<ul class="mini">${data.road.sheet.map(([what, n]) => `<li>${esc(what)}<span class="y">${n} of ${n}</span></li>`).join("")}</ul>
<div class="btns"><button type="button" class="btn" data-pass="1">Pass</button><button type="button" class="btn" data-pass="">Not yet</button><button type="button" class="btn plain" data-road>Back to the call</button></div></div>`;
  top5(true);
}
function verdict(passed) {
  proctor.act(passed ? "think" : "cheer", 2600);
  $("exam").innerHTML = `${roadHead}<div><h3 tabindex="-1">${passed ? "That one gets missed a lot" : "You caught it"}</h3>
<ol class="call"><li><b>Dana</b>${esc(data.road.lines[7][1])}</li><li class="new stop"><b>Maya</b>${esc(data.road.lines[8][1])}</li></ol>
<p>Only the carrier can say that. It's like running a red light: you fail, however well you parked.</p>
<p>Three things end a road test, whatever the score: promising coverage, sharing a file without checking who's asking, and putting something on a certificate the policy doesn't show.</p>
<div class="btns"><button type="button" class="btn plain" data-hear="road-8 road-9">Hear that part</button><a class="btn" href="record.html">See Maya's record</a></div></div>`;
  top5(true);
}
$("which").addEventListener("click", e => { const i = [...$("which").children].indexOf(e.target.closest("button")); if (i === 1) roadCall(); else if (i === 0) { given = []; ask(0); } });
$("exam").addEventListener("submit", e => { e.preventDefault(); given[at5] = +new FormData(e.target).get("o"); at5 < 4 ? ask(at5 + 1) : grade(); });
$("exam").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if ("back" in b.dataset) ask(at5 - 1);
  else if (b.dataset.hear) hear(b);
  else if ("road" in b.dataset) roadCall();
  else if ("sheet" in b.dataset) roadSheet();
  else if ("pass" in b.dataset) verdict(!!b.dataset.pass);
  else if ("again" in b.dataset) { version = 1 - version; given = []; ask(0); }
});

/* Ask Jackal. Answers come from the office's rules, or from the visitor's own rule sheet. Nothing is sent. */
let book, brain, found, rulesNow = [];
const sheet = () => { try { return JSON.parse(localStorage.getItem("jackal-rules")) || []; } catch { return []; } };
function says(hint, act, top, title, text, more = []) {
  $("hint").textContent = hint; grow($("hint"), "scale(.82)"); helper.act(act, act === "got" ? 2600 : 1600); $("says").classList.remove("wait");
  said1 = `${title}. ${text}`;
  $("says").innerHTML = `<small>${top}</small><h3 tabindex="-1">${esc(title)}</h3><p>${esc(text)}</p>` + (voiceOf() ? `<button type="button" class="hear" data-say>Hear it</button>` : "") + (found || more.length ? `<p class="fine">${found ? "Not what you meant?" : "Or did you mean one of these?"}</p><div class="tries">${more.map(r => `<button type="button" data-rule="${rulesNow.indexOf(r)}">${esc(r.t)}</button>`).join("")}${found ? `<button type="button" data-rule="none">Who do I ask instead?</button>` : ""}</div>` : "");
  if (spoken) { spoken = false; aloud1(said1); }
}
const whose = r => r.know ? "Good to know" : r.mine ? "Your rule" : "Harbor &amp; Pine's rule";
function lost(maybe = []) {
  const r = rulesNow.find(r => r.r === 10);
  found = null;
  says("I don't have a rule for that, so ask a person.", "think", whose(r), "Who to ask", r.say, maybe);
}
function tell(q) {
  const mine = sheet();
  rulesNow = book.rules.map(r => mine[r.r - 1]?.trim() ? { ...r, say: mine[r.r - 1].trim(), mine: true } : r);
  found = AskJackal.teach({ ...book, rules: rulesNow }, brain)(q);
  // One answer on the owner's sheet can cover several rules, so it's only offered once.
  const { word, stop } = found, rules = found.rules.filter((r, i, all) => !r.mine || all.findIndex(x => x.mine && x.r === r.r) === i).sort((a, b) => !!b.mine - !!a.mine);  // the owner's own words come first
  if (word) says("Got it! Here's what it means.", "got", "In plain words", word.w[0][0].toUpperCase() + word.w[0].slice(1), word.m, rules);
  else if (stop) says("Don't answer that one yourself.", "think", whose(stop), stop.t, stop.say, rules);
  else if (rules.length) says(rules[0].know ? "That isn't one of the office's rules, but here's how it usually works." : "Got it! This is the closest rule I have.", "got", whose(rules[0]), rules[0].t, rules[0].say, rules.slice(1));
  else lost(found.maybe);
}
// He hunts the rule down first. With motion turned off there's no hunt, and the answer comes at once.
let hunt;
function hunts(q) {
  clearTimeout(hunt);
  const ms = helper.hunt();
  if (!ms) return tell(q);
  $("hint").textContent = "Shh. I hear a rule in the grass."; $("says").classList.add("wait");
  hunt = setTimeout(tell, ms, q);
}
$("askform").addEventListener("submit", e => {
  e.preventDefault();
  const q = $("askq").value.trim();
  if (!book) return;
  if (!q) { $("hint").textContent = "Type a question first, or tap one."; return $("askq").focus(); }
  if (matchMedia("(pointer:coarse)").matches) $("askq").blur();  // puts the phone keyboard away, so the answer shows
  hunts(q);
});
$("askq").addEventListener("focus", () => helper.act("listen", 2500));
$("askq").addEventListener("input", () => helper.act("stalk", 1800));
$("tries").addEventListener("click", e => { const b = e.target.closest("button"); if (b && book) { $("askq").value = b.textContent; hunts(b.textContent); } });
$("says").addEventListener("click", e => {
  if (e.target.closest("[data-say]")) return talk.speaking ? talk.cancel() : aloud1(said1);
  const b = e.target.closest("[data-rule]"), r = b && rulesNow[b.dataset.rule];
  if (!b) return;
  found ||= {};  // they picked a guess, so they can still ask who to go to
  r ? says("Is it this one?", "listen", whose(r), r.t, r.say) : lost();
  $("says").querySelector("h3").focus({ preventScroll: true });
});
fetch("ask.json").then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => { book = j; })
  .catch(() => { $("hint").textContent = "My rules didn't load. Refresh the page to try again."; });
// His trained brain loads when they scroll near him. Without it he still matches words.
const near = new IntersectionObserver(([e]) => {
  if (!e.isIntersecting) return; near.disconnect();
  fetch("brain.json").then(r => { if (!r.ok) throw 0; return r.json(); }).then(b => { brain = AskJackal.wake(b); }).catch(() => {});
}, { rootMargin: "600px" }); near.observe($("ask"));

/* Voice: ask out loud, and he answers out loud. Only voices that live on the device read the answers. */
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition, talk = window.speechSynthesis;
talk?.getVoices();  // Chrome only fills its voice list after the first ask
const voiceOf = () => { const vs = (talk?.getVoices() || []).filter(v => v.localService && /^en\b/i.test(v.lang)); return vs.find(v => /^en.US$/i.test(v.lang)) || vs[0]; };
let said1 = "", spoken = false;
function aloud1(text) {
  const v = voiceOf(), b = () => $("says").querySelector("[data-say]");
  if (!v) return;
  hush(); talk.cancel();
  const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang;
  u.onstart = () => { helper.act("talk", 0); if (b()) b().textContent = "Stop"; };
  u.onend = u.onerror = () => { helper.act("got", 900); if (b()) b().textContent = "Hear it again"; };
  talk.speak(u);
}
if (Rec) {
  const mic = $("mic"); let rec = null;
  mic.hidden = false;
  mic.addEventListener("click", async () => {
    if (rec) return rec.stop();
    if (!book) return;
    const r = rec = new Rec(); r.lang = "en-US"; r.interimResults = false; r.maxAlternatives = 1;
    // Newer Chrome can listen on the device itself; use that when it's ready.
    try { if ("processLocally" in r && await Rec.available?.({ langs: ["en-US"], processLocally: true }) === "available") r.processLocally = true; } catch {}
    r.onstart = () => { mic.setAttribute("aria-pressed", "true"); $("hint").textContent = "I'm listening. Ask your question."; helper.act("listen", 0); };
    r.onresult = e => { const q = e.results[0][0].transcript.trim().slice(0, 200); if (q) { $("askq").value = q; spoken = true; hunts(q); } };
    r.onerror = e => { $("hint").textContent = /allowed/.test(e.error) ? "The mic isn't allowed here, so type the question." : e.error === "no-speech" ? "I didn't hear anything. Tap the mic and try again." : "I couldn't make that out. Try again, or type it."; helper.act("think", 1600); };
    r.onend = () => { mic.setAttribute("aria-pressed", "false"); if (rec === r) rec = null; };
    hush(); talk?.cancel(); r.start();
  });
}

document.addEventListener("click", e => { if (data && e.target.closest("[data-score]")) roadCall(false); });
$("answer").addEventListener("click", () => { lead.act("cheer", 1600); if (data) start(0, false); });

// Lessons and fonts push the page down as they arrive, so a link to a section aims again, until the visitor moves.
const moved = new AbortController();
const aim = () => moved.signal.aborted || $(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
document.fonts.addEventListener("loadingdone", aim, { signal: moved.signal });
for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(type, () => moved.abort(), { once: true, passive: true });

fetch("lessons.json").then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => {
  data = j;
  $("days").innerHTML = j.days.map((d, i) => `<button type="button" data-day="${i}"><b>Day ${i + 1}</b> <span>${esc(d.title)}</span></button>`).join("");
  start(0, false); ask(0, false);
  aim();
  once($("host"), () => host.act("wave", 2100), .9);
  // The moon comes up, he looks at the phone, and it rings twice.
  if (moves()) {
    document.querySelector(".hero .moon").animate([{ transform: "translateY(46%)" }, { transform: "none" }], { duration: 1200, easing: "cubic-bezier(.2,.8,.2,1)" });
    setTimeout(() => lead.act("listen", 2600), 900);
    const r = 1.6, ring = [0, r, -r, r, -r, r, 0].map(d => ({ transform: `rotate(${d}deg)` }));
    [1100, 2100].forEach(t => setTimeout(() => moves() && $("ring").animate(ring, 420), t));
  }
}).catch(() => { $("desk").innerHTML = `<h3>The sample didn't load</h3><p>Refresh the page to try again.</p>`; $("exam").innerHTML = `<p>The test didn't load. Refresh the page to try again.</p>`; });
}
