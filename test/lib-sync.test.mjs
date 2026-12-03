import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

test("extension lib matches the shared modules", () => {
  execFileSync(process.execPath, ["scripts/sync-lib.mjs"], { stdio: "inherit" });
  const pairs = [
    ["shared/bytes.js", "extension/lib/bytes.js"],
    ["shared/crypto.js", "extension/lib/crypto.js"],
    ["shared/vault.js", "extension/lib/vault.js"],
    ["shared/totp.js", "extension/lib/totp.js"],
    ["shared/passwords.js", "extension/lib/passwords.js"],
    ["shared/origins.js", "extension/lib/origins.js"],
    ["shared/extension-settings.js", "extension/lib/extension-settings.js"],
    ["shared/formdetect.cjs", "extension/lib/formdetect.js"],
  ];
  for (const [source, copy] of pairs) {
    assert.equal(readFileSync(copy, "utf8"), readFileSync(source, "utf8"));
  }
});
