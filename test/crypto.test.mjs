import assert from "node:assert/strict";
import test from "node:test";
import { b64ToBytes, bytesToB64, fromBase32, toBase32 } from "../shared/bytes.js";
import {
  PBKDF2_ITERATIONS,
  changePasswordWithCurrent,
  createVault,
  mergeVaults,
  openPayload,
  removeRecoveryKey,
  sealPayload,
  setRecoveryWithPassword,
  unlockVault,
  unlockWithRecovery,
} from "../shared/crypto.js";
import { emptyPayload } from "../shared/vault.js";

const weak = { iterations: 1000, allowWeakKdf: true };
const password = "correct-horse-battery-staple-99";
const canary = "CANARY-secret-value-9f3e2a-do-not-leak";

async function makeVault(payload = emptyPayload(), options = weak) {
  return createVault(password, payload, options);
}

test("base64 and base32 round-trip", () => {
  for (const size of [1, 2, 3, 4, 15, 16, 31, 32, 64]) {
    const bytes = crypto.getRandomValues(new Uint8Array(size));
    assert.deepEqual(b64ToBytes(bytesToB64(bytes)), bytes);
  }
  const raw = crypto.getRandomValues(new Uint8Array(32));
  assert.deepEqual(fromBase32(toBase32(raw)), raw);
});

test("production KDF is PBKDF2-SHA256 with at least 600,000 iterations", async () => {
  assert.ok(PBKDF2_ITERATIONS >= 600_000);
  await assert.rejects(() => createVault(password, emptyPayload(), { iterations: 1000 }), /kdf-too-small/);
  const made = await createVault(password, { ...emptyPayload(), items: [{ id: "1", name: canary, fields: {}, notes: "", history: [] }] });
  assert.equal(made.envelope.kdf.name, "PBKDF2-SHA256");
  assert.equal(made.envelope.kdf.hash, "SHA-256");
  assert.equal(made.envelope.kdf.iterations, PBKDF2_ITERATIONS);
  assert.equal(made.envelope.cipher.name, "AES-256-GCM");
  const opened = await unlockVault(password, made.envelope);
  assert.equal(opened.payload.items[0].name, canary);
});

test("encrypt and decrypt a vault, and keep secrets out of the file", async () => {
  const payload = emptyPayload();
  payload.items.push({
    id: "item-1",
    type: "login",
    name: "Example",
    fields: { password: canary, username: "ada" },
    notes: "",
    history: [],
  });
  const made = await makeVault(payload);
  const encoded = JSON.stringify(made.envelope);
  assert.equal(encoded.includes(canary), false);
  assert.equal(encoded.includes(password), false);
  assert.equal(made.envelope.payload.iv.length > 0, true);
  const opened = await unlockVault(password, made.envelope);
  assert.equal(opened.payload.items[0].fields.password, canary);
  const again = await sealPayload(opened.dek, opened.payload, made.envelope);
  assert.notEqual(again.payload.iv, made.envelope.payload.iv);
  assert.notEqual(again.payload.ct, made.envelope.payload.ct);
});

test("a wrong password does not open the vault", async () => {
  const made = await makeVault();
  await assert.rejects(() => unlockVault("this-is-not-the-password", made.envelope), (error) => {
    assert.equal(error.code, "decrypt-failed");
    return true;
  });
  await assert.rejects(() => unlockVault("correct-horse-battery-staple-98", made.envelope), /decrypt-failed/);
});

test("tampered ciphertext or nonce fails authentication", async () => {
  const made = await makeVault();
  const flipped = structuredClone(made.envelope);
  const bytes = b64ToBytes(flipped.payload.ct);
  bytes[0] ^= 0xff;
  flipped.payload.ct = bytesToB64(bytes);
  await assert.rejects(() => unlockVault(password, flipped), (error) => error.code === "decrypt-failed");

  const flippedIv = structuredClone(made.envelope);
  const iv = b64ToBytes(flippedIv.payload.iv);
  iv[0] ^= 0xff;
  flippedIv.payload.iv = bytesToB64(iv);
  await assert.rejects(() => unlockVault(password, flippedIv), (error) => error.code === "decrypt-failed");

  const flippedWrap = structuredClone(made.envelope);
  const wrap = b64ToBytes(flippedWrap.wrappedDek.password.ct);
  wrap[wrap.length - 1] ^= 0x01;
  flippedWrap.wrappedDek.password.ct = bytesToB64(wrap);
  await assert.rejects(() => unlockVault(password, flippedWrap), (error) => error.code === "decrypt-failed");
});

