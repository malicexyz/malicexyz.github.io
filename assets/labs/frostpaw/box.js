import { ntHash, parseTicket, opensTicket, unseal, sha256 } from "./crypto.js";

const here = new URL(".", import.meta.url);
const $ = (id) => document.getElementById(id);
const screen = $("screen"), form = $("prompt"), input = $("command"), label = $("where");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// ---------- the network ----------
const DOMAIN = "frostpaw.test";
const HOSTS = {
  dc01: { ip: "10.13.37.10", ports: [[53, "domain", "Simple DNS Plus"], [88, "kerberos-sec", "Microsoft Windows Kerberos"], [135, "msrpc", "Microsoft Windows RPC"], [139, "netbios-ssn", "Microsoft Windows netbios-ssn"], [389, "ldap", `Microsoft Windows Active Directory LDAP (Domain: ${DOMAIN})`], [445, "microsoft-ds", ""], [464, "kpasswd5", ""], [636, "ldapssl", ""], [3268, "ldap", `Microsoft Windows Active Directory LDAP (Domain: ${DOMAIN})`], [5985, "http", "Microsoft HTTPAPI httpd 2.0"]] },
  fs01: { ip: "10.13.37.20", ports: [[135, "msrpc", "Microsoft Windows RPC"], [139, "netbios-ssn", "Microsoft Windows netbios-ssn"], [445, "microsoft-ds", ""], [1433, "ms-sql-s", "Microsoft SQL Server 2019"], [5985, "http", "Microsoft HTTPAPI httpd 2.0"]] },
};
const PEOPLE = ["a.pallas", "b.caracal", "j.ocelot", "m.lynx", "s.serval", "t.manul"];
const SHARE = {
  "welcome.txt": "Welcome to Frostpaw!\n\nYour first password is FreshSnow2026!\nPlease change it on day one. We never check, but please do.\n\n- IT",
  "users.txt": PEOPLE.join("\n"),
};
const SHARES = {
  fs01: [["ADMIN$", "Remote Admin"], ["C$", "Default share"], ["IPC$", "Remote IPC"], ["onboarding", "New starters"]],
  dc01: [["ADMIN$", "Remote Admin"], ["C$", "Default share"], ["IPC$", "Remote IPC"], ["NETLOGON", "Logon server share"], ["SYSVOL", "Logon server share"]],
};
const ADMINS = { fs01: ["svc_sql", "adm_irbis"], dc01: ["adm_irbis"] };

const findHost = (text = "") => {
  const name = text.toLowerCase().replace(/^\/+|\/+$/g, "").replace(`.${DOMAIN}`, "");
  return Object.keys(HOSTS).find((host) => host === name || HOSTS[host].ip === name);
};

// ---------- saved progress ----------
const SAVE = "frostpaw";
const README = "Target: the Frostpaw domain, 10.13.37.0/24\nGoal: become Domain Admin. Two flags, user.txt and root.txt.\n\nStart by looking around: nmap 10.13.37.0/24";
const fresh = () => ({ files: { "readme.txt": README }, steps: [], events: [], hints: {} });
let state = fresh();
try { state = { ...state, ...JSON.parse(localStorage.getItem(SAVE)) }; } catch {}
const save = () => { try { localStorage.setItem(SAVE, JSON.stringify(state)); } catch {} };

const STEPS = ["scan", "share", "foothold", "roast", "crack", "user", "domain", "root"];
const CHEERS = { scan: "sniff sniff", share: "ooh, files", foothold: "we're in!", roast: "smells good", crack: "crunch!", user: "mlem", domain: "big cat now", root: "*chuff*!!" };
const bubble = document.querySelector(".bubble");
const paintSteps = () => {
  for (const item of document.querySelectorAll("[data-step]")) item.classList.toggle("done", state.steps.includes(item.dataset.step));
};
const reach = (step) => {
  if (state.steps.includes(step)) return;
  state.steps.push(step);
  save();
  paintSteps();
  if (bubble) {
    bubble.textContent = CHEERS[step];
    setTimeout(() => { if (bubble.textContent === CHEERS[step]) bubble.textContent = ""; }, 4000);
  }
};
// What the defenders would have seen, shown by `report`.
const noise = (event) => {
  if (!state.events.includes(event)) state.events.push(event);
  save();
};

