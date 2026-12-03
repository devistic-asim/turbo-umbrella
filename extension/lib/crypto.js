/**
 * Vault envelope cryptography.
 *
 * KDF: PBKDF2-HMAC-SHA256, 600,000 iterations (OWASP 2023 minimum).
 * Cipher: AES-256-GCM, 96-bit random nonce, 128-bit tag.
 * A random 256-bit data key (DEK) encrypts the payload.
 * The master password and the optional recovery key each wrap that DEK.
 * The recovery key is 256 bits from the CSPRNG and is used directly as an
 * AES-256 key (no KDF). It is shown once and is not stored in the clear.
 *
 * Argon2id is not used in this version. A WASM build would be a second
 * crypto implementation to vendor and would not run identically in the
 * extension service worker, the page, and Node tests. WebCrypto PBKDF2 is
 * the one implementation here. See SECURITY.md. PBKDF2 is not memory-hard.
 */

import { mergePayloads } from "./vault.js";
import {
  b64ToBytes,
  bytesToB64,
  bytesToUtf8,
  formatGrouped,
  fromBase32,
  newId,
  nowIso,
  randomBytes,
  toBase32,
  utf8ToBytes,
  wipe,
} from "./bytes.js";

export const VAULT_FORMAT = "devistic-vault";
export const VAULT_VERSION = 1;
export const VAULT_FILENAME = "vault.devistic.json";
export const PBKDF2_ITERATIONS = 600_000;
export const PBKDF2_HASH = "SHA-256";
export const KDF_NAME = "PBKDF2-SHA256";

const RECOVERY_BYTES = 32;

function fail(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

export async function deriveKek(password, saltBytes, iterations) {
  if (!password) throw fail("empty-password");
  const material = await crypto.subtle.importKey(
    "raw",
    utf8ToBytes(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: PBKDF2_HASH, salt: saltBytes, iterations },
    material,
    256
  );
  const raw = new Uint8Array(bits);
  try {
    return await importAes(raw);
  } finally {
    wipe(raw);
  }
}

export async function importAes(raw) {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function aesGcmEncrypt(key, plainBytes) {
  const iv = randomBytes(12);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, plainBytes)
  );
  return { iv: bytesToB64(iv), ct: bytesToB64(cipher) };
}

export async function aesGcmDecrypt(key, box) {
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(box.iv), tagLength: 128 },
      key,
      b64ToBytes(box.ct)
    );
    return new Uint8Array(plain);
  } catch {
    throw fail("decrypt-failed");
  }
}

export function formatRecoveryKey(raw) {
  return formatGrouped(toBase32(raw));
}

export function parseRecoveryKey(text) {
  const raw = fromBase32(text);
  if (raw.length !== RECOVERY_BYTES) throw fail("bad-recovery-key");
  return raw;
}

export function assertEnvelope(envelope) {
  if (!envelope || typeof envelope !== "object" || envelope.format !== VAULT_FORMAT) {
    throw fail("not-a-vault");
  }
  if (envelope.version !== VAULT_VERSION) throw fail("unsupported-version");
  if (!envelope.kdf || envelope.kdf.name !== KDF_NAME) throw fail("not-a-vault");
  if (!Number.isInteger(envelope.kdf.iterations) || envelope.kdf.iterations < 1) {
    throw fail("not-a-vault");
  }
  if (!envelope.wrappedDek?.password?.iv || !envelope.payload?.ct) throw fail("not-a-vault");
  return envelope;
}

async function wrapDek(kek, dekRaw, updatedAt) {
  const box = await aesGcmEncrypt(kek, dekRaw);
  box.updatedAt = updatedAt;
  return box;
}

