// Jackal, drawn in code so every part can move. Usage: const j = Jackal(element, { headset: true }); j.act("cheer")
{
const half = `<path fill="#DBA75F" d="M478 275C420 180 330 110 293 110C262 110 250 170 250 232C250 315 285 395 330 428L440 430Z"/><path fill="#F5E5CB" d="M415 307C398 225 340 145 299 145C280 145 274 175 274 222C274 290 300 355 345 392C360 360 385 330 415 307Z"/>`;
const saddle = `<path fill="#3C1617" d="M413 640C392 675 380 710 376 747C355 770 340 800 340 846C350 815 368 805 385 798C408 782 395 760 412 735C432 712 468 712 478 655Z"/>`;
const leg = `<path fill="#DBA75F" d="M451 742C451 790 480 825 508 848L514 952C514 980 500 990 470 990C445 990 424 984 424 966L404 820C404 780 425 750 451 742Z"/><path fill="#BE8444" d="M406 819C403 830 405 840 410 860L428 935C418 943 415 955 415 969L425 968C424 955 430 945 438 938C425 900 415 850 406 819Z"/>`;
// Hangs straight down at rest, hidden against the leg, and swings up from the shoulder.
const arm = `<path fill="none" stroke="#DBA75F" stroke-width="62" stroke-linecap="round" d="M428 740V896"/><circle cx="428" cy="918" r="41" fill="#DBA75F"/><g fill="#3C1617" transform="translate(-12 -4)"><ellipse cx="440" cy="922" rx="17" ry="14"/><circle cx="413" cy="930" r="7.5"/><circle cx="427" cy="947" r="7.5"/><circle cx="453" cy="947" r="7.5"/><circle cx="467" cy="930" r="7.5"/></g>`;
const flip = s => `<g transform="matrix(-1 0 0 1 1100 0)">${s}</g>`;
const eye = `<ellipse cx="443" cy="491" rx="44" ry="46" fill="#3C1617"/>`;

// The hunt: dry grass, and a rule that tries to run for it.
const tuft = x => `<path fill="#BE8444" d="M${x - 44} 994Q${x - 50} 925 ${x - 84} 892Q${x - 30} 920 ${x - 18} 994Z"/><path fill="#8D745D" d="M${x - 22} 994Q${x - 22} 900 ${x + 4} 850Q${x + 20} 910 ${x + 16} 994Z"/><path fill="#BE8444" d="M${x + 8} 994Q${x + 24} 920 ${x + 76} 896Q${x + 44} 930 ${x + 40} 994Z"/>`;
const page = `<path fill="#fff" stroke="#3C1617" stroke-width="9" stroke-linejoin="round" d="M-50 -64H24L50 -38V64H-50Z"/><path fill="none" stroke="#3C1617" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" d="M24 -64V-38H50"/><path fill="none" stroke="#D9AE5F" stroke-width="10" stroke-linecap="round" d="M-27 -18H26M-27 8H26M-27 34H4"/>`;
const wild = `<g class="j-note"><g class="j-run"><path fill="none" stroke="#3C1617" stroke-width="10" stroke-linecap="round" d="M-20 64L-28 88H-40M20 64L28 88H40"/>${page}</g></g>
<g class="j-dust" fill="#8D745D">${[[-190, 12], [-130, 20], [130, 20], [190, 12]].map(([x, r]) => `<circle cx="${550 + x}" cy="${975 - r}" r="${r}"/>`).join("")}</g>
<g class="j-grass">${[[250, 1.1], [365, 1.5], [480, 1.05], [610, 1.15], [735, 1.6], [870, 1.2]].map(([x, k]) => `<g transform="translate(${x} 994) scale(${k}) translate(0 -994)">${tuft(0)}</g>`).join("")}</g>`;

const art = (headset, hunter) => `<svg viewBox="200 90 780 910" aria-hidden="true" focusable="false">
<ellipse class="j-shadow" cx="560" cy="986" rx="250" ry="16" fill="#3C1617" opacity=".12"/>
<g class="j-all">
<g class="j-tail"><path fill="#DBA75F" d="M700 890C860 940 928 840 928 742C928 725 925 710 922 698C915 660 920 620 935 588L796 648C786 680 786 710 787 742C787 775 775 800 750 815Z"/><path fill="#3C1617" d="M922 698C918 712 905 714 898 702C893 693 887 684 884 683C876 690 872 706 858 706C846 706 848 692 844 680C842 670 838 662 835 662C825 668 818 676 805 675C797 674 797 660 796 648C805 605 850 568 905 568C930 568 940 572 935 588C917 625 918 660 922 698Z"/></g>
<g class="j-body">
<path fill="#DBA75F" d="M413 640C392 675 380 710 376 747C355 770 340 800 340 846C342 880 355 905 373 920C355 922 349 935 349 950C349 968 370 971 392 971H708C730 971 751 968 751 950C751 935 745 922 727 920C745 905 758 880 760 846C760 800 745 770 724 747C720 710 708 675 687 640Z"/>
<path fill="#F5E5CB" d="M475 640C460 690 451 715 451 742C451 800 480 830 494 880C500 920 500 940 504 971H596C600 940 600 920 606 880C620 830 649 800 649 742C649 715 640 690 625 640Z"/>
${saddle}${flip(saddle)}
<g class="j-leg-l">${leg}</g><g class="j-leg-r">${flip(leg)}</g>
</g>
<g class="j-arm j-arm-l">${arm}</g><g transform="matrix(-1 0 0 1 1100 0)"><g class="j-arm j-arm-r">${arm}</g></g>
<g class="j-head">
<g class="j-ear j-ear-l">${half}</g><g transform="matrix(-1 0 0 1 1100 0)"><g class="j-ear j-ear-r">${half}</g></g>
<path fill="#DBA75F" d="M550 264C505 264 452 273 415 307C380 335 350 375 330 428C320 455 316 480 316 505C316 600 425 669 550 669C675 669 784 600 784 505C784 480 780 455 770 428C750 375 720 335 685 307C648 273 595 264 550 264Z"/>
${headset ? `<g class="j-set"><path fill="none" stroke="#3C1617" stroke-width="17" stroke-linecap="round" d="M318 460C318 335 420 254 550 254C680 254 782 335 782 460"/><path fill="none" stroke="#3C1617" stroke-width="10" stroke-linecap="round" d="M786 530C780 590 725 632 655 628"/><rect x="298" y="436" width="40" height="104" rx="20" fill="#3C1617"/><rect x="762" y="436" width="40" height="104" rx="20" fill="#3C1617"/><ellipse cx="650" cy="627" rx="20" ry="13" fill="#3C1617"/></g>` : ""}
<g class="j-face">
<g class="j-brows" fill="none" stroke="#7A4A22" stroke-width="11" stroke-linecap="round"><path d="M404 432C416 414 440 406 460 410"/><path d="M640 402C664 398 686 408 698 426"/></g>
<g class="j-eyes">${eye}<ellipse cx="657" cy="491" rx="44" ry="46" fill="#3C1617"/><g class="j-glint" fill="#fff"><circle cx="455" cy="474" r="13"/><circle cx="644" cy="474" r="13"/></g></g>
<g class="j-joy" fill="none" stroke="#3C1617" stroke-width="13" stroke-linecap="round"><path d="M404 502C412 466 474 466 482 502M618 502C626 466 688 466 696 502"/></g>
<g class="j-muzzle"><ellipse cx="550" cy="570" rx="78" ry="62" fill="#F5E5CB"/>
<g class="j-open"><path fill="#3C1617" d="M511 586C530 597 570 597 589 586C588 612 572 626 550 626C528 626 512 612 511 586Z"/><path fill="#D98B80" d="M530 612C538 603 562 603 570 612C565 622 558 626 550 626C542 626 535 622 530 612Z"/></g>
${hunter ? `<g class="j-catch"><g transform="translate(556 648) rotate(-8)">${page}</g></g>` : ""}
<path fill="none" stroke="#3C1617" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" d="M550 560V586M505 580C510 598 541 600 550 587C559 600 590 598 595 580"/>
<path fill="#3C1617" d="M550 527C570 527 581 532 581 542C581 556 566 567 550 567C534 567 518 556 518 542C518 532 530 527 550 527Z"/></g>
</g></g></g>${hunter ? wild : ""}</svg>`;

const still = matchMedia("(prefers-reduced-motion: reduce)");
const pack = [];
const quiet = () => still.matches;

window.Jackal = (host, { headset = false, hunter = false } = {}) => {
  host.classList.add("jackal");
  host.innerHTML = art(headset, hunter);
  const q = s => host.querySelector(s), all = q(".j-all"), shadow = q(".j-shadow");
  let back, seen = true;
  const play = (el, frames, opts) => quiet() ? null : el.animate(frames, opts);
  const look = (x, y) => { host.style.setProperty("--lx", x); host.style.setProperty("--ly", y); };
  const leap = (h = 110) => {
    play(all, [
      { transform: "none", easing: "ease-out" },
      { transform: "translateY(22px) scale(1.06,.9)", offset: .16, easing: "cubic-bezier(.2,.7,.4,1)" },
      { transform: `translateY(${-h}px) scale(.97,1.04)`, offset: .48, easing: "cubic-bezier(.6,0,.8,.4)" },
      { transform: "translateY(10px) scale(1.07,.91)", offset: .78, easing: "ease-out" },
      { transform: "none" }], { duration: 720 });
    play(shadow, [{ transform: "scaleX(1)" }, { transform: "scaleX(.6)", offset: .48 }, { transform: "scaleX(1)" }], { duration: 720 });
  };
  const me = {
    host, look,
    act(name, hold = 1900) {
      clearTimeout(back);
      host.dataset.act = name;
      if (name === "cheer") leap();
      if (name === "wave") play(q(".j-arm-l"), [0, 1, 0, 1, 0, 1, 0].map(u => ({ transform: `rotate(${u ? 130 : 100}deg)`, easing: "ease-in-out" })), { duration: 1500, delay: 260 });
      if (name === "talk") play(q(".j-open"), [0, 1, 0, 1, 0, 1, 0].map(o => ({ opacity: o })), { duration: 1100, easing: "steps(7)" });
      if (hold) back = setTimeout(() => { host.dataset.act = ""; }, hold);
    },
    leap,
    // Crouch, wiggle, pounce. Returns how long it takes, or 0 when he isn't moving.
    hunt() {
      if (quiet() || !seen) return 0;
      const ms = 1500, t = { duration: ms }, at = (offset, transform, easing = "ease-in-out") => ({ offset, transform, easing });
      me.act("stalk", 0); look(0, 0);
      play(all, [at(0, "none"), at(.14, "scale(1.07,.84)"),
        ...[-1, 1, -1, 1, -1].map((s, i) => at(.3 + i * .065, `translateX(${s * 15}px) rotate(${s * 2}deg) scale(1.08,.82)`)),
        at(.66, "scale(1.14,.7)", "cubic-bezier(.2,.7,.4,1)"), at(.8, "translateY(-190px) scale(.95,1.08)", "cubic-bezier(.6,0,.8,.4)"),
        at(.92, "translateY(10px) scale(1.14,.8)", "ease-out"), at(1, "none")], t);
      play(shadow, [at(0, "none"), at(.66, "scaleX(1.1)"), at(.8, "scaleX(.55)"), at(.92, "scaleX(1.1)"), at(1, "none")], t);
      play(q(".j-note"), [at(0, "translate(1010px,905px)"), at(.16, "translate(820px,905px)"), at(.34, "translate(880px,905px)"), at(.56, "translate(620px,905px)"), at(.72, "translate(570px,905px)"), at(.9, "translate(550px,930px)"), at(1, "translate(550px,1010px)")], t);
      play(q(".j-run"), Array.from({ length: 13 }, (_, i) => ({ transform: `translateY(${i % 2 ? -26 : 0}px) rotate(${i % 2 ? 7 : -7}deg)` })), t);
      play(q(".j-face"), [at(0, "none"), at(.16, "translate(34px,16px)"), at(.34, "translate(38px,18px)"), at(.56, "translate(8px,24px)"), at(.8, "translate(0,20px)"), at(1, "none")], t);
      play(q(".j-head"), [at(0, "translateY(60px)"), at(.14, "translateY(74px)"), at(.66, "translateY(104px)"), at(.8, "translateY(-8px)"), at(.92, "translateY(54px)"), at(1, "none")], t);
      // His front legs swing out for the pounce.
      const swing = [[0, 0, 30], [.67, 0, 30], [.7, 1, 60], [.8, 1, 118], [.91, 1, 48], [.95, 0, 20], [1, 0, 0]];
      for (const s of "lr") {
        play(q(".j-arm-" + s), swing.map(([offset, opacity, d]) => ({ offset, opacity, transform: `rotate(${d}deg)` })), t);
        play(q(".j-leg-" + s), swing.map(([offset, o]) => ({ offset, opacity: 1 - o })), t);
      }
      play(q(".j-dust"), [{ opacity: 0, offset: .88 }, { opacity: .55, offset: .92, transform: "none" }, { opacity: 0, offset: 1, transform: "scale(1.16,1.04)" }], t);
      return ms;
    },
    // One small sign of life: a blink, a glance, an ear flick or a tail wag.
    idle() {
      if (quiet() || !seen || host.dataset.act) return;
      const r = Math.random();
      play(q(".j-eyes"), [{ transform: "scaleY(1)" }, { transform: "scaleY(.06)", offset: .45 }, { transform: "scaleY(1)" }], { duration: 190 });
      if (r < .35) play(q(Math.random() < .5 ? ".j-ear-l" : ".j-ear-r"), [{ transform: "none" }, { transform: "rotate(-11deg)" }, { transform: "rotate(4deg)" }, { transform: "none" }], { duration: 420, easing: "ease-out" });
      else if (r < .7) play(q(".j-tail"), [0, 13, -5, 11, -3, 0].map(d => ({ transform: `rotate(${d}deg)`, easing: "ease-in-out" })), { duration: 1300 });
    }
  };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; host.classList.toggle("j-off", !seen); }).observe(host);
  host.addEventListener("click", () => me.act("cheer", 1200));
  pack.push(me);
  return me;
};

setInterval(() => pack.forEach(j => setTimeout(j.idle, Math.random() * 1500)), 2900);
// His eyes follow the pointer, or the last tap on a phone.
let due;
addEventListener("pointermove", e => {
  if (due || quiet()) return;
  due = requestAnimationFrame(() => {
    due = 0;
    for (const j of pack) {
      const r = j.host.getBoundingClientRect(), c = v => Math.max(-1, Math.min(1, v));
      if (r.bottom > 0 && r.top < innerHeight) j.look(c((e.clientX - r.left - r.width / 2) / 320).toFixed(2), c((e.clientY - r.top - r.height / 2) / 260).toFixed(2));
    }
  });
}, { passive: true });
}
