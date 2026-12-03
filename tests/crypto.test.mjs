import assert from "node:assert/strict";
import test from "node:test";
import { decryptJson, DEFAULT_ITERATIONS, encryptJson, isEnvelope } from "../assets/crypto-box.js";
import { decodeContent, encodeContent, githubHeaders } from "../assets/github.js";
import { escapeHtml } from "../assets/text.js";

test("a passphrase round-trips and a wrong one fails", async () => {
  const secret = { format: "roz-todo", version: 1, tasks: [{ title: "کرایہ" }] };
  const envelope = await encryptJson(secret, "correct horse", 1000);
  assert.equal(isEnvelope(envelope), true);
  assert.equal(envelope.kdf, "PBKDF2-SHA-256");
  assert.deepEqual(await decryptJson(envelope, "correct horse"), secret);
  await assert.rejects(() => decryptJson(envelope, "nope"), /Wrong passphrase/);
});

test("the default KDF work factor is at least 100000", () => {
  assert.ok(DEFAULT_ITERATIONS >= 100000);
});

test("GitHub content encoding keeps unicode and the token stays in the header", () => {
  const text = "Roz — روز";
  assert.equal(decodeContent(encodeContent(text)), text);
  const headers = githubHeaders("ghp_example");
  assert.equal(headers.Authorization, "Bearer ghp_example");
  assert.equal(headers.Accept, "application/vnd.github+json");
  assert.throws(() => githubHeaders(""), /token/i);
});

test("HTML escape neutralises markup", () => {
  assert.equal(escapeHtml(`<img src=x onerror=alert(1)>&"'`), "&lt;img src=x onerror=alert(1)&gt;&amp;&quot;&#39;");
});
