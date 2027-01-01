// The booth on /budi/, drawn on a 224x126 canvas.
const booth = document.querySelector("#booth");
const pen = booth.getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const sprites = new Image(), snep = new Image();
const INK = "#23242e", ARM = "#624238", FOLD = "#3a2623", SHINE = "#7a5547", SKIN = "#8a5d4c", PALM = "#a67460";
let scratchUntil = 0, spin = 0, last = 0;

const disc = (x, y, rx, ry, color) => {
  pen.fillStyle = color;
  for (let j = -ry; j <= ry; j++) {
    const half = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.5)) ** 2));
    pen.fillRect(Math.round(x) - half, Math.round(y) + j, half * 2 + 1, 1);
  }
};
const box = (x, y, w, h, color) => { pen.fillStyle = color; pen.fillRect(x, y, w, h); };

// shoulder, elbow, wrist: two chubby rolls, with a crease where they meet
const limb = (points, grow, color, skip = 0) => {
  for (let i = 0; i < 2; i++) {
    const [a, b] = [points[i], points[i + 1]];
    for (let t = i ? 0 : skip; t <= 1; t += 0.05) {
      const size = Math.round((i ? 4.4 : 4.8) + 1.5 * Math.sin(Math.PI * t)) + grow;
      disc(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, size, size, color);
    }
  }
};
// side is -1 for the left arm, 1 for the right one
const shade = ([shoulder, elbow, wrist], side) => {
  const between = (a, b, t) => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t)];
  for (const [a, b, from, to] of [[shoulder, elbow, 0.3, 0.75], [elbow, wrist, 0.35, 0.65]]) {
    for (let t = from; t <= to; t += 0.1) {
      const [x, y] = between(a, b, t);
      disc(x + side * 2, y - 2, 2, 1, SHINE);
    }
  }
  const [x, y] = between(elbow, wrist, 0.05);
  for (let k = -1; k < 5; k++) box(x - side * k, y + 1 + (k > 2 ? 1 : 0), 1, 1, FOLD);
};
// a small round hand, four tiny fingers and a thumb
const hand = ([x, y], side) => {
  x = Math.round(x);
  y = Math.round(y);
  const fingers = [[-5, 3], [-2, 4], [1, 4], [4, 3]].map(([dx, dy]) => [x + side * (dx + 0.5), y + dy]);
  const thumb = [x - side * 6, y + 1];
  disc(x, y, 6, 4, INK);
  for (const [fx, fy] of [...fingers, thumb]) disc(fx, fy, 2, 2, INK);
  disc(x, y, 5, 3, SKIN);
  for (const [fx, fy] of [...fingers, thumb]) disc(fx, fy, 1, 1, SKIN);
  disc(x + side, y - 1, 2, 1, PALM);
  for (const gap of [-3, 0, 3]) box(x + side * gap, y + 2, 1, 4, FOLD);
};

const deck = (x, turn) => {
  disc(x, 91, 25, 8, INK);
  disc(x, 90, 24, 8, "#14151c");
  disc(x, 90, 18, 6, "#2b2d3a");
  disc(x, 90, 15, 5, "#14151c");
  // light sliding on the vinyl
  for (const half of [0, Math.PI]) {
    for (let r = 10; r < 23; r += 1) {
      box(Math.round(x + r * Math.cos(turn + half)), Math.round(90 + r * 0.33 * Math.sin(turn + half)), 2, 1, "#6d728a");
    }
  }
  disc(x, 90, 7, 2, "#ff9fb4");
  box(Math.round(x + 4 * Math.cos(turn)), Math.round(90 + 1.4 * Math.sin(turn)), 2, 1, "#fff");
};

// 5x7 letters for the front of the table
const LETTERS = {
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  I: ["111", "010", "010", "010", "010", "010", "111"],
};

