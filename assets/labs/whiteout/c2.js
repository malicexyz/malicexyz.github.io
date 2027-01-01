import { Game, HOSTS, RULES, LIMITS, LOOT, COMMANDS, START, clock, hint } from "./sim.js";

const $ = (id) => document.getElementById(id);
const screen = $("screen"), input = $("command"), form = $("prompt");
const bubble = document.querySelector(".bubble");
const SVG = "http://www.w3.org/2000/svg";
const PLACES = { you: [60, 100], ws01: [210, 50], ws07: [370, 50], fs02: [520, 110], dc01: [370, 165] };

let game, current, logs, speed, started;

const cheer = (text) => {
  if (!bubble) return;
  bubble.textContent = text;
  setTimeout(() => { if (bubble.textContent === text) bubble.textContent = ""; }, 4000);
};

// ---------- console, one log per beacon ----------
const draw = ({ text, kind }) => {
  const line = document.createElement("div");
  line.textContent = text;
  if (kind) line.className = kind;
  screen.append(line);
};
const write = (id, text, kind = "") => {
  logs[id].push({ text, kind });
  if (id !== current) return;
  draw(logs[id].at(-1));
  screen.scrollTop = screen.scrollHeight;
};
const select = (id) => {
  current = id;
  screen.textContent = "";
  logs[id].forEach(draw);
  screen.scrollTop = screen.scrollHeight;
  $("where").textContent = `${game.beacons[id - 1].host}>`;
  paint();
};
const open = (beacon) => {
  logs[beacon.id] = [];
  write(beacon.id, `Beacon ${beacon.id} on ${beacon.host.toUpperCase()} (${HOSTS[beacon.host].ip}), frostpaw\\${beacon.user}, over ${beacon.link}`, "note");
  const tab = document.createElement("button");
  tab.type = "button";
  tab.dataset.beacon = beacon.id;
  tab.addEventListener("click", () => { select(beacon.id); input.focus({ preventScroll: true }); });
  $("beacons").append(tab);
};

// ---------- map ----------
const shape = (name, attributes, parent) => {
  const node = document.createElementNS(SVG, name);
  for (const key in attributes) node.setAttribute(key, attributes[key]);
  parent.append(node);
  return node;
};
const nodes = {};
const buildMap = () => {
  const map = $("map");
  shape("g", { id: "links" }, map);
  for (const [name, [x, y]] of Object.entries(PLACES)) {
    const group = shape("g", { transform: `translate(${x} ${y})`, class: "host" }, map);
    shape("rect", { x: -21, y: -18, width: 42, height: 30, class: "case" }, group);
    shape("rect", { x: -15, y: -12, width: 30, height: 18, class: "glass" }, group);
    shape("rect", { x: -9, y: 12, width: 18, height: 6, class: "case" }, group);
    shape("text", { y: 34, "text-anchor": "middle" }, group).textContent = name === "you" ? "you" : name.toUpperCase();
    if (name !== "you") {
      shape("rect", { x: -21, y: -27, width: 42, height: 4, class: "gauge" }, group);
      group.bar = shape("rect", { x: -21, y: -27, width: 0, height: 4, class: "level" }, group);
    }
    nodes[name] = group;
  }
};
const paintMap = () => {
  const links = $("links");
  links.textContent = "";
  for (const beacon of game.beacons) {
    if (!beacon.alive) continue;
    const from = beacon.link === "https" ? "you" : beacon.parent && game.beacons[beacon.parent - 1].alive ? game.beacons[beacon.parent - 1].host : null;
    if (!from) continue;
    const [x1, y1] = PLACES[from], [x2, y2] = PLACES[beacon.host];
    shape("line", { x1, y1, x2, y2, class: beacon.link }, links);
  }
  for (const [name, host] of Object.entries(game.hosts)) {
    const owned = game.beacons.some((beacon) => beacon.alive && beacon.host === name);
    nodes[name].setAttribute("class", `host${owned ? " owned" : ""}${host.isolated ? " isolated" : ""}`);
    nodes[name].bar.setAttribute("width", (42 * Math.min(1, host.score / LIMITS.ISOLATE)).toFixed(1));
    nodes[name].bar.setAttribute("class", `level${host.score >= LIMITS.CASE ? " hot" : ""}`);
  }
};

