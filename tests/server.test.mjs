import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { HOST, createServer, locate, safeResolve } from "../server/local-server.mjs";

test("the server is loopback only and rejects traversal", () => {
  assert.equal(HOST, "127.0.0.1");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "roz-root-"));
  fs.writeFileSync(path.join(root, "index.html"), "ok");
  fs.mkdirSync(path.join(root, "assets"));
  fs.writeFileSync(path.join(root, "assets", "app.js"), "export {}");
  assert.equal(safeResolve(root, "/../.git/config"), null);
  assert.equal(safeResolve(root, "/%2e%2e/.git/HEAD"), null);
  assert.equal(safeResolve(root, "/assets/../../.git/HEAD"), null);
  assert.equal(safeResolve(root, "/%00"), null);
  assert.equal(locate(root, "/assets").error, 404);
  assert.equal(locate(root, "/missing.js").error, 404);
  assert.equal(path.basename(locate(root, "/").file), "index.html");
  assert.equal(path.basename(locate(root, "/assets/app.js").file), "app.js");
});

test("GET and HEAD serve the file and other methods are refused", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "roz-http-"));
  fs.writeFileSync(path.join(root, "index.html"), "<!doctype html><title>Roz</title>");
  const server = createServer(root);
  await new Promise((resolve) => server.listen(0, HOST, resolve));
  const { port, address } = server.address();
  assert.equal(address, "127.0.0.1");
  try {
    const page = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    assert.match(await page.text(), /Roz/);
    const head = await fetch(`http://127.0.0.1:${port}/`, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    const denied = await fetch(`http://127.0.0.1:${port}/`, { method: "POST" });
    assert.equal(denied.status, 405);
    const missing = await fetch(`http://127.0.0.1:${port}/nope`);
    assert.equal(missing.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
