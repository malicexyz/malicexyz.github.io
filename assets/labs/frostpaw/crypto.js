// Just enough crypto to check passwords the way Kerberos and NTLM do.
const add = (a, b) => (a + b) | 0;
const rol = (x, n) => (x << n) | (x >>> (32 - n));

const pad = (bytes) => {
  const out = new Uint8Array(((bytes.length + 8) >> 6) * 64 + 64);
  out.set(bytes);
  out[bytes.length] = 0x80;
  new DataView(out.buffer).setUint32(out.length - 8, bytes.length * 8, true);
  return new DataView(out.buffer);
};
const digest = (state) => {
  const out = new DataView(new ArrayBuffer(16));
  state.forEach((word, i) => out.setUint32(i * 4, word, true));
  return new Uint8Array(out.buffer);
};
const START = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];

const MD4 = [
  [(x, y, z) => (x & y) | (~x & z), 0, [...Array(16).keys()], [3, 7, 11, 19]],
  [(x, y, z) => (x & y) | (x & z) | (y & z), 0x5a827999, [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15], [3, 5, 9, 13]],
  [(x, y, z) => x ^ y ^ z, 0x6ed9eba1, [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15], [3, 9, 11, 15]],
];
const md4 = (bytes) => {
  const data = pad(bytes);
  let h = START;
  for (let at = 0; at < data.byteLength; at += 64) {
    let [a, b, c, d] = h;
    for (const [f, k, order, shifts] of MD4) {
      order.forEach((j, i) => {
        const next = rol(add(add(a, f(b, c, d)), add(data.getUint32(at + j * 4, true), k)), shifts[i % 4]);
        [a, b, c, d] = [d, next, b, c];
      });
    }
    h = [add(h[0], a), add(h[1], b), add(h[2], c), add(h[3], d)];
  }
  return digest(h);
};

const SINES = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
const SHIFTS = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];
const md5 = (bytes) => {
  const data = pad(bytes);
  let h = START;
  for (let at = 0; at < data.byteLength; at += 64) {
    let [a, b, c, d] = h;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      const f = [(b & c) | (~b & d), (d & b) | (~d & c), b ^ c ^ d, c ^ (b | ~d)][round];
      const j = [i, 5 * i + 1, 3 * i + 5, 7 * i][round] % 16;
      const next = add(b, rol(add(add(a, f), add(SINES[i], data.getUint32(at + j * 4, true))), SHIFTS[round][i % 4]));
      [a, b, c, d] = [d, next, b, c];
    }
    h = [add(h[0], a), add(h[1], b), add(h[2], c), add(h[3], d)];
  }
  return digest(h);
};

const join = (a, b) => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};
const hmac = (key, message) => {
  const block = new Uint8Array(64);
  block.set(key);
  return md5(join(block.map((x) => x ^ 0x5c), md5(join(block.map((x) => x ^ 0x36), message))));
};
const rc4 = (key, data) => {
  const s = [...Array(256).keys()];
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  let j = 0;
  return data.map((byte, n) => {
    const i = (n + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    return byte ^ s[(s[i] + s[j]) & 255];
  });
};

const toHex = (bytes) => [...bytes].map((x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (text) => Uint8Array.from(text.match(/../g) || [], (x) => parseInt(x, 16));
const fromBase64 = (text) => Uint8Array.from(atob(text), (x) => x.charCodeAt(0));

const ntBytes = (password) => {
  const out = new DataView(new ArrayBuffer(password.length * 2));
  for (let i = 0; i < password.length; i++) out.setUint16(i * 2, password.charCodeAt(i), true);
  return md4(new Uint8Array(out.buffer));
};
export const ntHash = (password) => toHex(ntBytes(password));

export const parseTicket = (line) => {
  const match = /^\$krb5tgs\$23\$\*([^$*]+)\$[^*]*\*\$([0-9a-f]{32})\$([0-9a-f]+)$/i.exec(line.trim());
  return match && { user: match[1], checksum: match[2], body: fromHex(match[3]) };
};
// Kerberoasting in one function: does this password open the ticket?
export const opensTicket = (ticket, password) => {
  const key = hmac(ntBytes(password), Uint8Array.of(2, 0, 0, 0));
  const session = hmac(key, fromHex(ticket.checksum));
  // Same shortcut as hashcat: a ticket starts with 63 82 after 8 random bytes.
  const start = rc4(session, ticket.body.slice(0, 10));
  if (start[8] !== 0x63 || start[9] !== 0x82) return false;
  return toHex(hmac(key, rc4(session, ticket.body))) === ticket.checksum;
};

// Everything past a login is encrypted with that account's NT hash.
export const unseal = async ([salt, iv, data], user, hash) => {
  const secret = await crypto.subtle.importKey("raw", new TextEncoder().encode(`${user}:${hash}`), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: fromBase64(salt), iterations: 60000 },
    secret, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv) }, key, fromBase64(data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
};
export const sha256 = async (text) => toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
