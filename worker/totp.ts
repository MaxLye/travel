// Two-step codes (RFC 6238: SHA-1, 30 seconds, 6 digits, supported by every authenticator app)
import crypto from 'node:crypto';
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(buf: Uint8Array) { let bits = 0, v = 0, out = ''; for (const b of buf) { v = (v << 8 | b) & 0xffff; bits += 8; while (bits >= 5) { bits -= 5; out += ABC[v >>> bits & 31]; } } return bits ? out + ABC[v << (5 - bits) & 31] : out; }
export function unbase32(s: string) { let bits = 0, v = 0; const out: number[] = []; for (const c of s) { v = (v << 5 | ABC.indexOf(c)) & 0xffff; bits += 5; if (bits >= 8) { bits -= 8; out.push(v >>> bits & 255); } } return Buffer.from(out); }
export const newSecret = () => base32(crypto.randomBytes(20));
export const stepOf = (ms: number) => Math.floor(ms / 30000);
export function codeAt(secret: string, step: number) {
  const n = Buffer.alloc(8); n.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', unbase32(secret)).update(n).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
// Allow 30 seconds either way; returns the matching time step, or null
export function matchStep(secret: string, code: string, ms: number) {
  const s = stepOf(ms); let hit: number | null = null;
  for (const x of [s - 1, s, s + 1]) if (crypto.timingSafeEqual(Buffer.from(codeAt(secret, x)), Buffer.from(code))) hit = x;
  return hit;
}
export const otpauth = (secret: string, label: string, app: string) => `otpauth://totp/${encodeURIComponent(app)}:${encodeURIComponent(label)}?secret=${secret}&issuer=${encodeURIComponent(app)}`;
