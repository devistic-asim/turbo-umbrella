import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = [
  "index.html",
  "sw.js",
  "manifest.webmanifest",
  "assets/app.js",
  "assets/core.js",
  "assets/db.js",
  "assets/sync.js",
  "assets/styles.css",
  "assets/theme-init.js"
];

const banned = [
  /cdn\./i,
  /unpkg/i,
  /jsdelivr/i,
  /googleapis/i,
  /googletagmanager/i,
  /google-analytics/i,
  /fonts\.gstatic/i,
  /cloudflare/i
];

test("the app does not load third-party scripts or trackers", () => {
  files.forEach((file) => {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    banned.forEach((pattern) => assert.equal(pattern.test(text), false, file + " matches " + pattern));
    if (file.endsWith(".html")) {
      const scripts = [...text.matchAll(/<script[^>]+src="([^"]+)"/g)].map((match) => match[1]);
      scripts.forEach((src) => assert.equal(/^(https?:)?\/\//.test(src), false, src));
      assert.match(text, /Content-Security-Policy/);
    }
  });
  const sync = fs.readFileSync(path.join(root, "assets/sync.js"), "utf8");
  assert.match(sync, /api\.github\.com/);
});