// ---------- output ----------
const print = (text = "", kind = "") => {
  const line = document.createElement("div");
  line.textContent = text || " ";
  if (kind) line.className = kind;
  screen.append(line);
  screen.scrollTop = screen.scrollHeight;
  return line;
};
const type = async (text, kind, pause = 25) => {
  for (const line of text.split("\n")) {
    print(line, kind);
    await wait(pause);
  }
};
const fail = (text) => print(text, "bad");

// ---------- logins ----------
let vault;
const loadVault = async () => (vault ||= await (await fetch(new URL("data.json", here))).json());
const opened = {};
const login = async (user, hash) => {
  const id = `${user}:${hash}`;
  if (!(id in opened)) {
    const { users } = await loadVault();
    opened[id] = Object.hasOwn(users, user) ? await unseal(users[user], user, hash) : null;
  }
  if (opened[id] && user === "m.lynx") reach("foothold");
  return opened[id];
};
const isAdmin = (user, host) => ADMINS[host].includes(user);

// ---------- command line ----------
// Joins quoted pieces that touch, so user:'pass' stays one word.
const words = (line) => {
  const out = [];
  let word = null, quote = "";
  for (const char of line) {
    if (quote) char === quote ? (quote = "") : (word += char);
    else if (char === '"' || char === "'") { quote = char; word ??= ""; }
    else if (/\s/.test(char)) { if (word !== null) out.push(word); word = null; }
    else word = (word ?? "") + char;
  }
  if (word !== null) out.push(word);
  return out;
};
const parse = (args, withValue) => {
  const flags = {}, rest = [];
  for (let i = 0; i < args.length; i++) {
    const [name, inline] = args[i].startsWith("--") ? args[i].split(/=(.*)/s) : [args[i]];
    if (!name.startsWith("-")) rest.push(name);
    else flags[name] = inline ?? (withValue.includes(name) ? args[++i] ?? "" : true);
  }
  return { flags, rest };
};
const lastHash = (text) => text.split(":").pop().toLowerCase();
// domain/user:password@host, the impacket way
const target = (text = "", flags = {}) => {
  const at = text.lastIndexOf("@");
  const who = at < 0 ? text : text.slice(0, at);
  const [, domain, user, password] = /^(?:([^/:]*)[/\\])?([^:]*)(?::(.*))?$/s.exec(who) || [];
  return { domain, user: (user || "").toLowerCase(), hash: flags["-hashes"] ? lastHash(flags["-hashes"]) : password !== undefined ? ntHash(password) : null, host: at < 0 ? undefined : findHost(text.slice(at + 1)), hostText: at < 0 ? "" : text.slice(at + 1) };
};
const BANNER = "Impacket v0.12.0 - Copyright Fortra, LLC and its affiliated companies\n";
const column = (text, width) => String(text).padEnd(width);

let shell = null; // null: your own machine. Otherwise { kind: "smb" | "win", ... }

