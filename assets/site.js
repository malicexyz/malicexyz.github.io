const root = document.documentElement;

// Click the sun or the moon to swap them.
document.querySelector(".sky-toggle").addEventListener("click", () => {
  const dark = root.dataset.sky ? root.dataset.sky === "night" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.sky = dark ? "day" : "night";
  try { localStorage.setItem("sky", root.dataset.sky); } catch {}
});

const scene = document.querySelector(".scene");
let blepTimer;
const blep = () => {
  scene.classList.add("blep");
  clearTimeout(blepTimer);
  blepTimer = setTimeout(() => scene.classList.remove("blep"), 1600);
};

// The snep watches the cursor, and looks around by itself when it stops moving.
const eyes = document.querySelectorAll(".eye");
if (eyes.length) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let lastMove = -Infinity;

  // x and y are -1, 0 or 1
  const look = (x, y) => {
    for (const eye of eyes) eye.style.transform = `translate(${x * 6}px, ${y * 3}px)`;
  };

  addEventListener("pointermove", (event) => {
    lastMove = performance.now();
    const box = eyes[0].parentElement.getBoundingClientRect();
    const side = (value) => (Math.abs(value) < 40 ? 0 : Math.sign(value));
    look(side(event.clientX - box.left - 96), side(event.clientY - box.top - 80));
  });

  const wander = () => {
    if (!calm.matches && !scene.classList.contains("blep") && performance.now() - lastMove > 1500) {
      const pick = () => Math.floor(Math.random() * 3) - 1;
      look(pick(), pick());
    }
    setTimeout(wander, 700 + Math.random() * 1800);
  };
  wander();

  // Every now and then it sticks its tongue out.
  const blepLater = () => setTimeout(() => {
    if (!calm.matches && !scene.classList.contains("asleep")) {
      look(0, 0);
      blep();
    }
    blepLater();
  }, 7000 + Math.random() * 9000);
  blepLater();

  // Left alone for a while, it falls asleep. Any activity pops the bubble.
  const SLEEP_AFTER = 20000;
  let sleepTimer;
  const stayAwake = () => {
    if (scene.classList.contains("asleep")) {
      scene.classList.replace("asleep", "popped");
      setTimeout(() => scene.classList.remove("popped"), 250);
    }
    clearTimeout(sleepTimer);
    sleepTimer = setTimeout(() => {
      look(0, 0);
      scene.classList.remove("blep");
      scene.classList.add("asleep");
    }, SLEEP_AFTER);
  };
  for (const type of ["pointermove", "pointerdown", "keydown", "scroll"]) {
    addEventListener(type, stayAwake, { passive: true });
  }
  stayAwake();
}

const boop = document.querySelector(".boop");
if (boop) {
  const sounds = ["mrrp", "prrrr", "mlem", "*chuff*", "boop!"];
  const bubble = document.querySelector(".bubble");
  let count = 0;
  let timer;
  boop.addEventListener("click", () => {
    const sound = sounds[count++ % sounds.length];
    bubble.textContent = sound;
    if (sound === "mlem") blep();
    boop.parentElement.classList.add("booped");
    clearTimeout(timer);
    timer = setTimeout(() => {
      bubble.textContent = "";
      boop.parentElement.classList.remove("booped");
    }, 1200);
  });
}

// For the people who open the console.
console.log("%cmrrp?", "font: 700 2rem monospace; color: #ff9fb4");
console.log("You are looking behind the scenery. Take this: %s", atob("ZnJhZ21lbnQgNC82OiBib29w"));

// Up up down down left right left right B A
const code = "ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a".split(" ");
let step = 0;
addEventListener("keydown", (event) => {
  if (event.target.matches("input")) return;
  step = event.key === code[step] ? step + 1 : event.key === code[0] ? 1 : 0;
  if (step < code.length) return;
  step = 0;
  scene.classList.toggle("blizzard");
});

// Some names are worth typing.
let typed = "", note, dj;
const stopParty = () => {
  if (!note) return;
  Budi.stop();
  note.remove();
  note = null;
  root.classList.remove("party");
  delete root.dataset.beat;
};
const startParty = () => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  Budi.play();
  note = document.createElement("p");
  note.className = "dj-note";
  note.setAttribute("role", "status");
  note.innerHTML = 'DJ Budi is on. <a href="/budi/">Visit the booth</a>, or press Esc to stop.';
  document.querySelector(".stickers").after(note);
  note.scrollIntoView({ block: "nearest" });
  root.classList.add("party");
  const dance = () => {
    if (!note) return;
    if (!calm.matches) root.dataset.beat = Math.floor(Budi.beat) % 2 ? "odd" : "even";
    requestAnimationFrame(dance);
  };
  dance();
};
addEventListener("keydown", (event) => {
  if (event.key === "Escape") return stopParty();
  if (!document.querySelector(".stickers") || event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
  typed = (typed + event.key.toLowerCase()).slice(-4);
  if (typed !== "budi") return;
  if (note) return stopParty();
  dj ??= new Promise((done, fail) => {
    const script = document.createElement("script");
    script.src = document.querySelector('script[src*="site.js"]').src.replace("site.js", "budi.js");
    script.onload = done;
    script.onerror = fail;
    document.head.append(script);
  });
  dj.then(startParty, () => { dj = null; });
});
