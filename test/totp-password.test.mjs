import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { toBase32 } from "../shared/bytes.js";
import { DEFAULT_EXTENSION_SETTINGS, normalizeExtensionSettings } from "../shared/extension-settings.js";
import { originOf, safePageUrl, sameOrigin } from "../shared/origins.js";
import { generatePassword, passwordStrength } from "../shared/passwords.js";
import { totp, totpFromBase32, totpRemaining } from "../shared/totp.js";

const require = createRequire(import.meta.url);
const forms = require("../shared/formdetect.cjs");

test("RFC 6238 TOTP vectors", async () => {
  const sha1 = new TextEncoder().encode("12345678901234567890");
  const sha256 = new TextEncoder().encode("12345678901234567890123456789012");
  const sha512 = new TextEncoder().encode("1234567890123456789012345678901234567890123456789012345678901234");
  assert.equal(await totp(sha1, { time: 59, digits: 8, algorithm: "SHA-1" }), "94287082");
  assert.equal(await totp(sha1, { time: 59, digits: 6 }), "287082");
  assert.equal(await totp(sha1, { time: 1111111109, digits: 8 }), "07081804");
  assert.equal(await totp(sha1, { time: 1234567890, digits: 8 }), "89005924");
  assert.equal(await totp(sha1, { time: 2000000000, digits: 8 }), "69279037");
  assert.equal(await totp(sha256, { time: 59, digits: 8, algorithm: "SHA-256" }), "46119246");
  assert.equal(await totp(sha512, { time: 59, digits: 8, algorithm: "SHA-512" }), "90693936");
  assert.equal(await totpFromBase32(toBase32(sha1), { time: 59, digits: 8 }), "94287082");
  assert.equal(totpRemaining(30, 29_000), 1);
  assert.equal(totpRemaining(30, 30_000), 30);
});

test("password generator stays inside the requested alphabet", () => {
  for (let i = 0; i < 40; i += 1) {
    const password = generatePassword({ length: 20, lower: true, upper: true, digits: true, symbols: true, avoidAmbiguous: true });
    assert.equal(password.length, 20);
    assert.match(password, /[a-z]/);
    assert.match(password, /[A-Z]/);
    assert.match(password, /[2-9]/);
    assert.match(password, /[^A-Za-z0-9]/);
    assert.equal(/[0OIl1]/.test(password), false);
  }
  const values = new Set(Array.from({ length: 10 }, () => generatePassword({ length: 24, symbols: true })));
  assert.ok(values.size > 8);
});

test("strength and extension defaults", () => {
  assert.equal(passwordStrength("password").score, 0);
  assert.equal(passwordStrength("password").label, "Common password");
  assert.equal(passwordStrength("Correct-horse-battery-staple-99").score >= 3, true);
  assert.equal(DEFAULT_EXTENSION_SETTINGS.offerToSave, false);
  assert.equal(DEFAULT_EXTENSION_SETTINGS.autofill, false);
  const normalized = normalizeExtensionSettings({ offerToSave: "yes", autofill: 1, excludedOrigins: ["https://a.test", "https://a.test"] });
  assert.equal(normalized.offerToSave, false);
  assert.equal(normalized.autofill, false);
  assert.deepEqual(normalized.excludedOrigins, ["https://a.test"]);
});

test("origin match is exact and safe URLs drop queries", () => {
  assert.equal(sameOrigin("https://example.com/login", "https://example.com"), true);
  assert.equal(sameOrigin("https://example.com/login", "https://www.example.com"), false);
  assert.equal(sameOrigin("http://example.com/login", "https://example.com"), false);
  assert.equal(sameOrigin("not a url", "https://example.com"), false);
  assert.equal(safePageUrl("https://user:pw@example.com/login?code=secret#x"), "https://example.com/login");
  assert.equal(originOf("https://example.com/a"), "https://example.com");
});

test("form detection skips payment fields and reads logins", () => {
  assert.equal(forms.classifyInput({ type: "password", name: "password", autocomplete: "current-password" }), "password");
  assert.equal(forms.classifyInput({ type: "password", name: "password", autocomplete: "off" }), "password");
  assert.equal(forms.classifyInput({ type: "text", name: "cardnumber", autocomplete: "cc-number" }), "payment");
  assert.equal(forms.classifyInput({ type: "text", name: "cardnumber", autocomplete: "off" }), "payment");
  assert.equal(forms.classifyInput({ type: "email", name: "email", autocomplete: "username" }), "username");
  const login = forms.pickCredentials([
    { meta: { type: "email", name: "email", autocomplete: "username" }, value: "ada@example.com" },
    { meta: { type: "password", name: "password", autocomplete: "current-password" }, value: "example-password" },
  ]);
  assert.equal(login.blocked, false);
  assert.equal(login.username, "ada@example.com");
  assert.equal(login.password, "example-password");
  const card = forms.pickCredentials([
    { meta: { type: "text", autocomplete: "cc-number", name: "cc" }, value: "4242424242424242" },
    { meta: { type: "password", autocomplete: "cc-csc", name: "cvc" }, value: "123" },
  ]);
  assert.equal(card.blocked, true);
  assert.equal(forms.buttonLooksLikeAuth("Check in"), true);
  assert.equal(forms.buttonLooksLikeAuth("Sign up"), true);
  assert.equal(forms.buttonLooksLikeAuth("Learn more"), false);
});
