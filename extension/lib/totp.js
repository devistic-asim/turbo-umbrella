import { fromBase32 } from "./bytes.js";

function counterBytes(counter) {
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  const high = Math.floor(counter / 0x100000000);
  view.setUint32(0, high);
  view.setUint32(4, counter >>> 0);
  return buf;
}

export function normalizeTotpAlgorithm(value) {
  const text = String(value || "SHA-1").toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (text === "SHA256" || text === "SHA-256") return "SHA-256";
  if (text === "SHA512" || text === "SHA-512") return "SHA-512";
  return "SHA-1";
}

export async function hotp(secretBytes, counter, digits = 6, algorithm = "SHA-1") {
  const hash = normalizeTotpAlgorithm(algorithm);
  const key = await crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counterBytes(counter)));
  const offset = mac[mac.length - 1] & 0x0f;
  const binary =
    ((mac[offset] & 0x7f) << 24) |
    ((mac[offset + 1] & 0xff) << 16) |
    ((mac[offset + 2] & 0xff) << 8) |
    (mac[offset + 3] & 0xff);
  const mod = 10 ** digits;
  return String(binary % mod).padStart(digits, "0");
}

export async function totp(secretBytes, options = {}) {
  const period = Number(options.period) > 0 ? Number(options.period) : 30;
  const digits = options.digits === 8 ? 8 : 6;
  const time = options.time == null ? Date.now() / 1000 : Number(options.time);
  const counter = Math.floor(time / period);
  return hotp(secretBytes, counter, digits, options.algorithm || "SHA-1");
}

export function secretBytesFromBase32(secret) {
  return fromBase32(secret);
}

export async function totpFromBase32(secret, options) {
  return totp(secretBytesFromBase32(secret), options);
}

export function totpRemaining(period = 30, nowMs = Date.now()) {
  const step = Number(period) > 0 ? Number(period) : 30;
  const seconds = Math.floor(nowMs / 1000);
  return step - (seconds % step);
}

/** Pull the secret out of a raw Base32 string or an otpauth:// URI. */
export function extractTotpSecret(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const match = text.match(/[?&]secret=([^&#\s]+)/i);
  return match ? decodeURIComponent(match[1]) : text.replace(/\s+/g, "");
}