test("unicode password and recovery key both open the same items", async () => {
  const pw = "пароль-🔐-vault-key-99";
  const payload = emptyPayload();
  payload.items.push({ id: "1", name: "Kept", fields: { token: canary }, history: [] });
  const made = await createVault(pw, payload, weak);
  assert.ok(made.recoveryKey);
  const byPassword = await unlockVault(pw, made.envelope);
  assert.equal(byPassword.payload.items[0].fields.token, canary);
  const byRecovery = await unlockWithRecovery(made.recoveryKey, made.envelope);
  assert.equal(byRecovery.payload.items[0].fields.token, canary);
  await assert.rejects(() => unlockWithRecovery("AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA", made.envelope));
});

test("changing the master password keeps the recovery key and drops the old password", async () => {
  const made = await makeVault();
  const changed = await changePasswordWithCurrent(made.envelope, password, "a-brand-new-password-42", weak);
  await assert.rejects(() => unlockVault(password, changed.envelope), (error) => error.code === "decrypt-failed");
  const opened = await unlockVault("a-brand-new-password-42", changed.envelope);
  assert.deepEqual(opened.payload.items, []);
  const viaRecovery = await unlockWithRecovery(made.recoveryKey, changed.envelope);
  assert.equal(viaRecovery.payload.items.length, 0);
  assert.ok(changed.envelope.kdf.salt !== made.envelope.kdf.salt);
});

test("removing the recovery key makes it stop working", async () => {
  const made = await makeVault();
  const removed = await removeRecoveryKey(made.envelope, made.dek);
  await assert.rejects(() => unlockWithRecovery(made.recoveryKey, removed), (error) => error.code === "no-recovery-key");
  const rotated = await setRecoveryWithPassword(removed, password);
  const opened = await unlockWithRecovery(rotated.recoveryKey, rotated.envelope);
  assert.ok(opened.dek);
  await assert.rejects(() => unlockWithRecovery(made.recoveryKey, rotated.envelope));
});

test("two devices merge by item time and keep the losing copy in history", async () => {
  const made = await makeVault();
  const local = emptyPayload();
  local.updatedAt = "2024-06-01T00:00:00.000Z";
  local.items.push({
    id: "same",
    type: "login",
    name: "Local name",
    fields: { username: "local" },
    notes: "",
    favorite: false,
    tags: [],
    folderId: null,
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-06-01T00:00:00.000Z",
    deletedAt: null,
    history: [],
  });
  const remote = emptyPayload();
  remote.updatedAt = "2024-03-01T00:00:00.000Z";
  remote.items.push({
    ...local.items[0],
    name: "Remote name",
    fields: { username: "remote" },
    updatedAt: "2024-03-01T00:00:00.000Z",
  });
  remote.items.push({
    id: "only-remote",
    type: "note",
    name: "Remote note",
    fields: {},
    notes: "keep me",
    favorite: false,
    tags: [],
    folderId: null,
    createdAt: "2024-02-01T00:00:00.000Z",
    updatedAt: "2024-02-01T00:00:00.000Z",
    deletedAt: null,
    history: [],
  });
  const localEnv = await sealPayload(made.dek, local, made.envelope);
  const remoteEnv = await sealPayload(made.dek, remote, made.envelope);
  const merged = await mergeVaults(made.dek, localEnv, remoteEnv);
  const same = merged.payload.items.find((item) => item.id === "same");
  const note = merged.payload.items.find((item) => item.id === "only-remote");
  assert.equal(same.name, "Local name");
  assert.equal(same.history.some((entry) => entry.item.name === "Remote name"), true);
  assert.equal(merged.archived >= 1, true);
  assert.equal(note.notes, "keep me");
  const encoded = JSON.stringify(merged.envelope);
  assert.equal(encoded.includes("Remote name"), false);
  assert.equal(encoded.includes("keep me"), false);
});

test("a different vault id is not merged", async () => {
  const a = await makeVault();
  const b = await makeVault();
  await assert.rejects(() => mergeVaults(a.dek, a.envelope, b.envelope), (error) => error.code === "different-vault");
});

test("plaintext that was not encrypted is rejected", async () => {
  await assert.rejects(() => unlockVault(password, { format: "nope" }), (error) => error.code === "not-a-vault");
  const made = await makeVault();
  const broken = structuredClone(made.envelope);
  broken.version = 99;
  await assert.rejects(() => unlockVault(password, broken), (error) => error.code === "unsupported-version");
  await openPayload(made.dek, made.envelope);
});
