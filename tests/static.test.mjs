import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

test("the page does not load a third-party script, font, or tracker", () => {
  const html = read("index.html");
  assert.match(html, /script-src 'self'/);
  assert.match(html, /connect-src 'self' https:\/\/api\.github\.com/);
  const sources = [...html.matchAll(/<(?:script|link)[^>]*>/g)].map((match) => match[0]);
  for (const tag of sources) {
    assert.doesNotMatch(tag, /https?:\/\//i);
    assert.doesNotMatch(tag, /cdn|google|analytics|fonts\.g/i);
  }
  const scripts = fs.readdirSync(path.join(root, "assets")).filter((name) => name.endsWith(".js"));
  const urls = [];
  for (const name of scripts) {
    const found = read(path.join("assets", name)).match(/https?:\/\/[^"'`\s)]+/g) || [];
    for (const url of found) urls.push(`${name} ${url}`);
  }
  assert.ok(urls.some((line) => line.includes("https://api.github.com")));
  for (const line of urls) assert.match(line, /https:\/\/api\.github\.com/, line);
});

test("the manifest and license are present", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./");
  assert.ok(manifest.icons.length >= 2);
  assert.match(read("LICENSE"), /MIT License/);
  for (const file of ["README.md", "REQUIREMENTS.md", "ARCHITECTURE.md", "ROADMAP.md", "AGENT-HANDOFF.md", "sw.js"]) {
    assert.equal(fs.existsSync(path.join(root, file)), true, file);
  }
});
