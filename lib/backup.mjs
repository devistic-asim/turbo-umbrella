import { base64ToBytes, bytesToBase64, utf8ToBase64, base64ToUtf8 } from './codec.mjs';

export const FORMAT = 'devistic-contacts';
export const ENCRYPTED_FORMAT = 'devistic-contacts-encrypted';
export const VERSION = 1;
/** OWASP still recommends more PBKDF2 rounds. 310000 keeps a phone browser responsive. */
export const DEFAULT_ITERATIONS = 310_000;

export function buildBackup(contacts, tombstones, exportedAt = new Date().toISOString()) {
  return {
    format: FORMAT,
    version: VERSION,
    exportedAt,
    contacts: contacts || [],
    tombstones: tombstones || [],
  };
}

export function isEncryptedEnvelope(value) {
  return Boolean(value && value.format === ENCRYPTED_FORMAT && value.ciphertext);
}

export async function encryptBackup(backup, passphrase, options = {}) {
  const secret = String(passphrase || '');
  if (!secret) throw new Error('A passphrase is required to encrypt.');
  const iterations = options.iterations || DEFAULT_ITERATIONS;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(secret, salt, iterations);
  const plain = new TextEncoder().encode(JSON.stringify(backup));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  return {
    format: ENCRYPTED_FORMAT,
    version: VERSION,
    kdf: 'PBKDF2',
    hash: 'SHA-256',
    iterations,
    alg: 'AES-GCM',
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipher)),
  };
}

export async function decryptBackup(envelope, passphrase) {
  if (!isEncryptedEnvelope(envelope)) throw new Error('That file is not an encrypted Devistic backup.');
  const secret = String(passphrase || '');
  if (!secret) throw new Error('Enter the passphrase for this backup.');
  try {
    const salt = base64ToBytes(envelope.salt);
    const iv = base64ToBytes(envelope.iv);
    const key = await deriveKey(secret, salt, Number(envelope.iterations) || DEFAULT_ITERATIONS);
    const clear = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      base64ToBytes(envelope.ciphertext),
    );
    return JSON.parse(new TextDecoder().decode(clear));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('The decrypted file was not valid JSON.');
    throw new Error('Could not decrypt. Check the passphrase.');
  }
}

async function deriveKey(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function backupToJson(value) {
  return JSON.stringify(value, null, 2);
}

export function jsonToBackup(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (isEncryptedEnvelope(value)) return value;
  if (!value || value.format !== FORMAT || !Array.isArray(value.contacts)) {
    throw new Error('That JSON file is not a Devistic Contacts backup.');
  }
  return value;
}

/**
 * Merge by contact id. The newer `updatedAt` wins.
 * A tombstone removes a contact when it is at least as new as that contact.
 */
export function mergeBackups(localContacts, localTombstones, incoming) {
  const contacts = new Map((localContacts || []).map((contact) => [contact.id, structuredClone(contact)]));
  const tombstones = new Map((localTombstones || []).map((item) => [item.id, { ...item }]));
  for (const item of incoming?.tombstones || []) {
    if (!item?.id) continue;
    const existing = tombstones.get(item.id);
    if (!existing || String(item.deletedAt || '') >= String(existing.deletedAt || '')) {
      tombstones.set(item.id, { id: item.id, deletedAt: item.deletedAt || '' });
    }
  }
  for (const contact of incoming?.contacts || []) {
    if (!contact?.id) continue;
    const current = contacts.get(contact.id);
    if (!current || String(contact.updatedAt || '') >= String(current.updatedAt || '')) {
      contacts.set(contact.id, structuredClone(contact));
    }
  }
  for (const [id, tombstone] of tombstones) {
    const contact = contacts.get(id);
    if (!contact) continue;
    if (String(tombstone.deletedAt || '') >= String(contact.updatedAt || '')) contacts.delete(id);
  }
  return {
    contacts: [...contacts.values()],
    tombstones: [...tombstones.values()],
  };
}

export function replaceBackup(incoming) {
  const removed = new Map();
  for (const item of incoming?.tombstones || []) {
    if (item?.id) removed.set(item.id, { id: item.id, deletedAt: item.deletedAt || '' });
  }
  const contacts = [];
  for (const contact of incoming?.contacts || []) {
    if (!contact?.id) continue;
    const tombstone = removed.get(contact.id);
    if (tombstone && String(tombstone.deletedAt || '') >= String(contact.updatedAt || '')) continue;
    contacts.push(structuredClone(contact));
  }
  return { contacts, tombstones: [...removed.values()] };
}

export function utf8ToGithubBase64(text) {
  return utf8ToBase64(text);
}

export function githubBase64ToUtf8(b64) {
  return base64ToUtf8(b64);
}