export async function createVault(password, payload, options = {}) {
  const iterations = options.iterations ?? PBKDF2_ITERATIONS;
  if (iterations < PBKDF2_ITERATIONS && !options.allowWeakKdf) {
    throw fail("kdf-too-small");
  }
  const salt = randomBytes(16);
  const dekRaw = randomBytes(32);
  const created = nowIso();
  const passwordKek = await deriveKek(password, salt, iterations);
  const passwordWrap = await wrapDek(passwordKek, dekRaw, created);
  let recovery = null;
  let recoveryKey = null;
  if (options.recovery !== false) {
    const recoveryRaw = randomBytes(RECOVERY_BYTES);
    const recoveryKek = await importAes(recoveryRaw);
    recovery = await wrapDek(recoveryKek, dekRaw, created);
    recoveryKey = formatRecoveryKey(recoveryRaw);
    wipe(recoveryRaw);
  }
  const dek = await importAes(dekRaw);
  wipe(dekRaw);
  const envelope = {
    id: newId(),
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    kdf: {
      name: KDF_NAME,
      hash: PBKDF2_HASH,
      iterations,
      salt: bytesToB64(salt),
    },
    cipher: { name: "AES-256-GCM", tagLength: 128 },
    wrappedDek: { password: passwordWrap, recovery },
  };
  const sealed = await sealPayload(dek, payload, envelope);
  return { envelope: sealed, dek, recoveryKey };
}

async function unwrapPassword(password, envelope) {
  assertEnvelope(envelope);
  const kek = await deriveKek(password, b64ToBytes(envelope.kdf.salt), envelope.kdf.iterations);
  const raw = await aesGcmDecrypt(kek, envelope.wrappedDek.password);
  if (raw.length !== 32) throw fail("decrypt-failed");
  try {
    return await importAes(raw);
  } finally {
    wipe(raw);
  }
}

export async function unlockVault(password, envelope) {
  const dek = await unwrapPassword(password, envelope);
  const payload = await openPayload(dek, envelope);
  return { dek, payload, envelope };
}

export async function unlockWithRecovery(recoveryText, envelope) {
  assertEnvelope(envelope);
  if (!envelope.wrappedDek.recovery || envelope.wrappedDek.recovery.removed) {
    throw fail("no-recovery-key");
  }
  const rawKey = parseRecoveryKey(recoveryText);
  try {
    const kek = await importAes(rawKey);
    const dekRaw = await aesGcmDecrypt(kek, envelope.wrappedDek.recovery);
    if (dekRaw.length !== 32) throw fail("decrypt-failed");
    try {
      const dek = await importAes(dekRaw);
      const payload = await openPayload(dek, envelope);
      return { dek, payload, envelope };
    } finally {
      wipe(dekRaw);
    }
  } finally {
    wipe(rawKey);
  }
}

export async function openPayload(dek, envelope) {
  assertEnvelope(envelope);
  const plain = await aesGcmDecrypt(dek, envelope.payload);
  try {
    const parsed = JSON.parse(bytesToUtf8(plain));
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) {
      throw fail("decrypt-failed");
    }
    return parsed;
  } catch (error) {
    if (error.code) throw error;
    throw fail("decrypt-failed");
  } finally {
    wipe(plain);
  }
}

export async function sealPayload(dek, payload, envelope) {
  const base = assertEnvelopeShapeForSeal(envelope);
  const plain = utf8ToBytes(JSON.stringify(payload));
  try {
    const box = await aesGcmEncrypt(dek, plain);
    return { ...base, payload: box };
  } finally {
    wipe(plain);
  }
}

function assertEnvelopeShapeForSeal(envelope) {
  if (!envelope?.id || !envelope.wrappedDek?.password) throw fail("not-a-vault");
  const copy = structuredClone(envelope);
  delete copy.payload;
  return copy;
}

export async function removeRecoveryKey(envelope, dek) {
  await openPayload(dek, envelope);
  const next = structuredClone(envelope);
  next.wrappedDek.recovery = { removed: true, updatedAt: nowIso() };
  return next;
}

/**
 * Re-wrap the DEK. The in-memory AES key is non-extractable, so the current
 * password unwraps the existing wrap and the new password wraps those bytes.
 */