// ---------- blue team feed ----------
const feed = (title, detail, kind = "") => {
  const item = document.createElement("li");
  const head = document.createElement("b");
  head.textContent = title;
  item.append(`${clock(game.t)} `, head, document.createElement("br"), detail);
  if (kind) item.className = kind;
  $("feed").prepend(item);
};

const paint = () => {
  $("clock").textContent = clock(game.t);
  for (const button of document.querySelectorAll("[data-speed]")) button.setAttribute("aria-pressed", Number(button.dataset.speed) === speed);
  for (const tab of $("beacons").children) {
    const beacon = game.beacons[tab.dataset.beacon - 1], exit = game.exit(beacon);
    const wait = exit ? Math.max(0, Math.ceil((exit.next - game.t) * 60)) : 0;
    const label = !beacon.alive ? "lost" : !exit ? "no link" : wait > 90 ? `in ${Math.round(wait / 60)} min` : `in ${wait}s`;
    tab.textContent = `${beacon.host.toUpperCase()} ${beacon.token ?? beacon.user}${beacon.high ? "*" : ""}  ${label}`;
    tab.setAttribute("aria-pressed", beacon.id === current);
    tab.className = beacon.alive ? "" : "dead";
  }
  const moving = game.beacons.some((beacon) => beacon.download);
  $("loot").textContent = game.got || moving ? `snowfall.zip: ${Math.floor(game.got)} of ${LOOT.size} MB` : "snowfall.zip: not found yet";
  paintMap();
};
const setSpeed = (value) => {
  if (value) started = true;
  speed = value;
  paint();
};

// ---------- end of the operation ----------
const report = () => {
  const count = new Map();
  for (const { rule, host, t } of game.alerts) {
    const seen = count.get(rule) ?? { times: 0, first: t, hosts: new Set() };
    seen.times++;
    seen.hosts.add(host.toUpperCase());
    count.set(rule, seen);
  }
  if (!count.size) return write(current, "The SOC has seen nothing yet.");
  write(current, `${game.alerts.length} alerts so far. What fired, and what to learn from it:\n`);
  for (const [rule, { times, first, hosts }] of count) {
    const [title, technique, why, fix] = RULES[rule];
    write(current, `${clock(first)}  ${title}${times > 1 ? `, ${times} times` : ""}  (${technique}, ${[...hosts].join(", ")})`, "note");
    write(current, `       ${why}\n       ${fix}\n`);
  }
};
const finish = (result) => {
  speed = 0;
  const total = game.alerts.reduce((sum, { points }) => sum + points, 0);
  const rank = total <= 120 ? "ghost of the mountains" : total <= 180 ? "quiet paws" : "lucky cub";
  const text = {
    won: [`You have snowfall.zip, and it is ${clock(game.t)}.\nRank: ${rank}, with ${game.alerts.length} alerts. You never needed Domain Admin.`, "good"],
    burned: [`Burned at ${clock(game.t)}: you have no way back in.`, "bad"],
    late: ["17:30. Everyone goes home and turns their computer off, with your beacons on it.", "bad"],
  }[result];
  write(current, `\n${text[0]}`, text[1]);
  write(current, "Type report to see what gave you away, or reset to play again.");
  cheer({ won: "*chuff*!!", burned: "oh no", late: "zzz" }[result]);
};

