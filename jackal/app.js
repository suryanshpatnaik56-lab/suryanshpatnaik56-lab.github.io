{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const moves = () => !calm.matches && $("pause").getAttribute("aria-pressed") === "false";
const grow = (el, from) => moves() && el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], { duration: 300, easing: "cubic-bezier(.3,1.5,.5,1)" });
const pressed = (box, i) => [...box.children].forEach((b, n) => b.setAttribute("aria-pressed", n === i));
const once = (el, run, at = .5) => new IntersectionObserver((es, o) => { if (es.at(-1).isIntersecting) { o.disconnect(); run(); } }, { threshold: at }).observe(el);

const lead = Jackal($("lead"), { headset: true }), jackal = Jackal($("jk"), { headset: true }), walker = Jackal($("walker")), host = Jackal($("host")), proctor = Jackal($("proctor"));
let data, day = 0, call = 0, picked = null, marks = [];

/* The sample lesson */
function bubble(text, who) {
  const b = $("bubble");
  b.className = who ? "bubble" : "bubble his";
  b.innerHTML = (who ? `<b>${esc(who)}</b>` : "") + esc(text);
  grow(b, "scale(.82)");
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
  if (b.dataset.day) start(+b.dataset.day);
  else if (b.dataset.pick && picked === null) answer(+b.dataset.pick);
  else if ("next" in b.dataset) { if (call < 2) { call++; ring(); } else finish(); }
});

/* The two weeks: he hops to the day you point at */
let at = 0, touched = false;
const spot = i => {
  const b = $("week").children[i], w = $("walker");
  return [0, b.offsetTop + b.offsetHeight - w.offsetHeight + 4];
};
const place = () => { const [x, y] = spot(at); $("walker").style.transform = `translate(${x}px,${y}px)`; };
function plan(i) {
  const [, y0] = spot(at), [, y] = spot(i);
  if (i === at && i) return;
  const hop = i !== at;
  at = i; place();
  [...$("week").children].forEach((b, n) => { b.classList.toggle("on", n === i); b.classList.toggle("done", n < i); });
  if (hop && moves()) {
    walker.look(.7, Math.sign(y - y0));
    $("walker").animate([
      { transform: `translate(0,${y0}px) scale(1.08,.88)`, easing: "cubic-bezier(.2,.6,.4,1)" },
      { transform: `translate(14px,${Math.min(y0, y) - 34}px) scale(.95,1.06)`, offset: .48, easing: "cubic-bezier(.6,0,.8,.4)" },
      { transform: `translate(0,${y}px) scale(1.1,.86)`, offset: .84, easing: "ease-out" },
      { transform: `translate(0,${y}px)` }], { duration: 500 }).onfinish = () => walker.look(0, 0);
  }
}

/* The sample written test: no hints until it's handed in */
let version = 0, at5 = 0, given = [];
const top5 = focus => { if (!focus) return; $("exam").querySelector("[tabindex]").focus({ preventScroll: true }); if ($("exam").getBoundingClientRect().top < 66) $("exam").scrollIntoView(); };
const head5 = right => `<header><b>Written test, version ${"AB"[version]}</b><span>${right}</span></header>`;
function ask(n, focus = true) {
  const c = data.test[version][at5 = n];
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
$("exam").addEventListener("submit", e => { e.preventDefault(); given[at5] = +new FormData(e.target).get("o"); at5 < 4 ? ask(at5 + 1) : grade(); });
$("exam").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if ("back" in b.dataset) ask(at5 - 1);
  else if ("again" in b.dataset) { version = 1 - version; given = []; ask(0); }
});

document.addEventListener("click", e => { const a = e.target.closest("[data-play]"); if (a) start(+a.dataset.play, false); });
$("answer").addEventListener("click", () => { lead.act("cheer", 1600); if (data) start(0, false); });

$("pause").addEventListener("click", e => {
  const on = e.currentTarget.getAttribute("aria-pressed") === "false";
  e.currentTarget.setAttribute("aria-pressed", on);
  Jackal.pause(on);
});

fetch("lessons.json").then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => {
  data = j;
  $("days").innerHTML = j.days.map((d, i) => `<button type="button" data-day="${i}"><b>Day ${i + 1}</b> <span>${esc(d.title)}</span></button>`).join("");
  $("week").innerHTML = j.plan.map((p, i) => `<li${i < 3 ? ' class="play3"' : ""}><small>Day ${i + 1}</small><b>${esc(p.t)}</b>${i < 3 ? `<a href="#play" data-play="${i}" aria-label="Play Day ${i + 1}">Play it</a>` : "<i></i>"}<span>${esc(p.y)}</span></li>`).join("");
  for (const type of ["pointerover", "click"]) $("week").addEventListener(type, e => { const li = e.target.closest("li"); if (li) { touched = true; plan([...$("week").children].indexOf(li)); } });
  new ResizeObserver(place).observe($("cal"));
  start(0, false); plan(0); ask(0, false);
  // He walks the first three days once, then waits for you.
  once($("week"), () => [1, 2].forEach(i => setTimeout(() => touched || !moves() || plan(i), i * 950)), .4);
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