export async function changePasswordWithCurrent(envelope, currentPassword, newPassword, options = {}) {
  const iterations = options.iterations ?? PBKDF2_ITERATIONS;
  if (iterations < PBKDF2_ITERATIONS && !options.allowWeakKdf) throw fail("kdf-too-small");
  const kek = await deriveKek(currentPassword, b64ToBytes(envelope.kdf.salt), envelope.kdf.iterations);
  const raw = await aesGcmDecrypt(kek, envelope.wrappedDek.password);
  try {
    if (raw.length !== 32) throw fail("decrypt-failed");
    const dek = await importAes(raw);
    const salt = randomBytes(16);
    const nextKek = await deriveKek(newPassword, salt, iterations);
    const passwordWrap = await wrapDek(nextKek, raw, nowIso());
    const next = structuredClone(envelope);
    next.kdf = {
      name: KDF_NAME,
      hash: PBKDF2_HASH,
      iterations,
      salt: bytesToB64(salt),
    };
    next.wrappedDek.password = passwordWrap;
    return { envelope: next, dek };
  } finally {
    wipe(raw);
  }
}

export async function setRecoveryWithPassword(envelope, password) {
  const raw = await aesGcmDecrypt(
    await deriveKek(password, b64ToBytes(envelope.kdf.salt), envelope.kdf.iterations),
    envelope.wrappedDek.password
  );
  const recoveryRaw = randomBytes(RECOVERY_BYTES);
  try {
    const kek = await importAes(recoveryRaw);
    const recovery = await wrapDek(kek, raw, nowIso());
    const next = structuredClone(envelope);
    next.wrappedDek.recovery = recovery;
    return { envelope: next, recoveryKey: formatRecoveryKey(recoveryRaw) };
  } finally {
    wipe(raw);
    wipe(recoveryRaw);
  }
}

function wrapTime(wrap) {
  const t = Date.parse(wrap?.updatedAt || "");
  return Number.isFinite(t) ? t : 0;
}

export function pickEnvelopeSecrets(localEnv, remoteEnv) {
  const out = structuredClone(localEnv);
  if (wrapTime(remoteEnv.wrappedDek?.password) > wrapTime(localEnv.wrappedDek?.password)) {
    out.kdf = structuredClone(remoteEnv.kdf);
    out.wrappedDek.password = structuredClone(remoteEnv.wrappedDek.password);
  }
  const localRecovery = localEnv.wrappedDek?.recovery;
  const remoteRecovery = remoteEnv.wrappedDek?.recovery;
  if (wrapTime(remoteRecovery) > wrapTime(localRecovery)) {
    out.wrappedDek.recovery = remoteRecovery ? structuredClone(remoteRecovery) : null;
  }
  return out;
}

export async function mergeVaults(dek, localEnv, remoteEnv) {
  assertEnvelope(localEnv);
  assertEnvelope(remoteEnv);
  if (localEnv.id !== remoteEnv.id) throw fail("different-vault");
  const localPayload = await openPayload(dek, localEnv);
  let remotePayload;
  try {
    remotePayload = await openPayload(dek, remoteEnv);
  } catch {
    throw fail("remote-undecryptable");
  }
  const merged = mergePayloads(localPayload, remotePayload);
  const base = pickEnvelopeSecrets(localEnv, remoteEnv);
  const envelope = await sealPayload(dek, merged.payload, base);
  return { envelope, payload: merged.payload, archived: merged.archived };
}

export function publicKdfDescription() {
  return `${KDF_NAME}, ${PBKDF2_ITERATIONS.toLocaleString("en-US")} iterations, then AES-256-GCM`;
}

export function kdfWarning(envelope) {
  const iterations = envelope?.kdf?.iterations;
  if (!iterations || iterations >= PBKDF2_ITERATIONS) return "";
  return `This file uses ${iterations.toLocaleString("en-US")} PBKDF2 iterations. New vaults use ${PBKDF2_ITERATIONS.toLocaleString("en-US")}.`;
}
