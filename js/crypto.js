/**
 * Optional encryption for the synced file.
 * AES-256-GCM, with the key derived from a passphrase by PBKDF2-SHA-256.
 * The passphrase is never written into the file.
 */

export const PBKDF2_ITERATIONS = 600_000;
export const PBKDF2_MAX_ITERATIONS = 2_000_000;
export const ENCRYPTED_FORMAT = "devistic-bookmarks-encrypted";

function bytesToB64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function b64ToBytes(value) {
  const binary = atob(String(value).replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function utf8ToB64(text) {
  return bytesToB64(new TextEncoder().encode(text));
}

export function b64ToUtf8(value) {
  return new TextDecoder().decode(b64ToBytes(value));
}

async function deriveKey(passphrase, salt, iterations) {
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
    ["encrypt", "decrypt"],
  );
}

export function isEncryptedEnvelope(value) {
  return Boolean(value && typeof value === "object" && value.format === ENCRYPTED_FORMAT);
}

export async function encryptLibrary(library, passphrase) {
  if (typeof passphrase !== "string" || passphrase.length < 8) {
    throw new Error("Use a passphrase of at least 8 characters. Nothing was encrypted.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const plaintext = new TextEncoder().encode(JSON.stringify(library));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext));
  return {
    format: ENCRYPTED_FORMAT,
    version: 1,
    kdf: "PBKDF2-SHA-256",
    cipher: "AES-256-GCM",
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    ciphertext: bytesToB64(ciphertext),
  };
}

export async function decryptLibrary(envelope, passphrase) {
  if (!isEncryptedEnvelope(envelope)) {
    throw new Error("That file is not an encrypted Devistic Bookmarks file.");
  }
  const iterations = envelope.iterations;
  if (!Number.isInteger(iterations) || iterations < PBKDF2_ITERATIONS || iterations > PBKDF2_MAX_ITERATIONS) {
    throw new Error("This file's passphrase settings are not supported. Nothing was decrypted.");
  }
  if (envelope.kdf !== "PBKDF2-SHA-256" || envelope.cipher !== "AES-256-GCM") {
    throw new Error("This file uses an encryption method this app does not read. Nothing was decrypted.");
  }
  let salt;
  let iv;
  let ciphertext;
  try {
    salt = b64ToBytes(envelope.salt);
    iv = b64ToBytes(envelope.iv);
    ciphertext = b64ToBytes(envelope.ciphertext);
  } catch {
    throw new Error("This encrypted file is damaged. Nothing was changed.");
  }
  if (salt.length < 16 || iv.length !== 12 || ciphertext.length < 16) {
    throw new Error("This encrypted file is damaged. Nothing was changed.");
  }
  const key = await deriveKey(passphrase, salt, iterations);
  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  } catch {
    throw new Error("The passphrase did not open this file. Nothing was changed.");
  }
  try {
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new Error("The file opened but was not a bookmark library. Nothing was changed.");
  }
}