const draw = (now) => {
  const beat = Budi.beat, on = beat >= 0, moving = on && !still.matches;
  const phase = moving ? beat % 1 : 1, hit = (1 - phase) ** 2;
  const scratching = now < scratchUntil && moving;
  if (moving) spin += (scratching ? Math.sin(now / 35) * 16 : 3.5) * Math.min(now - last, 50) / 1000;
  last = now;

  box(0, 0, 224, 126, "#171433");
  box(0, 0, 224, 26, "#120f29");
  // slow spotlights: they glide and never flash
  if (on) {
    const t = moving ? beat / 8 : 0;
    ["#ff9fb4", "#8fd8e8", "#f7d774"].forEach((color, i) => {
      const from = 40 + i * 72, to = from + Math.sin(t * Math.PI + i * 2) * 55;
      pen.globalAlpha = 0.16;
      pen.fillStyle = color;
      for (let y = 0; y < 100; y += 2) {
        const half = 3 + y * 0.28;
        pen.fillRect(Math.round(from + (to - from) * y / 92 - half), y, Math.round(half * 2), 2);
      }
      pen.globalAlpha = 1;
      box(from - 4, 0, 9, 4, INK);
      box(from - 2, 4, 5, 1, color);
    });
  }
  // the equalizer
  for (let i = 0; i < 22; i++) {
    const wave = moving ? 2 + 3.5 * Math.abs(Math.sin(beat * 1.7 + i * 1.3)) + 4 * hit * Math.abs(Math.cos(i * 0.9)) : on ? 3 + i % 4 : 1;
    for (let k = 0; k < Math.round(wave); k++) box(4 + i * 10, 84 - k * 5, 7, 3, k > 6 ? "#7a4468" : k > 3 ? "#4a4386" : "#343a78");
  }

  // Budi
  const nod = moving ? Math.round(3 * hit) : 0;
  const sway = moving ? Math.round(2 * Math.sin(beat * Math.PI / 2)) : 0;

  // table
  pen.save();
  pen.translate(0, 8);
  box(16, 80, 192, 20, INK);
  box(17, 81, 190, 18, "#4b4f66");
  box(16, 99, 192, 27, INK);
  box(17, 100, 190, 26, "#2f3247");
  deck(64, spin);
  deck(160, -spin * 0.9);
  // mixer
  box(91, 82, 42, 16, INK);
  box(92, 83, 40, 14, "#6b7090");
  ["drums", "bass", "chords", "marimba"].forEach((track, i) => {
    box(96 + i * 10, 85, 3, 10, INK);
    box(95 + i * 10, Budi.isMuted(track) ? 92 : 86, 5, 2, "#fff");
  });
  pen.drawImage(sprites, 150, 0, 12, 24, 21, 72, 12, 24);
  // his green towel, hanging off the table
  box(191, 80, 13, 29, INK);
  box(192, 81, 11, 27, "#a5d65a");
  box(192, 99, 11, 1, "#7fae3f");
  box(199, 81, 1, 27, "#8fc24a");
  box(192, 104, 11, 1, "#d2efa0");
  // sign
  let x = 90;
  for (const letter of "BUDI") {
    LETTERS[letter].forEach((row, y) => [...row].forEach((bit, i) => {
      if (bit === "1") box(x + i * 2, 102 + y * 2, 2, 2, on ? "#f7d774" : "#7d7550");
    }));
    x += LETTERS[letter][0].length * 2 + 3;
  }

  pen.restore();

  const rub = scratching ? Math.sin(now / 35) * 7 : moving ? Math.sin(beat * Math.PI) * 2 : 0;
  const arms = [
    [[95 + sway, 72 + nod / 2], [85 + sway, 80], [80 + rub * 0.6, 91]],
    [[129 + sway, 72 + nod / 2], [139 + sway, 80], [144 - (moving ? Math.sin(beat * Math.PI) * 2 : 0), 91]],
  ];
  // outlines, then the body, then the arms: they melt into the shoulders, with a fold at the armpit
  const top = 51 + Math.round(nod / 2);
  for (const arm of arms) limb(arm, 1, INK);
  pen.drawImage(sprites, 73, 0, 76, 88 - top, 74 + sway, top, 76, 88 - top);
  for (const arm of arms) {
    limb(arm, 1, FOLD, 0.45);
    limb(arm, 0, ARM);
  }
  arms.forEach((arm, i) => shade(arm, i ? 1 : -1));
  // his tummy sticks out in front, and breathes with the beat
  const puff = moving && beat % 2 < 1 ? 1 : 0;
  pen.drawImage(sprites, 234, 0, 40, 88 - top - 14 + puff, 93 + sway, top + 14 - puff, 40, 88 - top - 14 + puff);
  arms.forEach((arm, i) => hand(arm[2], i ? 1 : -1));
  // eyes open when it's quiet, closed when he's in the zone
  pen.drawImage(sprites, on ? 162 : 0, 0, 72, 64, 76 + sway, nod, 72, 64);

  // the front row
  [-22, 26, 139, 187].forEach((left, i) => {
    const hop = moving ? Math.round(3 * Math.abs(Math.sin((beat + i % 2 * 0.5) * Math.PI))) : 0;
    pen.drawImage(shadow, left, 105 + (i % 3 ? 0 : 4) - hop);
  });
  requestAnimationFrame(draw);
};

// the public, seen from behind: the snep's own outline, in the dark
const shadow = document.createElement("canvas");
shadow.width = 63;
shadow.height = 44;
const ready = (image, src) => new Promise((done) => { image.onload = done; image.src = src; });
Promise.all([ready(sprites, booth.dataset.budi), ready(snep, booth.dataset.snep)]).then(() => {
  const dark = shadow.getContext("2d");
  dark.imageSmoothingEnabled = false;
  dark.drawImage(snep, 0, 0, 84, 44, 0, 0, 84, 44);
  dark.globalCompositeOperation = "source-in";
  dark.fillStyle = "#0b0a1a";
  dark.fillRect(0, 0, 63, 44);
  pen.imageSmoothingEnabled = false;
  requestAnimationFrame(draw);
});

const playButton = document.querySelector("#play"), scratchButton = document.querySelector("#scratch");
const refresh = () => {
  playButton.textContent = Budi.playing ? "Stop" : "Play";
  scratchButton.disabled = !Budi.playing;
};
const scratch = () => {
  Budi.scratch();
  scratchUntil = performance.now() + 380;
};
playButton.addEventListener("click", () => {
  if (Budi.playing) Budi.stop(); else Budi.play();
  refresh();
});
scratchButton.addEventListener("click", scratch);
booth.addEventListener("click", () => (Budi.playing ? scratch() : playButton.click()));
for (const button of document.querySelectorAll("[data-track]")) {
  button.addEventListener("click", () => {
    const on = button.getAttribute("aria-pressed") === "true";
    Budi.mute(button.dataset.track, on);
    button.setAttribute("aria-pressed", String(!on));
  });
}
