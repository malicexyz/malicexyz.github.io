// Whiteout: the rules of the game, without any display. Nothing here touches a real network.
// Time is counted in minutes since midnight.
export const START = 9 * 60, END = 17 * 60 + 30;
const CASE = 70, ISOLATE = 100, FADE = 12 / 60; // suspicion points, and how many a host loses per minute
export const LIMITS = { CASE, ISOLATE };
export const LOOT = { path: "d:\\research\\snowfall.zip", size: 400 };
const HOURLY = 100; // MB per hour a host can send out before it stands out
const LINE = 10; // MB per minute, the most a beacon can move

// What the blue team sees: title, MITRE ATT&CK technique, why it fired, what to do about it.
export const RULES = {
  word: ["WINWORD.EXE talks to the internet", "T1566.001", "Word has no reason to call an unknown website all day.", "Leave the process you landed in, fast. Defenders: block Office child processes and macros from the web."],
  odd: ["Unusual process talks to the internet", "T1071.001", "This program never makes web requests on the other machines.", "Hide web traffic in a browser, or use an SMB beacon with no web traffic at all."],
  regular: ["Regular beaconing", "T1071.001", "The gaps between requests were almost identical. People are never that regular.", "Add jitter. Defenders: this one is cheap to compute from proxy logs."],
  chatty: ["Too many requests to one site", "T1071.001", "Hundreds of small requests to the same place in half an hour.", "Sleep longer. A short sleep is only for the minutes when you need it."],
  upload: ["Large upload", "T1041", `More than ${HOURLY} MB left this machine in an hour.`, "Send less at a time. Defenders: compare each machine's uploads with its own history."],
  inject: ["Memory written into another process", "T1055", "One process wrote code into another and started a thread there.", "Do it once, into the right process."],
  guard: ["Tampering with the EDR", "T1055", "Something tried to open the EDR's own process.", "Never touch it. It watches itself first."],
  uac: ["UAC bypass", "T1548.002", "A process went to high integrity without a prompt.", "Users should not be local administrators in the first place."],
  service: ["New service running as SYSTEM", "T1543.003", "A service with a random name was created, started and deleted.", "Services leave a clear event (7045). Prefer something that creates nothing."],
  token: ["Token taken from another user", "T1134.001", "A process now acts as somebody else.", "Admins should not leave sessions open on other people's machines."],
  lsass: ["LSASS memory read", "T1003.001", "The process that holds passwords was opened for reading.", "The most watched process in Windows. Defenders: turn on Credential Guard."],
  pth: ["Pass the hash", "T1550.002", "A logon used a hash and no password.", "Put admins in Protected Users so NTLM is off for them."],
  winrm: ["Remote PowerShell session", "T1021.006", "A workstation opened WinRM to another machine.", "Only allow WinRM from admin machines."],
  psexec: ["Service created over SMB", "T1569.002", "A file was dropped in ADMIN$ and run as a service.", "PsExec is loud. Block SMB between workstations."],
  denied: ["Admin access refused", "T1021", "An account tried to administer a machine it has no rights on.", "Check who you are and where you are admin before you jump."],
  computers: ["Domain computers listed", "T1018", "One user asked the DC for every machine.", "Small, but it adds up."],
  admins: ["Admin groups listed", "T1069.002", "One user asked who the administrators are.", "Often in the first ten minutes of an attack."],
  shell: ["cmd.exe started by an odd parent", "T1059.003", "A program that never opens a console just did.", "Use built-in commands: they start no new process."],
  canary: ["Decoy file opened", "T1552.001", "passwords.xlsx is a trap. Nobody has a reason to open it.", "If it looks too good, it is. Defenders: plant one of these, it is free."],
};
const POINTS = { word: 15, odd: 20, regular: 25, chatty: 20, upload: 40, inject: 10, guard: 80, uac: 20, service: 50, token: 10, lsass: 75, pth: 30, winrm: 15, psexec: 50, denied: 30, computers: 5, admins: 10, shell: 15, canary: 70 };

