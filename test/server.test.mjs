import assert from "node:assert/strict";
import test from "node:test";
import { startServer } from "../server/local-server.mjs";

test("local server stays on loopback and refuses foreign proxy calls", async () => {
  const server = await startServer({ port: 0 });
  try {
    const address = server.address();
    assert.equal(address.address, "127.0.0.1");
    const base = `http://127.0.0.1:${address.port}`;
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get("content-security-policy"), /default-src 'self'/);
    assert.equal(home.headers.get("referrer-policy"), "no-referrer");
    const html = await home.text();
    assert.match(html, /Devistic Vault/);
    const login = await fetch(`${base}/test-pages/login.html`);
    assert.equal(login.status, 200);
    const secret = await fetch(`${base}/.git/config`);
    assert.equal(secret.status, 404);
    const traversal = await fetch(`${base}/../.git/config`);
    assert.equal(traversal.status, 404);
    const denied = await fetch(`${base}/_devistic/google/token`, {
      method: "POST",
      headers: { Origin: "https://evil.test", "Content-Type": "application/json", "X-Devistic-Vault": "1" },
      body: JSON.stringify({ client_id: "x", code: "y" }),
    });
    assert.equal(denied.status, 403);
    const noHeader = await fetch(`${base}/_devistic/google/token`, {
      method: "POST",
      headers: { Origin: base, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(noHeader.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
