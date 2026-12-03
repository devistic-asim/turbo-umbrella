import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer, resolveStatic, isAllowedHost } from "../server/local-server.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function raw(port, urlPath, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: urlPath, method: "GET", headers }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8"), type: res.headers["content-type"] || "" }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("path resolver stays inside the folder and rejects dot files", () => {
  assert.equal(path.basename(resolveStatic(root, "/index.html")), "index.html");
  assert.equal(resolveStatic(root, "/"), root);
  assert.equal(resolveStatic(root, "/../.git/config"), null);
  assert.equal(resolveStatic(root, "/%2e%2e/%2e%2e/etc/passwd"), null);
  assert.equal(resolveStatic(root, "/.git/config"), null);
  assert.equal(resolveStatic(root, "/.env"), null);
  assert.equal(isAllowedHost("127.0.0.1:4173"), true);
  assert.equal(isAllowedHost("localhost:4173"), true);
  assert.equal(isAllowedHost("evil.example"), false);
});

test("server binds loopback, serves the app, and blocks traversal", async () => {
  const server = await startServer({ port: 0, root });
  const address = server.address();
  assert.equal(address.address, "127.0.0.1");
  try {
    const home = await raw(address.port, "/");
    assert.equal(home.status, 200);
    assert.match(home.body, /Devistic Expenses/);
    assert.match(home.type, /text\/html/);
    const escaped = await raw(address.port, "/%2e%2e/%2e%2e/etc/passwd");
    assert.equal(escaped.status, 400);
    const hidden = await raw(address.port, "/.git/config");
    assert.equal(hidden.status, 400);
    const foreign = await raw(address.port, "/", { host: "evil.example" });
    assert.equal(foreign.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