export const HOSTS = {
  ws01: { ip: "10.13.37.51", egress: true, admins: ["j.ocelot", "t.manul"] },
  ws07: { ip: "10.13.37.57", egress: true, admins: ["t.manul"] },
  fs02: { ip: "10.13.37.22", egress: false, admins: ["b.caracal"] },
  dc01: { ip: "10.13.37.10", egress: false, admins: [] },
};
// pid, name, user, [from, to] when it only runs part of the day. web: normal to see it online.
const PROCESSES = {
  ws01: [[812, "lsass.exe", "SYSTEM"], [1340, "pawguard.exe", "SYSTEM"], [3120, "explorer.exe", "j.ocelot"], [4216, "chrome.exe", "j.ocelot"], [5588, "WINWORD.EXE", "j.ocelot", 0, 10 * 60 + 40], [6044, "notepad.exe", "j.ocelot"], [7312, "mmc.exe", "t.manul", 0, 12 * 60], [7940, "mmc.exe", "t.manul", 14 * 60, 15 * 60 + 30]],
  ws07: [[796, "lsass.exe", "SYSTEM"], [1288, "pawguard.exe", "SYSTEM"], [2904, "explorer.exe", "t.manul"], [3388, "msedge.exe", "t.manul"], [4720, "wsmprovhost.exe", "t.manul"], [5104, "powershell.exe", "b.caracal"]],
  fs02: [[744, "lsass.exe", "SYSTEM"], [1192, "pawguard.exe", "SYSTEM"], [2260, "backup.exe", "SYSTEM"], [3016, "wsmprovhost.exe", "b.caracal"]],
};
const BROWSERS = ["chrome.exe", "msedge.exe"];
const FILES = {
  ws01: {
    "c:\\users\\j.ocelot\\documents\\ticket-4471.txt": "From: t.manul (helpdesk)\nI'm connected to your PC all morning to fix the printer, don't reboot.\nIf I'm gone at noon I'll be back around 14:00.",
    "c:\\users\\j.ocelot\\desktop\\passwords.xlsx": "admin / hunter2",
  },
  ws07: { "c:\\users\\t.manul\\desktop\\handover.txt": "Research moved to FS02, D:\\Research.\nFS02 has no internet access, on purpose.\nI'm not admin there. b.caracal is, and keeps a PowerShell open on my PC to run the backups." },
  fs02: { "d:\\research\\readme.txt": "snowfall.zip: do not copy outside of Frostpaw.", [LOOT.path]: null },
};
const HOME = { ws01: "c:\\users\\j.ocelot", ws07: "c:\\users\\t.manul", fs02: "d:\\research" };

