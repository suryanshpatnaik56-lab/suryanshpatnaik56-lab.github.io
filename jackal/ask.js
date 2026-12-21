/* Ask Jackal: finds the office's own rule for a question, or a general fact marked "know". He reads back what's in ask.json and never makes an answer up. */
{
const SKIP = new Set("a an and any are as at be been but by can company companies could did do does doing for from get give got had has have he her here him his how i if im in insurance information is it its just know like me my need needs of on or our out own please question questions say she should so some something tell than that the their them then there they theyre thing this to up us want wants was we were what whats when where which who why will with would you your".split(" "));
const trim = w => { w = w.replace(/ies$/, "y").replace(/([^s])s$/, "$1"); const t = w.replace(/(ing|ed|e)$/, ""); return t.length > 3 ? t : w; };
// "Is it covered?" in any wording. Only a licensed person answers that one, whatever else matches.
const COVERED = /\b(is|are|am|was|were|be|it's|its|they're|he's|she's|not|fully|still)\b[^?.]*\bcovered\b|\b(do|does|will|would|did|could|should|is)\b[^?.]*\b(cover|covers|include|includes|pay for|pays for|be paid|get paid)\b|\b(have|has|got|enough|right|full) coverage\b|\b(what|which|how much|kind of|type of)\b[^?.]*\bcoverages?\b[^?.]*\b(need|should|have|include|required)\b|\b(how much|what|which|what kind of|what type of)\b[^?.]*\binsurance\b[^?.]*\b(need|should|required|requirements?)\b|\b(need|require)\b[^?.]*\binsurance\b|\b(full coverage|comprehensive|collision|gap insurance|liability insurance|no[- ]fault)\b/i;

// "Should I buy it?" and "which is better?" are advice, which takes a license too.
const KIND = "(?:insurance|coverages?|covered|polic(?:y|ies)|umbrella|flood|earthquake|collision|comprehensive|liability|deductibles?|limits?|motorist|term life|whole life)";
const ADVICE = new RegExp(`\\bshould (?:i|we|he|she|they)\\b[^?.]*\\b(?:get|buy|have|add|carry) (?:one|it)\\b|\\b(?:should|do|does|must|am|is|would|why|when|how)\\b[^?.]*\\b(?:buy|purchase|choose|carry|need|required|supposed|worth|sense|enough|recommend|invest|opt|drop|skip|minimum|wisest)\\b[^?.]*\\b${KIND}\\b|\\b${KIND}\\b[^?.]*\\b(?:worth it|make sense|good idea|enough|better|necessary|needed)\\b|\\bshould\\b[^?.]*\\b(?:have|get|keep|take)\\b[^?.]*\\b${KIND}\\b|\\b${KIND}\\b[^?.]*\\b(?:vs\\.?|versus)\\b[^?.]*\\b${KIND}\\b|\\b(?:important|things|factors)\\b[^?.]*\\b(?:buying|purchasing|choosing)\\b|\\bdifference between\\b[^?.]*\\b${KIND}\\b`, "i");

// Asking the price, when a payment lands, or how to get something done isn't asking what's covered or what to buy.
const CHORE = /^(?!.*\b(?:should|enough|cover|covers|covered|recommend|worth|better|best|need(?! to do))\b).*(?:\bhow much (?:does|do|is|would|will)\b(?!.*\bpay\b)|\bwhen will\b.*\bclaim\b|\bdo i have to pay for\b.*\bquote\b|\bhow (?:do|can|would) (?:i|we|you|they|he|she)\b.*\b(?:pay|payment|change|cancel|file|report|update|apply|print|quote|certificate|copy)\b|\bneed to do to\b)/i;

// Who's to blame and what the law says: for a lawyer, not us.
const LAW = /\b(?:sue|sues|sued|suing|lawsuit|illegal|legally|statutes?|liable|negligent|small claims|is it (?:legal|against the law))\b|\bwho(?:'s| is|se)\b[^?.]*\b(?:at fault|responsible|to blame|fault)\b/i;

// Kinds of insurance a home, auto and small-business office doesn't write.
const OTHER = /\b(?:life|health|dental|vision|medical|disability|travel|trip|pet|wedding|funeral|long.term care|unemployment)\b(?: \w+)? (?:insurance|polic(?:y|ies)|insurer|coverage)\b|\b(?:medicare|medicaid|annuit(?:y|ies)|cobra|hsa)\b/i;

// Jackal's small brain, trained by train/train.py. It knows more ways of asking than the word list does.
// Question in, a chance for each rule out. The word and letter patterns must match marks() in train.py.
function think(b) {
  const e = Int8Array.from(atob(b.e), c => c.charCodeAt(0));
  const at = s => { let h = 2166136261; for (const c of new TextEncoder().encode(s)) h = Math.imul(h ^ c, 16777619); return (h >>> 0) & (b.b - 1); };
  // Words that mean the same thing share an idea, so "wreck" counts as "crash" too. From train/ideas.txt.
  const ideas = new Map(); for (const line of (b.i || "").split("\n")) { const [k, v = ""] = line.split(": "); for (const x of new Set(v.split(" "))) ideas.set(x, [...(ideas.get(x) || []), "c" + k]); }
  const ENDS = [["", ""], ["s", ""], ["es", ""], ["ed", ""], ["d", ""], ["ing", ""], ["ing", "e"], ["ly", ""], ["ies", "y"]];
  const idea = x => { for (const [a, z] of ENDS) { const y = x.slice(0, x.length - a.length) + z; if (x.endsWith(a) && ideas.has(y) && (!a || y.length > 2)) return ideas.get(y); } return []; };
  return question => {
    const h = new Float64Array(b.d), w = question.toLowerCase().replace(/['’]/g, "").match(/[a-z0-9]+/g) || []; let all = 0;
    const add = (s, v) => { all += v; for (let i = 0, o = at(s) * b.d; i < b.d; i++) h[i] += e[o + i] * v; };
    w.forEach((x, i) => {
      add("w" + x, 1); if (i) add("b" + w[i - 1] + " " + x, 1);
      if (x.length > 3) { const y = `<${x}>`, g = [3, 4].flatMap(n => Array.from({ length: y.length - n + 1 }, (_, k) => y.slice(k, k + n))); g.forEach(z => add("g" + z, 2 / g.length)); }
      if (b.i) idea(x).forEach(k => add(k, b.iw));
      if (b.i) for (let n = 2; n < 6 && i + n <= w.length; n++) (ideas.get(w.slice(i, i + n).join("_")) || []).forEach(k => add(k, b.iw));
    });
    const z = b.c.map((c, k) => c + b.w[k].reduce((a, v, i) => a + v * h[i], 0) * b.s / (all || 1)), top = Math.max(...z), q = z.map(v => Math.exp(v - top)), sum = q.reduce((a, v) => a + v, 0);
    return new Map(b.keys.map((k, i) => [k, q[i] / sum]));
  };
}

function teach(d, brain) {
  const same = new Map(); d.same.forEach((g, i) => g.forEach(w => same.set(trim(w), "=" + i)));
  const words = t => [...new Set((t.toLowerCase().replace(/['’]/g, "").match(/[a-z0-9]+/g) || []).filter(w => !SKIP.has(w)).map(trim).map(w => same.get(w) || w))];
  // Matching words alone isn't good enough to pick between so many facts, so without the brain he sticks to the office's rules.
  const docs = (brain ? d.rules : d.rules.filter(r => !r.know)).map(r => ({ r, asks: [r.t, ...r.ask].map(words), all: new Set(words([r.t, ...r.ask].join(" "))), say: new Set(words(r.say)) }));
  const seen = {}; docs.forEach(x => new Set([...x.all, ...x.say]).forEach(w => { seen[w] = (seen[w] || 0) + 1; }));
  const rare = w => seen[w] ? Math.log(1 + docs.length / seen[w]) : 2.6;  // a word he's never met counts a little against a match
  const sum = ws => ws.reduce((a, w) => a + rare(w), 0);
  return question => {
    const plain = " " + question.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim() + " ";
    const named = d.words.flatMap(x => x.w.filter(w => plain.includes(" " + w.toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ")).map(w => [w, x])).sort((a, b) => b[0].length - a[0].length), meant = named[0];
    const asksMeaning = /\b(what is|whats|what are|what does|mean|means|meaning|define|definition|explain|difference|vs|versus)\b/.test(plain);
    const q = words(question), sure = brain?.think(question), hunch = sure && d.rules.filter(r => r.stop && sure.get(r.t) >= brain.tau)[0], stop = OTHER.test(question) ? "other" : LAW.test(question) ? "law" : CHORE.test(question) ? "" : ADVICE.test(question) ? "advice" : COVERED.test(question) ? "covered" : hunch ? hunch.stop : "";  // the brain can add a stop, never lift one
    // Long questions often hold a short one, so each part gets a try as well.
    const parts = [q, ...question.split(/[,.;:!?]| - | and | but | so | because /i).map(words).filter(p => p.length > 1)];
    // Half for how much of the question a rule knows, half for how close it is to one way of asking it.
    const fit = ({ asks, all, say }, p) => !p.length ? 0 : (p.reduce((a, w) => a + rare(w) * (all.has(w) ? 1 : say.has(w) ? .5 : 0), 0) / sum(p)
      + Math.max(...asks.map(a => sum(p.filter(w => a.includes(w))) / sum([...new Set([...p, ...a])])))) / 2;
    const scored = docs.map(d => ({ r: d.r, s: Math.max(...parts.map(p => fit(d, p))) + (sure ? brain.lam * (sure.get(d.r.t) || 0) : 0) })).sort((a, b) => b.s - a.s);
    const low = sure ? brain.low : .4, open = scored.filter(x => !x.r.stop), top = open[0].s, rules = stop && q.length < 2 ? [] : open.slice(0, 2).filter(x => x.s >= (stop ? low + .2 : low) && x.s >= top * .72).map(x => x.r);
    // "Dec page?" asks what it means. "Can I get a dec page?" doesn't.
    // "What does it cover?" and "which one do I need?" still go to a licensed person, even with a word he knows in them.
    let word = meant && !(stop && /\b(?:cover|covers|covered|pay|pays|should|need|needs|better|best|worth|enough)\b/.test(plain)) && (asksMeaning || plain.trim().split(" ").length <= meant[0].split(" ").length + 1) ? { w: [meant[0]], m: meant[1].m } : null;  // titled with the name they used
    const two = [...new Set(named.map(x => x[1]))].slice(0, 2);
    if (word && two.length > 1 && /\b(?:difference|vs|versus)\b/.test(plain)) word = { w: [two.map(x => x.w[0]).join(" and ")], m: two.map(x => x.w[0][0].toUpperCase() + x.w[0].slice(1) + ": " + x.m).join(" ") };
    // Not sure enough to answer, but worth asking "did you mean this?"
    const maybe = sure && sure.get("-") < .6 ? d.rules.filter(r => sure.get(r.t) >= .1).sort((a, b) => sure.get(b.t) - sure.get(a.t)).slice(0, 2) : [];
    return { word, stop: stop && !word ? d.rules.find(r => r.stop === stop) : null, rules: word && asksMeaning ? [] : rules, maybe, score: top };
  };
}
globalThis.AskJackal = { teach, wake: b => ({ ...b, think: think(b) }) };
}