// ---------- commands ----------
const LOCAL = {
  help: () => write(current, `Look      ps, getuid, ls, cat, net computers, net admins
Move in   inject <pid>, elevate uac|service, steal_token <pid>, rev2self
Creds     logonpasswords, pth <user>
Spread    jump winrm|psexec <host> https|smb, link <host>
Quiet     sleep <seconds> <jitter %>, rate <MB>
Take      download <file>
Other     shell <command>, exit
Here      help, hint, report, clear, reset

A beacon only answers when it checks in. If it sleeps ten minutes, you wait ten minutes.
Ten minutes here are ten seconds for you, or less with the speed buttons.`),
  hint: () => write(current, game.over ? "Type report, then reset." : hint(game), "note"),
  report,
  clear: () => { logs[current] = []; screen.textContent = ""; },
  reset: () => start(),
};
const ALIASES = { dir: "ls", type: "cat", migrate: "inject", whoami: "getuid", "?": "help" };
const past = [];
let at = 0;

const submit = (raw) => {
  const line = raw.trim();
  if (!line) return;
  past.push(line);
  at = past.length;
  const beacon = game.beacons[current - 1];
  write(current, `${beacon.host}> ${line}`, "typed");
  const words = line.split(/\s+/);
  words[0] = ALIASES[words[0].toLowerCase()] ?? words[0].toLowerCase();
  if (Object.hasOwn(LOCAL, words[0])) return LOCAL[words[0]]();
  const problem = COMMANDS.includes(words[0]) ? game.task(beacon, line, words) : `Unknown command: ${words[0]}. Try help.`;
  if (problem) return write(current, problem, "bad");
  write(current, "[*] Queued for the next check-in", "hash");
  if (!started) setSpeed(1);
};

const start = () => {
  logs = {};
  speed = 0;
  started = false;
  $("beacons").textContent = "";
  $("feed").textContent = "";
  game = new Game({
    on(kind, event) {
      if (kind === "output") write(event.beacon.id, event.text, event.kind);
      else if (kind === "alert") feed(RULES[event.rule][0], `${event.host.toUpperCase()}, ${RULES[event.rule][1]}`);
      else if (kind === "soc") feed(event.host.toUpperCase(), event.text, "hot");
      else if (kind === "beacon") { open(event); cheer("new den!"); }
      else if (kind === "lost") { write(event.beacon.id, `[-] Beacon lost: ${event.why}`, "bad"); cheer("hey!"); }
      else if (kind === "end") finish(event);
    },
  });
  open(game.beacons[0]);
  select(1);
  write(1, `It is ${clock(START)}. j.ocelot at Frostpaw just opened your document, and you have a beacon in Word.
Bring back snowfall.zip before 17:30, when everyone turns their computer off.
Since your last visit they have a SOC. You can see what it sees, on the side. Usually you can't.

The clock starts with your first order. Type ps to look around, help for the rest.`);
  paint();
};

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const line = input.value;
  input.value = "";
  submit(line);
  paint();
});
input.addEventListener("keydown", (event) => {
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    event.preventDefault();
    at = Math.max(0, Math.min(past.length, at + (event.key === "ArrowUp" ? -1 : 1)));
    input.value = past[at] ?? "";
  } else if (event.key === "Tab" && !event.shiftKey && input.value && !input.value.includes(" ")) {
    const match = [...COMMANDS, ...Object.keys(LOCAL)].filter((x) => x.startsWith(input.value.toLowerCase()));
    if (!match.length) return;
    event.preventDefault();
    if (match.length === 1) input.value = `${match[0]} `;
    else write(current, match.join("  "));
  }
});
screen.addEventListener("click", () => { if (!String(getSelection())) input.focus({ preventScroll: true }); });
for (const button of document.querySelectorAll("[data-speed]")) button.addEventListener("click", () => { if (!game.over) setSpeed(Number(button.dataset.speed)); });
for (const button of document.querySelectorAll("[data-run]")) button.addEventListener("click", () => { submit(button.dataset.run); paint(); });

// One real second is one minute there. The clock stops while the tab is hidden.
let last = performance.now();
setInterval(() => {
  const now = performance.now(), passed = Math.min(0.5, (now - last) / 1000);
  last = now;
  if (!speed || document.hidden || game.over) return;
  game.advance(passed * speed);
  paint();
}, 100);

buildMap();
start();