const clean = (path) => path.toLowerCase().replaceAll("/", "\\").replace(/\\+$/, "");
export const clock = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export class Game {
  constructor({ random = Math.random, on = () => {} } = {}) {
    this.random = random;
    this.on = on;
    this.t = START;
    this.over = null;
    this.alerts = [];
    this.creds = new Set();
    this.got = 0;
    this.sent = []; // [time, host, MB]
    this.hosts = Object.fromEntries(Object.keys(HOSTS).map((name) => [name, { score: 0, case: false, isolateAt: null, isolated: false }]));
    this.beacons = [];
    this.nextAudit = START + 30;
    this.add({ host: "ws01", user: "j.ocelot", pid: 5588, link: "https", sleep: 60, jitter: 0, high: false });
    this.plan = [[START + 12, () => this.checkProcess(this.beacons[0])]];
  }

  add(options) {
    const beacon = { id: this.beacons.length + 1, alive: true, token: null, parent: null, queue: [], gaps: [], rate: 10, download: null, seen: this.t, ...options };
    beacon.next = this.t + this.gap(beacon);
    this.beacons.push(beacon);
    return beacon;
  }
  gap(beacon) { return Math.max(1, beacon.sleep * (1 - (this.random() * beacon.jitter) / 100)) / 60; }
  processes(host) { return PROCESSES[host].filter(([, , , from = 0, to = Infinity]) => this.t >= from && this.t < to); }
  process(beacon) { return PROCESSES[beacon.host].find(([pid]) => pid === beacon.pid); }
  who(beacon) { return beacon.token ?? beacon.user; }
  say(beacon, text, kind = "") { this.on("output", { beacon, text, kind }); }
  children(beacon) { return this.beacons.filter((other) => other.alive && other.parent === beacon.id); }
  // The beacon that talks to the internet for this one.
  exit(beacon) {
    while (beacon && beacon.link === "smb") beacon = this.beacons.find((other) => other.id === beacon.parent && other.alive);
    return beacon ?? null;
  }

  alert(host, rule) {
    const target = this.hosts[host];
    if (target.isolated || this.over) return;
    const points = Math.round(POINTS[rule] * (target.case ? 1.3 : 1));
    target.score += points;
    this.alerts.push({ t: this.t, host, rule, points });
    this.on("alert", this.alerts.at(-1));
    // The worse it looks, the faster they pull the plug.
    const delay = target.score >= ISOLATE * 1.5 ? 1 + this.random() * 2 : 6 + this.random() * 6;
    if (target.isolateAt !== null) target.isolateAt = Math.min(target.isolateAt, this.t + delay);
    else if (target.score >= ISOLATE) {
      target.isolateAt = this.t + delay;
      this.on("soc", { host, text: `is about to be cut off the network` });
    } else if (target.score >= CASE && !target.case) this.on("soc", { host, text: "has an analyst looking at it" });
    if (target.score >= CASE) target.case = true;
  }
  checkProcess(beacon) {
    if (!beacon.alive || beacon.link !== "https") return;
    const name = this.process(beacon)[1];
    if (name === "WINWORD.EXE") this.alert(beacon.host, "word");
    else if (!BROWSERS.includes(name)) this.alert(beacon.host, "odd");
  }
  // Every half hour the SOC goes through the proxy logs. These are real statistics on real gaps.
  audit() {
    for (const beacon of this.beacons) {
      const { gaps } = beacon;
      beacon.gaps = [];
      if (!beacon.alive || beacon.link !== "https" || gaps.length < 6) continue;
      const mean = gaps.reduce((a, b) => a + b) / gaps.length;
      const spread = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length) / mean;
      if (spread < 0.06) this.alert(beacon.host, "regular");
      if (gaps.length > 120) this.alert(beacon.host, "chatty");
    }
  }

  // Volume is watched live: one alert over the limit, then one more for every 50 MB.
  upload(host, size) {
    const total = () => this.sent.filter(([t, from]) => from === host && t > this.t - 60).reduce((sum, [, , mb]) => sum + mb, 0);
    const level = (mb) => (mb > HOURLY ? 1 + Math.floor((mb - HOURLY) / 50) : 0);
    const before = level(total());
    this.sent.push([this.t, host, size]);
    if (level(total()) > before) this.alert(host, "upload");
  }

  lose(beacon, why) {
    if (!beacon.alive) return;
    beacon.alive = false;
    this.on("lost", { beacon, why });
    if (!this.beacons.some((other) => this.exit(other)?.alive && other.alive)) this.end("burned");
  }
  end(result) {
    if (this.over) return;
    this.over = result;
    this.on("end", result);
  }

  advance(minutes) {
    const until = this.t + minutes;
    while (!this.over && this.t < until) {
      const web = this.beacons.filter((beacon) => beacon.alive && beacon.link === "https");
      const cut = Object.values(this.hosts).map((host) => (host.isolated ? null : host.isolateAt)).filter((x) => x !== null);
      const closing = this.beacons.filter((beacon) => beacon.alive).map((beacon) => this.process(beacon)[4] ?? Infinity);
      const next = Math.min(until, END, this.nextAudit, ...web.map((beacon) => beacon.next), ...cut, ...closing, ...this.plan.map(([t]) => t));
      const passed = Math.max(0, next - this.t);
      for (const host of Object.values(this.hosts)) if (!host.case) host.score = Math.max(0, host.score - passed * FADE);
      this.t = Math.max(this.t, next);
      if (this.t >= END) { this.end("late"); break; }
      for (const [name, host] of Object.entries(this.hosts)) {
        if (host.isolateAt === null || host.isolated || this.t < host.isolateAt) continue;
        host.isolated = true;
        this.on("soc", { host: name, text: "is isolated" });
        for (const beacon of this.beacons) if (beacon.host === name) this.lose(beacon, "the host was isolated");
      }
      for (const beacon of this.beacons) if (beacon.alive && this.t >= (this.process(beacon)[4] ?? Infinity)) this.lose(beacon, `${this.process(beacon)[1]} was closed, and your beacon lived inside it`);
      const due = this.plan.filter(([t]) => t <= this.t);
      this.plan = this.plan.filter(([t]) => t > this.t);
      for (const [, action] of due) action();
      if (this.t >= this.nextAudit) { this.audit(); this.nextAudit += 30; }
      for (const beacon of web) if (beacon.alive && beacon.next <= this.t && !this.over) this.checkIn(beacon);
    }
  }

  checkIn(beacon) {
    beacon.gaps.push(this.t - beacon.seen);
    this.contact(beacon);
    const gap = this.gap(beacon);
    beacon.next = this.t + gap;
    this.on("checkin", beacon);
  }
  contact(beacon) {
    const waited = this.t - beacon.seen;
    beacon.seen = this.t;
    const queue = beacon.queue;
    beacon.queue = [];
    for (const task of queue) {
      if (!beacon.alive || this.over) break;
      this.on("task", { beacon, line: task.line });
      task.run();
    }
    if (beacon.alive && beacon.download && !this.over) {
      const size = Math.min(beacon.rate, waited * LINE, LOOT.size - beacon.download.done);
      beacon.download.done += size;
      this.got = Math.max(this.got, beacon.download.done);
      this.upload(this.exit(beacon).host, size);
      if (beacon.download.done >= LOOT.size - 0.001) {
        beacon.download = null;
        this.say(beacon, "[+] snowfall.zip: download complete", "good");
        this.end("won");
        return;
      }
    }
    for (const child of this.children(beacon)) this.contact(child);
  }

  // Returns an error text, or nothing when the task is queued.
  task(beacon, line, words) {
    if (this.over) return "The operation is over. Type reset to start again.";
    if (!beacon.alive) return "This beacon is gone. Pick another one.";
    const [name, ...args] = words;
    const run = TASKS[name].call(this, beacon, args);
    if (typeof run === "string") return run;
    if (!this.exit(beacon)) return "This beacon has lost its link. Use link from another beacon to get it back.";
    beacon.queue.push({ line, run });
  }
}

