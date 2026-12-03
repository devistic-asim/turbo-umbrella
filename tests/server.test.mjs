import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { startServer } from "../server/local-server.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function request(port, method, urlPath, { headers = {}, body = "" } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: "127.0.0.1",
      port,
      method,
      path: urlPath,
      headers,
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          text: Buffer.concat(chunks).toString("utf8"),
        });
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

test("local server stays on loopback and accepts the extension inbox", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bookmarks-"));
  const started = await startServer({
    root,
    port: 0,
    inboxFile: path.join(dir, "inbox.json"),
    libraryFile: path.join(dir, "library.json"),
  });
  try {
    assert.equal(started.host, "127.0.0.1");
    const home = await request(started.port, "GET", "/");
    assert.equal(home.status, 200);
    assert.match(home.text, /Devistic Bookmarks/);
    assert.match(home.headers["content-security-policy"], /script-src 'self'/);

    const hidden = await request(started.port, "GET", "/.git/config");
    assert.equal(hidden.status, 404);
    const dataFile = await request(started.port, "GET", "/data/library.json");
    assert.equal(dataFile.status, 404);

    const blocked = await request(started.port, "GET", "/", { headers: { Host: "evil.test" } });
    assert.equal(blocked.status, 403);

    const origin = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
    const allowed = await request(started.port, "OPTIONS", "/api/inbox", {
      headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
    });
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers["access-control-allow-origin"], origin);
    const foreign = await request(started.port, "GET", "/api/health", {
      headers: { Origin: "https://evil.example" },
    });
    assert.equal(foreign.headers["access-control-allow-origin"], undefined);

    const posted = await request(started.port, "POST", "/api/inbox", {
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({
        item: {
          id: "66666666-6666-4666-8666-666666666666",
          name: "From the extension",
          url: "https://example.com/from-extension",
          description: "Saved from the popup",
        },
      }),
    });
    assert.equal(posted.status, 201);
    const inbox = await request(started.port, "GET", "/api/inbox");
    assert.equal(inbox.status, 200);
    assert.match(inbox.text, /from-extension/);
    const acked = await request(started.port, "POST", "/api/inbox/ack", {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: ["66666666-6666-4666-8666-666666666666"] }),
    });
    assert.equal(acked.status, 200);
    const empty = await request(started.port, "GET", "/api/inbox");
    assert.deepEqual(JSON.parse(empty.text).items, []);

    const library = { format: "devistic-bookmarks", version: 1, items: [], conflicts: [] };
    const put = await request(started.port, "PUT", "/api/library", {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(library),
    });
    assert.equal(put.status, 200);
    const got = await request(started.port, "GET", "/api/library");
    assert.equal(got.status, 200);
    assert.equal(JSON.parse(got.text).format, "devistic-bookmarks");
    const rejected = await request(started.port, "POST", "/api/inbox", {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item: { name: "no url" } }),
    });
    assert.equal(rejected.status, 400);
  } finally {
    await new Promise((resolve) => started.server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
