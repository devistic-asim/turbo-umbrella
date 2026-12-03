/**
 * Optional passphrase wrapper for a backup file.
 * AES-GCM with PBKDF2-SHA-256. The passphrase is never written down.
 */

export const DEFAULT_ITERATIONS = 200000;

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(String(value).replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function deriveKey(passphrase, salt, iterations, usages) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    usages,
  );
}

export function isEnvelope(value) {
  return Boolean(value && typeof value === "object" && value.format === "roz-todo-enc" && value.version === 1);
}

export async function encryptJson(value, passphrase, iterations = DEFAULT_ITERATIONS) {
  if (!passphrase) throw new Error("Enter a passphrase.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations, ["encrypt"]);
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext));
  return {
    format: "roz-todo-enc",
    version: 1,
    kdf: "PBKDF2-SHA-256",
    iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(ciphertext),
  };
}

export async function decryptJson(envelope, passphrase) {
  if (!isEnvelope(envelope)) throw new Error("This file is not an encrypted Roz backup.");
  if (!passphrase) throw new Error("Enter the passphrase.");
  try {
    const salt = base64ToBytes(envelope.salt);
    const iv = base64ToBytes(envelope.iv);
    const ciphertext = base64ToBytes(envelope.ciphertext);
    const iterations = Math.min(1000000, Math.max(1000, Number(envelope.iterations) || DEFAULT_ITERATIONS));
    const key = await deriveKey(passphrase, salt, iterations, ["decrypt"]);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new Error("Wrong passphrase, or the file is damaged.");
  }
}