const inside = (host, path) => {
  const found = new Map();
  for (const file of Object.keys(FILES[host])) {
    if (!file.startsWith(`${path}\\`)) continue;
    const [name, ...more] = file.slice(path.length + 1).split("\\");
    found.set(name, more.length ? "dir " : file === LOOT.path ? `${LOOT.size} MB` : "file");
  }
  return found;
};
// Reads a path that may be local, relative or \\host\c$\...
const resolve = (beacon, text = "") => {
  const path = clean(text);
  const share = /^\\\\([^\\]+)\\([a-z])\$(.*)$/.exec(path);
  if (share) return { host: share[1].split(".")[0], path: `${share[2]}:${share[3]}` };
  return { host: beacon.host, path: !path || path === "." ? HOME[beacon.host] : /^[a-z]:/.test(path) ? path : `${HOME[beacon.host]}\\${path}` };
};

const TASKS = {
  sleep(beacon, [seconds, jitter = "0"]) {
    const s = Number(seconds), j = Number(String(jitter).replace("%", ""));
    if (seconds === undefined || !(s >= 0 && s <= 7200) || !(j >= 0 && j <= 99)) return "usage: sleep <seconds, up to 7200> [jitter, 0 to 99]";
    if (beacon.link === "smb") return "An SMB beacon answers when its parent does. Set the sleep on the parent.";
    return () => { beacon.sleep = s; beacon.jitter = j; this.say(beacon, `[*] Sleeping ${s}s with ${j}% jitter`); };
  },
  rate(beacon, [size]) {
    const mb = Number(size);
    if (!(mb >= 1 && mb <= 100)) return "usage: rate <MB sent at each check-in, 1 to 100>";
    return () => { beacon.rate = mb; this.say(beacon, `[*] Downloads send ${mb} MB per check-in`); };
  },
  getuid(beacon) {
    return () => this.say(beacon, `[*] You are frostpaw\\${this.who(beacon)}${beacon.token ? ` (token, really ${beacon.user})` : ""}, ${beacon.high ? "high" : "medium"} integrity`);
  },
  ps(beacon) {
    return () => this.say(beacon, ["  PID  Name              User", ...this.processes(beacon.host).map(([pid, name, user]) => `${String(pid).padStart(5)}  ${name.padEnd(16)}  ${user}${pid === beacon.pid ? "   <- you" : ""}`)].join("\n"));
  },
  ls(beacon, args) {
    const { host, path } = resolve(beacon, args.join(" "));
    return () => {
      if (!FILES[host] || (host !== beacon.host && !HOSTS[host].admins.includes(this.who(beacon)))) return this.say(beacon, `[-] Access denied on ${host}`, "bad");
      const found = inside(host, path);
      this.say(beacon, found.size ? `${path}\n${[...found].map(([name, kind]) => `  ${kind.padEnd(7)} ${name}`).join("\n")}` : `[-] Nothing in ${path}`);
    };
  },
  cat(beacon, args) {
    if (!args.length) return "usage: cat <file>";
    const { host, path } = resolve(beacon, args.join(" "));
    return () => {
      if (!FILES[host] || !(path in FILES[host]) || (host !== beacon.host && !HOSTS[host].admins.includes(this.who(beacon)))) return this.say(beacon, "[-] Can't read that file", "bad");
      if (path === LOOT.path) return this.say(beacon, "[-] That is a big archive. Use download.", "bad");
      this.say(beacon, FILES[host][path]);
      if (path.endsWith("passwords.xlsx")) this.alert(host, "canary");
    };
  },
  net(beacon, [what]) {
    if (!["computers", "admins"].includes(what)) return "usage: net computers, or net admins";
    return () => {
      this.alert(beacon.host, what);
      this.say(beacon, what === "computers"
        ? "WS01  10.13.37.51  workstation, j.ocelot\nWS07  10.13.37.57  workstation, t.manul (helpdesk)\nFS02  10.13.37.22  file server\nDC01  10.13.37.10  domain controller"
        : "Workstation admins  t.manul\nServer admins       b.caracal\nDomain Admins       adm_irbis (last logon: never)");
    };
  },
  inject(beacon, [pid]) {
    if (!/^\d+$/.test(pid ?? "")) return "usage: inject <pid>. List them with ps.";
    return () => {
      const found = this.processes(beacon.host).find(([id]) => id === Number(pid));
      if (!found) return this.say(beacon, "[-] No such process", "bad");
      const [id, name, user] = found;
      if (name === "pawguard.exe") { this.alert(beacon.host, "guard"); return this.say(beacon, "[-] Access denied. That was the EDR.", "bad"); }
      if (user !== beacon.user && !beacon.high) return this.say(beacon, "[-] Access denied. That process belongs to someone else, you need high integrity.", "bad");
      this.alert(beacon.host, name === "lsass.exe" ? "lsass" : "inject");
      beacon.pid = id;
      if (user !== "SYSTEM") beacon.user = user;
      this.say(beacon, `[+] Now living in ${name} (${id})`, "good");
      this.plan.push([this.t + 12, () => beacon.pid === id && this.checkProcess(beacon)]);
    };
  },
  elevate(beacon, [how]) {
    if (!["uac", "service"].includes(how)) return "usage: elevate uac, or elevate service";
    return () => {
      if (beacon.high) return this.say(beacon, "[*] Already at high integrity");
      this.alert(beacon.host, how);
      beacon.high = true;
      this.say(beacon, "[+] High integrity", "good");
    };
  },
  steal_token(beacon, [pid]) {
    if (!/^\d+$/.test(pid ?? "")) return "usage: steal_token <pid>. List them with ps.";
    return () => {
      const found = this.processes(beacon.host).find(([id]) => id === Number(pid));
      if (!found) return this.say(beacon, "[-] No such process", "bad");
      if (!beacon.high) return this.say(beacon, "[-] Access denied. You need high integrity.", "bad");
      if (found[2] === "SYSTEM") return this.say(beacon, "[-] SYSTEM is nobody on the network. Pick a person.", "bad");
      this.alert(beacon.host, "token");
      beacon.token = found[2];
      this.say(beacon, `[+] Impersonating frostpaw\\${found[2]}`, "good");
    };
  },
  rev2self(beacon) { return () => { beacon.token = null; this.say(beacon, `[*] Back to frostpaw\\${beacon.user}`); }; },
  logonpasswords(beacon) {
    return () => {
      if (!beacon.high) return this.say(beacon, "[-] Access denied. You need high integrity.", "bad");
      this.alert(beacon.host, "lsass");
      const users = [...new Set(this.processes(beacon.host).map(([, , user]) => user))].filter((user) => user !== "SYSTEM");
      for (const user of users) this.creds.add(user);
      this.say(beacon, `${users.map((user) => `frostpaw\\${user}  NTLM found`).join("\n")}\n[*] Use them with pth <user>`);
    };
  },
  pth(beacon, [user]) {
    if (!user) return "usage: pth <user>";
    return () => {
      if (!this.creds.has(user.toLowerCase())) return this.say(beacon, "[-] You don't have that hash", "bad");
      if (!beacon.high) return this.say(beacon, "[-] You need high integrity.", "bad");
      this.alert(beacon.host, "pth");
      beacon.token = user.toLowerCase();
      this.say(beacon, `[+] Acting as frostpaw\\${beacon.token}`, "good");
    };
  },
  jump(beacon, [how, to = "", link = ""]) {
    const host = to.toLowerCase().split(".")[0];
    if (!["winrm", "psexec"].includes(how) || !HOSTS[host] || !["https", "smb"].includes(link)) return "usage: jump winrm|psexec <host> https|smb";
    return () => {
      const user = this.who(beacon);
      if (this.hosts[host].isolated) return this.say(beacon, `[-] ${host.toUpperCase()} doesn't answer`, "bad");
      if (!HOSTS[host].admins.includes(user)) {
        this.alert(host, "denied");
        return this.say(beacon, `[-] Access denied: ${user} is not an administrator of ${host.toUpperCase()}`, "bad");
      }
      this.alert(host, how);
      if (link === "https" && !HOSTS[host].egress) return this.say(beacon, `[-] Started on ${host.toUpperCase()}, but it never called back. No internet access there?`, "bad");
      const shell = PROCESSES[host].find(([, name]) => name === "wsmprovhost.exe") ?? PROCESSES[host].find(([, name]) => name === "explorer.exe");
      const child = this.add({ host, user, pid: shell[0], link, high: true, parent: link === "smb" ? beacon.id : null, sleep: beacon.sleep, jitter: beacon.jitter });
      this.say(beacon, `[+] New beacon on ${host.toUpperCase()} as frostpaw\\${user}`, "good");
      this.on("beacon", child);
      if (link === "https") this.plan.push([this.t + 12, () => child.pid === shell[0] && this.checkProcess(child)]);
    };
  },
  link(beacon, [to = ""]) {
    const host = to.toLowerCase().split(".")[0];
    if (!HOSTS[host]) return "usage: link <host>";
    return () => {
      const orphan = this.beacons.find((other) => other.alive && other.link === "smb" && other.host === host && !this.exit(other));
      if (!orphan) return this.say(beacon, "[-] No beacon is waiting there", "bad");
      orphan.parent = beacon.id;
      this.say(beacon, `[+] Linked to ${host.toUpperCase()}`, "good");
    };
  },
  download(beacon, args) {
    if (!args.length) return "usage: download <file>";
    const { host, path } = resolve(beacon, args.join(" "));
    return () => {
      if (path !== LOOT.path || host !== beacon.host) return this.say(beacon, "[-] Not worth it, or not on this machine", "bad");
      beacon.download ??= { done: 0 };
      this.say(beacon, `[*] Downloading snowfall.zip, ${LOOT.size} MB, ${beacon.rate} MB per check-in`);
    };
  },
  shell(beacon, args) {
    const command = args.join(" ").toLowerCase();
    if (!command) return "usage: shell <command>";
    return () => {
      this.alert(beacon.host, "shell");
      this.say(beacon, { whoami: `frostpaw\\${beacon.user}`, hostname: beacon.host.toUpperCase(), ipconfig: `IPv4 Address . . . : ${HOSTS[beacon.host].ip}` }[command] ?? `'${args[0]}' is not recognized as a command.`);
    };
  },
  exit(beacon) { return () => { this.say(beacon, "[*] Beacon stopped"); this.lose(beacon, "you stopped it"); }; },
};
export const COMMANDS = Object.keys(TASKS);