const winPath = (path = "") => {
  const full = /^[a-z]:/i.test(path) ? path : path.startsWith("\\") ? `C:${path}` : `${shell.cwd}\\${path}`;
  const parts = [];
  for (const part of full.replaceAll("/", "\\").split("\\")) {
    if (part === "..") parts.length > 1 && parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("\\");
};
const openShell = async (host, user, hash) => {
  const loot = await login(user, hash);
  shell = { kind: "win", host, user, files: loot[host], cwd: user === "adm_irbis" && host === "fs01" ? "C:\\Users\\svc_sql" : `C:\\Users\\${user}` };
  if (host === "dc01") reach("domain");
  print(`Shell on ${host.toUpperCase()} as frostpaw\\${user}. Type exit to leave.`, "good");
};

const remote = (tool, start, event) => async (args) => {
  const { flags, rest } = parse(args, ["-hashes", "-dc-ip"]);
  const to = target(rest[0], flags);
  if (!rest[0] || !to.hostText) return print(`usage: ${tool} ${DOMAIN}/user:'password'@host`);
  print(BANNER);
  if (!to.host) return fail(`[-] Could not connect to ${to.hostText}: no route to host`);
  if (!to.hash) return fail("[-] No password given. Put it inline: user:'password'@host");
  if (!(await login(to.user, to.hash))) return fail("[-] SMB SessionError: STATUS_LOGON_FAILURE");
  if (!isAdmin(to.user, to.host)) return fail("[-] rpc_s_access_denied. This account is not an administrator there.");
  await start(to);
  noise(event);
};

const nxc = async (args) => {
  const [protocol, ...more] = args;
  const { flags, rest } = parse(more, ["-u", "-p", "-H", "-d", "--kerberoasting"]);
  if (!["smb", "winrm", "ldap"].includes(protocol) || !rest.length) return print("usage: nxc smb|ldap|winrm <host> -u <user or file> -p <password or file> [--shares] [--users]");
  const hosts = rest[0] === "10.13.37.0/24" ? Object.keys(HOSTS) : rest.map(findHost);
  const list = (value) => (state.files[value] !== undefined ? state.files[value].split("\n").map((x) => x.trim()).filter(Boolean) : [value]);
  for (const host of hosts) {
    if (!host) { fail(`[-] ${rest[0]}: host not found`); continue; }
    const say = (text, kind) => print(`${column(protocol.toUpperCase(), 7)} ${HOSTS[host].ip}  ${column({ smb: 445, ldap: 389, winrm: 5985 }[protocol], 5)} ${host.toUpperCase()}  ${text}`, kind);
    if (protocol === "ldap" && host !== "dc01") { fail(`[-] ${host}: port 389 is closed`); continue; }
    say(`[*] Windows Server 2022 Build 20348 x64 (name:${host.toUpperCase()}) (domain:${DOMAIN}) (signing:${host === "dc01" ? "True" : "False"})`);
    if (flags["-u"] === undefined) continue;
    const users = flags["-u"] === "" ? [""] : list(flags["-u"]);
    const secrets = flags["-H"] ? list(flags["-H"]).map((x) => [x, lastHash(x)]) : list(flags["-p"] ?? "").map((x) => [x, ntHash(x)]);
    let failures = 0, inside = null;
    attempts: for (const [shown, hash] of secrets) {
      for (const name of users) {
        const user = name.toLowerCase().replace(/^.*[\\/]/, "");
        if (!user || user === "guest") {
          if (host === "dc01") say(`[-] ${DOMAIN}\\${user}: STATUS_ACCESS_DENIED`, "bad");
          else { say(`[+] ${DOMAIN}\\${user}: (Guest)`, "good"); inside = "guest"; noise("guest"); }
          continue;
        }
        if (await login(user, hash)) {
          say(`[+] ${DOMAIN}\\${user}:${shown}${isAdmin(user, host) ? " (Pwn3d!)" : ""}`, "good");
          inside = user;
          if (!flags["--continue-on-success"]) break attempts;
        } else {
          failures++;
          say(`[-] ${DOMAIN}\\${user}:${shown} STATUS_LOGON_FAILURE`, "bad");
        }
        await wait(20);
      }
    }
    if (failures > 2) noise("spray");
    if (!inside) continue;
    if (flags["--shares"]) {
      say("Share        Permissions   Remark");
      for (const [share, remark] of SHARES[host]) {
        const admin = isAdmin(inside, host);
        const rights = share === "onboarding" || ((share === "SYSVOL" || share === "NETLOGON") && inside !== "guest") || share === "IPC$" ? "READ" : admin ? "READ,WRITE" : "";
        say(`${column(share, 12)} ${column(rights, 13)} ${remark}`);
      }
    }
    if (flags["--users"]) {
      if (host !== "dc01" || inside === "guest") say("[-] No domain users here, ask the DC", "bad");
      else for (const user of [...PEOPLE, "svc_sql", "svc_web", "adm_irbis"]) say(user);
    }
    if (flags["--kerberoasting"] !== undefined) say(`[*] Use GetUserSPNs here: impacket-GetUserSPNs ${DOMAIN}/user:'password' -dc-ip ${HOSTS.dc01.ip} -request`);
  }
};

const ALERTS = [
  ["guest", "MEDIUM", "Guest access to a file share", "FS01, 4624 type 3 as Guest, then 5140 on \\\\FS01\\onboarding", "Turn off the Guest account and stop writing passwords in files."],
  ["spray", "HIGH", "Password spraying", "Many 4625 in a row, one source, one try per user", "Random first passwords, changed at first logon. Alert on one source failing for many accounts."],
  ["roast", "HIGH", "Kerberoasting", "DC01, 4769 with ticket encryption 0x17 (RC4), two services in one second", "Use gMSA accounts, turn off RC4, and plant a fake SPN account: any 4769 on it is an attacker."],
  ["psexec", "CRITICAL", "Remote service created (PsExec)", "7045, new service with a random name, running as SYSTEM", "Limit who is local admin, and block SMB between machines that don't need it."],
  ["wmiexec", "HIGH", "Remote execution through WMI", "4688, WmiPrvSE.exe starting cmd.exe", "Alert on WmiPrvSE.exe starting a shell."],
  ["winrm", "MEDIUM", "Remote PowerShell session", "4624 type 3, then wsmprovhost.exe", "Only allow WinRM from an admin workstation."],
  ["secrets", "CRITICAL", "Registry secrets dumped", "7036 RemoteRegistry started, 5145 on the winreg pipe", "Never run a service as a Domain Admin: its password sits in the registry in a readable form."],
  ["dcsync", "CRITICAL", "DCSync", "4662, directory replication asked by something that isn't a DC", "Alert on every replication request that doesn't come from a DC."],
  ["da", "CRITICAL", "Domain Admin logon from an unknown machine", "DC01, 4672 for adm_irbis", "Tiering: Domain Admins only log on to domain controllers."],
];

const HINTS = {
  scan: ["Start with the readme, then look at what is alive: nmap 10.13.37.0/24"],
  share: ["FS01 has SMB open. Some shares don't ask who you are.", "smbclient -L //fs01 -N, then smbclient //fs01/onboarding -N, and get both files."],
  foothold: ["You have a list of users and a first password. Someone never changed it.", "nxc smb dc01 -u users.txt -p 'the password from welcome.txt'"],
  roast: ["Any domain user can ask for a ticket to a service account. That ticket is encrypted with the account's password.", `impacket-GetUserSPNs ${DOMAIN}/user:'password' -dc-ip ${HOSTS.dc01.ip} -request -outputfile hashes.txt`],
  crack: ["Etype 23 tickets are mode 13100 in hashcat. You already have a wordlist.", "hashcat -m 13100 hashes.txt snowyou.txt"],
  user: ["Where is svc_sql an administrator? nxc tells you with (Pwn3d!).", "evil-winrm -i fs01 -u svc_sql -p 'password', then look on the desktop."],
  domain: ["You are admin on FS01. Services that run as a user keep that user's password on the machine.", `impacket-secretsdump ${DOMAIN}/svc_sql:'password'@fs01, then read the LSA secrets.`],
  root: ["You are on the DC. Whose desktop would have the last flag?", "type C:\\Users\\Administrator\\Desktop\\root.txt"],
};

const commands = {
  help() {
    print("Look around      nmap, nxc, smbclient\nKerberos         impacket-GetUserSPNs\nCrack            hashcat\nGet in           evil-winrm, impacket-psexec, impacket-wmiexec\nLoot             impacket-secretsdump\nLocal            ls, cat, clear, history\nThis lab         hint, report, reset\n\nTab completes, the arrows go through your history.".trim());
  },
  hint() {
    const step = STEPS.find((x) => !state.steps.includes(x));
    if (!step) return print("Nothing left to find. Try report to see what the blue team saw.");
    const level = Math.min(state.hints[step] ?? 0, HINTS[step].length - 1);
    print(HINTS[step][level], "note");
    if (level < HINTS[step].length - 1) print("Type hint again for the full command.");
    state.hints[step] = level + 1;
    save();
  },
  ls() { print(Object.keys(files()).sort().join("  ")); },
  async cat(args) {
    if (!args.length) return print("usage: cat <file>");
    for (const name of args) {
      if (name === "snowyou.txt") { print(`${(await wordlist()).slice(0, 8).join("\n")}\n[...] a lot more words`); continue; }
      state.files[name] === undefined ? fail(`cat: ${name}: No such file or directory`) : print(state.files[name]);
    }
  },
  clear() { screen.textContent = ""; },
  history() { past.forEach((line, i) => print(`${String(i + 1).padStart(4)}  ${line}`)); },
  whoami() { print("snep"); },
  id() { print("uid=1000(snep) gid=1000(snep) groups=1000(snep),27(sudo)"); },
  pwd() { print("/home/snep"); },
  exit() { print("There is no way out but root."); },
  ping(args) { const host = findHost(args.at(-1)); host ? print(`64 bytes from ${HOSTS[host].ip}: icmp_seq=1 ttl=127 time=0.42 ms`) : fail("ping: no answer"); },
  async nmap(args) {
    const { rest } = parse(args, ["-p", "-oN", "-oA", "-T", "--min-rate"]);
    const hosts = [...new Set(rest.flatMap((x) => (/^10\.13\.37\.(0\/24|\*|0-255|1-254)$/.test(x) ? Object.keys(HOSTS) : findHost(x) ?? [])))];
    if (!rest.length) return print("usage: nmap [options] <target>");
    print("Starting Nmap 7.95 ( https://nmap.org )");
    await wait(500);
    for (const host of hosts) {
      print(`Nmap scan report for ${host}.${DOMAIN} (${HOSTS[host].ip})`);
      await type(["PORT      STATE  SERVICE        VERSION", ...HOSTS[host].ports.map(([port, name, version]) => `${column(`${port}/tcp`, 9)} open   ${column(name, 14)} ${version}`)].join("\n"));
      print();
    }
    print(`Nmap done: ${hosts.length} ${hosts.length === 1 ? "host" : "hosts"} up`);
    if (hosts.length) reach("scan");
  },
  async smbclient(args) {
    const { flags, rest } = parse(args, ["-L", "-U"]);
    const place = (typeof flags["-L"] === "string" ? flags["-L"] : rest[0] ?? "").replaceAll("\\", "/");
    const [hostText, share] = place.replace(/^\/+/, "").split("/");
    const host = findHost(hostText);
    if (!place) return print("usage: smbclient -L //host -N, or smbclient //host/share -N");
    if (!host) return fail(`do_connect: Connection to ${hostText} failed (NT_STATUS_HOST_UNREACHABLE)`);
    let user = "guest";
    if (flags["-U"]) {
      const who = target(flags["-U"].replace("%", ":"));
      if (!who.hash || !(await login(who.user, who.hash))) return fail("session setup failed: NT_STATUS_LOGON_FAILURE");
      user = who.user;
    } else if (host === "dc01") return fail("session setup failed: NT_STATUS_ACCESS_DENIED");
    else noise("guest");
    if (flags["-L"] || !share) {
      print(`\n        Sharename       Type      Comment\n        ---------       ----      -------`);
      for (const [name, remark] of SHARES[host]) print(`        ${column(name, 15)} ${column(name === "IPC$" ? "IPC" : "Disk", 9)} ${remark}`);
      return;
    }
    const known = SHARES[host].find(([name]) => name.toLowerCase() === share.toLowerCase());
    if (!known) return fail("tree connect failed: NT_STATUS_BAD_NETWORK_NAME");
    if (known[0].endsWith("$") && !isAdmin(user, host)) return fail("tree connect failed: NT_STATUS_ACCESS_DENIED");
    shell = { kind: "smb", files: known[0] === "onboarding" ? SHARE : {} };
    print('Try "help" to get a list of possible commands.');
  },
  nxc,
  async getuserspns(args) {
    const { flags, rest } = parse(args, ["-dc-ip", "-hashes", "-outputfile", "-request-user", "-dc-host"]);
    if (!rest[0]) return print(`usage: impacket-GetUserSPNs ${DOMAIN}/user:'password' -dc-ip ${HOSTS.dc01.ip} -request [-outputfile hashes.txt]`);
    print(BANNER);
    const who = target(rest[0], flags);
    if (flags["-dc-ip"] && findHost(flags["-dc-ip"]) !== "dc01") return fail(`[-] Kerberos: no answer from ${flags["-dc-ip"]}`);
    if (!who.hash) return fail("[-] No password given. Put it inline: user:'password'");
    if (!(await login(who.user, who.hash))) return fail("[-] invalidCredentials: 52e, v4f7c");
    const wanted = (flags["-request-user"] || "").toLowerCase();
    await type("ServicePrincipalName              Name     PasswordLastSet      Encryption\n--------------------------------  -------  -------------------  ----------\nMSSQLSvc/fs01.frostpaw.test:1433  svc_sql  2023-02-14 09:12:44  RC4\nHTTP/intranet.frostpaw.test       svc_web  2026-11-03 16:40:02  RC4");
    if (!flags["-request"] && !wanted && !flags["-outputfile"]) return print("\nAdd -request to ask for the tickets.");
    const lynx = await login(who.user, who.hash);
    if (!lynx.hashes) return print("\nYou already have better than these. Move on!");
    const hashes = Object.entries(lynx.hashes).filter(([user]) => !wanted || user === wanted).map(([, hash]) => hash);
    print();
    if (!hashes.length) return fail("[-] No entries found!");
    noise("roast");
    const file = flags["-outputfile"];
    if (typeof file === "string" && file) print(`[*] Tickets saved to ${file}`);
    else { hashes.forEach((hash) => print(hash, "hash")); print("\n[*] Also saved to hashes.txt for you"); }
    state.files[file || "hashes.txt"] = hashes.join("\n");
    reach("roast");
  },
  async hashcat(args) {
    const { flags, rest } = parse(args, ["-m", "-a", "-o", "-r", "-w", "--wordlist", "--format"]);
    const [file, list = flags["--wordlist"]] = rest;
    if (!file) return print("usage: hashcat -m 13100 <hash file> <wordlist>");
    const text = state.files[file] ?? (file.startsWith("$krb5tgs$") ? file : undefined);
    if (text === undefined) return fail(`${file}: No such file or directory`);
    if (flags["-m"] !== undefined && flags["-m"] !== "13100") return fail(`Hash mode ${flags["-m"]} doesn't match. These are Kerberos 5, etype 23, TGS-REP.`);
    if (!list) return fail("Which wordlist? You have snowyou.txt");
    if (!/(^|\/)snowyou\.txt$/.test(list)) return fail(/rockyou/.test(list) ? "rockyou.txt melted. Use snowyou.txt" : `${list}: No such file or directory`);
    const tickets = text.split("\n").map(parseTicket).filter(Boolean);
    if (!tickets.length) return fail("No hashes loaded.");
    const all = await wordlist();
    print("hashcat (v6.2.6) starting\n\nHash.Mode: 13100 (Kerberos 5, etype 23, TGS-REP)");
    const status = print("");
    const began = performance.now();
    let cracked = 0, tried = 0;
    for (const ticket of tickets) {
      for (let i = 0; i < all.length; i++) {
        tried++;
        if (opensTicket(ticket, all[i])) {
          cracked++;
          print(`$krb5tgs$23$*${ticket.user}$FROSTPAW.TEST*...:${all[i]}`, "good");
          break;
        }
        if (i % 40 === 0) {
          status.textContent = `Progress: ${ticket.user}, ${i}/${all.length}  Trying: ${all[i]}`;
          await wait(12);
        }
      }
    }
    status.textContent = `Speed: ${Math.round(tried / ((performance.now() - began) / 1000))} H/s, really computed in your browser`;
    print(`Recovered: ${cracked}/${tickets.length}`);
    if (cracked < tickets.length) print("The other one holds. A long random password beats any wordlist.");
    if (cracked) reach("crack");
  },
  psexec: remote("impacket-psexec", async (to) => {
    await type(`[*] Requesting shares on ${HOSTS[to.host].ip}.....\n[*] Found writable share ADMIN$\n[*] Uploading file KpqWzTrb.exe\n[*] Creating service eXrV on ${HOSTS[to.host].ip}.....\n[*] Starting service eXrV.....`, "", 120);
    await openShell(to.host, to.user, to.hash);
    if (to.host === "dc01") noise("da");
  }, "psexec"),
  wmiexec: remote("impacket-wmiexec", async (to) => {
    print("[*] SMBv3.0 dialect used");
    await openShell(to.host, to.user, to.hash);
    if (to.host === "dc01") noise("da");
  }, "wmiexec"),
  secretsdump: remote("impacket-secretsdump", async (to) => {
    const loot = await login(to.user, to.hash);
    await type(loot.dump[to.host], "", 45);
    if (to.host === "dc01") { noise("dcsync"); noise("da"); reach("domain"); }
  }, "secrets"),
  async "evil-winrm"(args) {
    const { flags } = parse(args, ["-i", "-u", "-p", "-H", "--ip", "--user", "--password", "--hash"]);
    const host = findHost(flags["-i"] ?? flags["--ip"]);
    const user = (flags["-u"] ?? flags["--user"] ?? "").toLowerCase().replace(/^.*[\\/]/, "");
    const secret = flags["-H"] ?? flags["--hash"], password = flags["-p"] ?? flags["--password"];
    if (!user || (secret === undefined && password === undefined)) return print("usage: evil-winrm -i <host> -u <user> -p 'password'");
    if (!host) return fail("Error: can't reach that host");
    print("Evil-WinRM shell v3.7\n");
    const hash = secret ? lastHash(secret) : ntHash(password);
    if (!(await login(user, hash)) || !isAdmin(user, host)) return fail("Error: An error of type WinRM::WinRMAuthorizationError happened, message is WinRM::WinRMAuthorizationError");
    noise("winrm");
    if (host === "dc01") noise("da");
    await openShell(host, user, hash);
  },
  report() {
    const seen = ALERTS.filter(([id]) => state.events.includes(id));
    if (!seen.length) return print("Nothing so far. The SOC is having coffee.");
    print("What the blue team saw, and how to stop you:\n");
    for (const [, level, title, trace, fix] of seen) {
      print(`[${level}] ${title}`, level === "CRITICAL" ? "bad" : "note");
      print(`  Seen  ${trace}\n  Fix   ${fix}\n`);
    }
    print(state.steps.includes("crack") ? "Cracking the ticket left no trace at all: it happened on your machine." : "");
  },
  reset() {
    state = fresh();
    for (const id in opened) delete opened[id];
    save();
    paintSteps();
    commands.clear();
    greet();
  },
};
const ALIASES = { "?": "help", dir: "ls", crackmapexec: "nxc", cme: "nxc", netexec: "nxc", hints: "hint", john: "hashcat", type: "cat", less: "cat", more: "cat" };
const COMPLETE = ["nmap", "nxc", "smbclient", "impacket-GetUserSPNs", "impacket-psexec", "impacket-wmiexec", "impacket-secretsdump", "evil-winrm", "hashcat", "help", "hint", "report", "reset", "history", "clear"];
const files = () => ({ ...state.files, "snowyou.txt": "" });

let wordsCache;
const wordlist = async () => (wordsCache ||= (await (await fetch(new URL("snowyou.txt", here))).text()).trim().split("\n"));

const smb = {
  help() { print("ls, get <file>, more <file>, exit"); },
  ls() { const names = Object.keys(shell.files); print(names.length ? names.map((name) => `  ${column(name, 24)} A  ${String(shell.files[name].length).padStart(6)}`).join("\n") : "  empty"); },
  get(args) {
    if (!args.length) return print("get <file>");
    for (const name of args) {
      if (shell.files[name] === undefined) { fail(`NT_STATUS_OBJECT_NAME_NOT_FOUND opening remote file \\${name}`); continue; }
      state.files[name] = shell.files[name];
      print(`getting file \\${name} of size ${shell.files[name].length} as ${name}`);
      save();
    }
    if (state.files["welcome.txt"]) reach("share");
  },
  mget() { smb.get(Object.keys(shell.files)); },
  more(args) {
    if (shell.files[args[0]] === undefined) return fail("more <file>");
    print(shell.files[args[0]]);
    if (args[0] === "welcome.txt") reach("share");
  },
  exit() { shell = null; },
};
const SMB_ALIASES = { dir: "ls", cat: "more", type: "more", quit: "exit", q: "exit", "?": "help" };

const win = {
  help() { print("dir, cd, type, whoami, hostname, ipconfig, exit"); },
  whoami() { print(`frostpaw\\${shell.user}`); },
  hostname() { print(shell.host.toUpperCase()); },
  ipconfig() { print(`IPv4 Address. . . . . . . . . . . : ${HOSTS[shell.host].ip}`); },
  cd(args) {
    if (!args[0]) return print(shell.cwd);
    const path = winPath(args.join(" "));
    const real = Object.keys(shell.files).find((file) => file.toLowerCase().startsWith(`${path.toLowerCase()}\\`));
    real ? (shell.cwd = real.slice(0, path.length)) : fail("The system cannot find the path specified.");
  },
  dir(args) {
    const path = winPath(args.filter((x) => !/^[/-]\w$/.test(x)).join(" "));
    const inside = new Set(Object.keys(shell.files).filter((file) => file.toLowerCase().startsWith(`${path.toLowerCase()}\\`)).map((file) => file.slice(path.length + 1).split("\\")).map(([name, ...more]) => `${more.length ? "<DIR>" : "     "}  ${name}`));
    inside.size ? print(` Directory of ${path}\n\n${[...inside].join("\n")}`) : fail("File Not Found");
  },
  async type(args) {
    const path = winPath(args.join(" ")).toLowerCase();
    const found = Object.keys(shell.files).find((file) => file.toLowerCase() === path);
    if (!found) return fail("The system cannot find the file specified.");
    print(shell.files[found], /^FP\{/.test(shell.files[found]) ? "flag" : "");
    const { flags } = await loadVault();
    const mark = await sha256(shell.files[found]);
    if (mark === flags.user) reach("user");
    if (mark === flags.root) {
      reach("root");
      print("\nFrostpaw is yours. Now type exit, then report, to see how loud you were.", "good");
    }
  },
  cls() { commands.clear(); },
  exit() { shell = null; },
};
const WIN_ALIASES = { ls: "dir", cat: "type", gc: "type", more: "type", clear: "cls", quit: "exit", "?": "help" };

// ---------- the prompt ----------
const past = [];
let at = 0, busy = false;
const promptText = () => (!shell ? "snep$" : shell.kind === "smb" ? "smb: \\>" : `${shell.cwd}>`);
const showPrompt = () => { label.textContent = promptText(); };

const run = async (line) => {
  print(`${promptText()} ${line}`, "typed");
  let [name = "", ...args] = words(line);
  if (!name) return;
  past.push(line);
  at = past.length;
  const table = !shell ? commands : shell.kind === "smb" ? smb : win;
  if (!shell) while (/^(sudo|python3?)$/.test(name) && args.length) name = args.shift();
  name = name.toLowerCase();
  if (!shell) name = name.replace(/^impacket-/, "").replace(/\.py$/, "");
  name = (!shell ? ALIASES : shell.kind === "smb" ? SMB_ALIASES : WIN_ALIASES)[name] ?? name;
  if (["hint", "report"].includes(name)) return commands[name](args);
  if (!Object.hasOwn(table, name)) return fail(shell?.kind === "win" ? `'${name}' is not recognized as a command. Try help.` : `${name}: command not found. Try help.`);
  await table[name](args);
};
const submit = async (line) => {
  if (busy) return;
  busy = true;
  form.classList.add("busy");
  try { await run(line); } catch (error) { console.error(error); fail("Something broke on my side. Try again, or type reset."); }
  save();
  busy = false;
  form.classList.remove("busy");
  showPrompt();
  screen.scrollTop = screen.scrollHeight;
};
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (busy) return;
  const line = input.value;
  input.value = "";
  submit(line);
});
input.addEventListener("keydown", (event) => {
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    event.preventDefault();
    at = Math.max(0, Math.min(past.length, at + (event.key === "ArrowUp" ? -1 : 1)));
    input.value = past[at] ?? "";
  } else if (event.key === "Tab" && !event.shiftKey && input.value) {
    const [, head, tail] = /^(.*\s)?(\S*)$/s.exec(input.value);
    const pool = !head && !shell ? COMPLETE : Object.keys(shell?.kind === "smb" ? shell.files : shell ? {} : files());
    const match = tail && pool.filter((x) => x.toLowerCase().startsWith(tail.toLowerCase()));
    if (match?.length) {
      event.preventDefault();
      if (match.length === 1) input.value = `${head ?? ""}${match[0]} `;
      else print(match.join("  "));
    }
  }
});
screen.addEventListener("click", () => { if (!String(getSelection())) input.focus({ preventScroll: true }); });
for (const button of document.querySelectorAll("[data-run]")) button.addEventListener("click", () => submit(button.dataset.run));

const greet = () => {
  print(README);
  print("\nType help for the commands, or hint if you are stuck.");
  if (state.steps.length) print(`Welcome back: ${state.steps.length} of ${STEPS.length} steps done.`, "good");
};
paintSteps();
greet();
showPrompt();
