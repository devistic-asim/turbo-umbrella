export const CRYPTO_ITERATIONS = 200_000;
const MAGIC = [0x44, 0x50, 0x49, 0x43];

async function deriveKey(passphrase, salt, usages) {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: CRYPTO_ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  );
}

/** DPIC v1: magic, version, 16-byte salt, 12-byte iv, AES-GCM ciphertext. */
export async function encryptBytes(bytes, passphrase) {
  if (!passphrase) throw new Error('NEED_PASS');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  const out = new Uint8Array(4 + 1 + salt.length + iv.length + cipher.length);
  out.set(MAGIC, 0);
  out[4] = 1;
  out.set(salt, 5);
  out.set(iv, 21);
  out.set(cipher, 33);
  return out;
}

export async function decryptBytes(payload, passphrase) {
  if (!passphrase) throw new Error('NEED_PASS');
  if (!(payload instanceof Uint8Array) || payload.length < 34
    || payload[0] !== MAGIC[0] || payload[1] !== MAGIC[1] || payload[2] !== MAGIC[2] || payload[3] !== MAGIC[3]) {
    throw new Error('NOT_ENCRYPTED');
  }
  if (payload[4] !== 1) throw new Error('BAD_VERSION');
  const salt = payload.subarray(5, 21);
  const iv = payload.subarray(21, 33);
  const key = await deriveKey(passphrase, salt, ['decrypt']);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, payload.subarray(33));
    return new Uint8Array(plain);
  } catch {
    throw new Error('DECRYPT_FAILED');
  }
}
