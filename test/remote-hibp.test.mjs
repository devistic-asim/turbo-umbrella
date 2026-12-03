import assert from "node:assert/strict";
import test from "node:test";
import { b64ToBytes, bytesToUtf8 } from "../shared/bytes.js";
import { hibpRange, sha1Hex } from "../shared/hibp.js";
import { VAULT_FILENAME } from "../shared/crypto.js";
import {
  codeChallenge,
  gdriveWrite,
  githubReadVault,
  githubWriteVault,
  googleAuthUrl,
  parseGithubRepo,
  randomVerifier,
} from "../shared/remote.js";

test("HIBP sends only a 5 character hash prefix", async () => {
  const hash = await sha1Hex("correct-horse-battery");
  let seen = "";
  const result = await hibpRange("correct-horse-battery", async (url) => {
    seen = url;
    return {
      ok: true,
      status: 200,
      async text() {
        return `${hash.slice(5)}:7\r\n0123456789ABCDEF0123456789ABCDEF0123456:1\r\n`;
      },
    };
  });
  assert.equal(result.count, 7);
  assert.equal(result.prefix, hash.slice(0, 5));
  const prefix = seen.split("/").pop();
  assert.equal(prefix.length, 5);
  assert.equal(seen.includes("correct-horse-battery"), false);
  assert.equal(seen.includes(hash), false);
  const missing = await hibpRange("correct-horse-battery", async () => ({
    ok: true,
    status: 200,
    async text() {
      return "0123456789ABCDEF0123456789ABCDEF0123456:1\r\n";
    },
  }));
  assert.equal(missing.count, 0);
});

test("GitHub sync reads and writes ciphertext only", async () => {
  assert.deepEqual(parseGithubRepo("https://github.com/ada/private-vault.git"), { owner: "ada", repo: "private-vault" });
  assert.deepEqual(parseGithubRepo("ada/private-vault"), { owner: "ada", repo: "private-vault" });
  assert.throws(() => parseGithubRepo("not a repo"));
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (options.method === "PUT") {
      const body = JSON.parse(options.body);
      const decoded = bytesToUtf8(b64ToBytes(body.content));
      assert.equal(decoded, "{\"format\":\"devistic-vault\"}");
      assert.equal(decoded.includes("hunter2"), false);
      assert.equal(url.includes("ghp_testtoken"), false);
      return { ok: true, status: 201, async json() { return { content: { sha: "sha-2" } }; } };
    }
    return { ok: false, status: 404, async json() { return { message: "Not Found" }; } };
  };
  const read = await githubReadVault({ token: "ghp_testtoken", repo: "ada/private-vault", fetchImpl });
  assert.equal(read.exists, false);
  const write = await githubWriteVault({
    token: "ghp_testtoken",
    repo: "ada/private-vault",
    text: '{"format":"devistic-vault"}',
    fetchImpl,
  });
  assert.equal(write.sha, "sha-2");
  assert.ok(calls[0].url.includes(`/contents/${VAULT_FILENAME}`));
  assert.equal(calls[0].options.headers.Authorization, "Bearer ghp_testtoken");
  assert.equal(calls[1].options.headers.Authorization, "Bearer ghp_testtoken");
});

test("Google OAuth URL is PKCE and Drive uploads stay in appDataFolder", async () => {
  const verifier = randomVerifier();
  const challenge = await codeChallenge(verifier);
  const url = new URL(googleAuthUrl({
    clientId: "client-id.apps.googleusercontent.com",
    redirectUri: "http://127.0.0.1:8787/oauth.html",
    state: "state-1",
    challenge,
  }));
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("scope"), "https://www.googleapis.com/auth/drive.appdata");
  assert.equal(url.searchParams.get("code_challenge"), challenge);
  assert.equal(url.searchParams.get("client_secret"), null);
  let uploaded = "";
  const created = await gdriveWrite({
    accessToken: "ya29.token",
    text: "{\"format\":\"devistic-vault\"}",
    fetchImpl: async (target, options) => {
      uploaded = options.body;
      assert.equal(target.includes("uploadType=multipart"), true);
      assert.equal(options.headers.Authorization, "Bearer ya29.token");
      return { ok: true, status: 200, async json() { return { id: "file-1" }; } };
    },
  });
  assert.equal(created.id, "file-1");
  assert.ok(uploaded.includes('"parents":["appDataFolder"]'));
  assert.equal(uploaded.includes("ya29.token"), false);
});
