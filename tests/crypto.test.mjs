import assert from "node:assert/strict";
import test from "node:test";
import {
  decryptLibrary,
  encryptLibrary,
  ENCRYPTED_FORMAT,
  PBKDF2_ITERATIONS,
} from "../js/crypto.js";

test("the passphrase derivation uses at least 600,000 rounds", () => {
  assert.ok(PBKDF2_ITERATIONS >= 600_000);
});

test("encryption round-trip hides the library and rejects the wrong passphrase", { timeout: 120_000 }, async () => {
  const library = {
    format: "devistic-bookmarks",
    version: 1,
    items: [
      {
        id: "55555555-5555-4555-8555-555555555555",
        name: "Secret name",
        url: "https://example.com/very-private",
        description: "do-not-leak-this-note",
        tags: [],
        folder: "",
        favourite: false,
        createdAt: "2024-01-01T00:00:00.000Z",
        updatedAt: "2024-01-01T00:00:00.000Z",
        deletedAt: null,
      },
    ],
    conflicts: [],
  };
  const envelope = await encryptLibrary(library, "correct horse");
  assert.equal(envelope.format, ENCRYPTED_FORMAT);
  assert.equal(envelope.iterations, PBKDF2_ITERATIONS);
  assert.equal(envelope.cipher, "AES-256-GCM");
  const packed = JSON.stringify(envelope);
  assert.equal(packed.includes("very-private"), false);
  assert.equal(packed.includes("do-not-leak-this-note"), false);
  assert.equal(packed.includes("Secret name"), false);
  const opened = await decryptLibrary(envelope, "correct horse");
  assert.equal(opened.items[0].url, library.items[0].url);
  assert.equal(opened.items[0].description, library.items[0].description);
  await assert.rejects(() => decryptLibrary(envelope, "wrong horse"), /passphrase did not open/);
});

test("a file that claims too few PBKDF2 rounds is refused", async () => {
  const weak = {
    format: ENCRYPTED_FORMAT,
    version: 1,
    kdf: "PBKDF2-SHA-256",
    cipher: "AES-256-GCM",
    iterations: 1000,
    salt: "AAAAAAAAAAAAAAAAAAAAAA==",
    iv: "AAAAAAAAAAAAAAAA",
    ciphertext: "AAAAAAAAAAAAAAAAAAAAAA==",
  };
  await assert.rejects(() => decryptLibrary(weak, "correct horse"), /not supported/);
});
