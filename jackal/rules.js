/* The free rule sheet. Answers stay in this browser until the owner prints or emails them. */
{
const $ = id => document.getElementById(id), KEY = "jackal-rules", ME = "suryanshpatnaik56@gmail.com";
const boxes = [...document.querySelectorAll("#rules textarea")];
const grow = t => { t.style.height = "auto"; t.style.height = t.scrollHeight + 4 + "px"; };
// Private windows can refuse storage. The sheet still works, it just isn't kept.
const store = f => { try { return f(localStorage); } catch { $("kept").textContent = "This browser won't keep your answers, so print or send them before you leave. Harbor & Pine is a made-up agency."; } };
(store(s => JSON.parse(s.getItem(KEY))) || []).forEach((v, i) => { if (v && boxes[i]) { boxes[i].value = v; grow(boxes[i]); } });
$("rules").addEventListener("input", e => { grow(e.target); store(s => s.setItem(KEY, JSON.stringify(boxes.map(b => b.value)))); });
$("clear").addEventListener("click", () => {
  if (!boxes.some(b => b.value) || !confirm("Clear all ten answers? You can't get them back.")) return;
  boxes.forEach(b => { b.value = ""; b.style.height = ""; });
  store(s => s.removeItem(KEY));
});
$("send").addEventListener("click", async () => {
  const text = boxes.filter(b => b.value.trim()).map(b => `${b.labels[0].lastChild.data}\n${b.value.trim()}`).join("\n\n");
  if (!text) { $("said").textContent = "Write down at least one rule first."; return boxes[0].focus(); }
  const mail = body => `mailto:${ME}?subject=Our%20rules&body=${encodeURIComponent("Agency name:\n\n" + body)}`;
  let url = mail(text), says = `Your email should open with the rules in it. If it doesn't, write to ${ME}.`;
  // Some email programs cut off links longer than about 2,000 characters.
  if (url.length > 1900) {
    try { await navigator.clipboard.writeText(text); } catch { $("said").textContent = `That's too long to send in one click. Print it as a PDF and email it to ${ME}.`; return; }
    url = mail("Paste your rules here:");
    says = `Your rules are copied. Paste them into the email that opens, or write to ${ME}.`;
  }
  $("said").textContent = says;
  location.href = url;
});
}