export const hint = (game) => {
  const alive = game.beacons.filter((beacon) => beacon.alive);
  const on = (host) => alive.find((beacon) => beacon.host === host);
  const first = on("ws01"), second = on("ws07"), server = on("fs02");
  if (server && !game.exit(server)) return "Your FS02 beacon has no way out any more. From a live beacon: link fs02";
  if (server?.download) return `Now be patient. Under ${HOURLY} MB an hour, nobody notices. Change it with rate, or with sleep on the parent.`;
  if (server) return "The archive is in D:\\Research. Before you download, do the maths: rate times check-ins per hour.";
  if (second?.token === "b.caracal") return "You are a server admin now. FS02 has no internet, so give it an SMB beacon: jump winrm fs02 smb";
  if (second) return "Look at who else has a process on WS07, then take their token.";
  if (first && game.process(first)[1] === "WINWORD.EXE") return "Your beacon lives in Word. When the user closes it, you are out. Try ps, then inject into something that is always open and often online.";
  if (first && first.jitter < 25) return "A request every 60 seconds exactly is a signature. Try sleep 90 40.";
  if (first && first.token === "t.manul") return "t.manul is admin on the workstations. WinRM is quieter than PsExec: jump winrm ws07 smb";
  if (first && !first.high) return "Someone from the helpdesk has a process on this machine. To take their token you need high integrity: elevate uac";
  if (first) return game.processes("ws01").some(([, , user]) => user === "t.manul") ? "Run ps, find t.manul's process, and use steal_token on it." : "The helpdesk is gone for now. Read the ticket in documents to know when they come back.";
  return "Only one way left: work with the beacons you still have.";
};
