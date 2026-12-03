#!/usr/bin/env node
/**
 * Loopback-only static server for Devistic Vault.
 * It also proxies the Google token endpoint and the GitHub device-flow
 * endpoints, because those reject browser CORS. It does not store tokens.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = "127.0.0.1";
const DEFAULT_PORT = Number(process.env.PORT || 8787);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BODY_LIMIT = 1024 * 1024;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self' https://api.pwnedpasswords.com https://api.github.com https://accounts.google.com https://oauth2.googleapis.com https://www.googleapis.com",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join("; ");

function securityHeaders() {
  return {
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cache-Control": "no-store",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
}

function allowedHost(req) {
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(String(req.headers.host || ""));
}

function allowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  } catch {
    return false;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        reject(Object.assign(new Error("too-big"), { status: 413 }));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res, status, body, headers = {}) {
  const payload = Buffer.from(body);
  res.writeHead(status, { "Content-Length": payload.length, ...securityHeaders(), ...headers });
  res.end(payload);
}

function filePath(urlPath) {
  const pathname = decodeURIComponent(urlPath.split("?")[0]);
  if (pathname.includes("\0")) return null;
  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  if (!relative || relative.split("/").some((part) => part === ".." || part === ".git" || part.startsWith("."))) return null;
  const full = path.resolve(ROOT, relative);
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) return null;
  return full;
}

async function proxyGoogle(req, res) {
  const input = JSON.parse(await readBody(req));
  const fields = new URLSearchParams();
  fields.set("client_id", String(input.client_id || ""));
  if (input.grant_type === "refresh_token") {
    fields.set("grant_type", "refresh_token");
    fields.set("refresh_token", String(input.refresh_token || ""));
  } else {
    fields.set("grant_type", "authorization_code");
    fields.set("code", String(input.code || ""));
    fields.set("redirect_uri", String(input.redirect_uri || ""));
    fields.set("code_verifier", String(input.code_verifier || ""));
  }
  const upstream = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: fields,
  });
  const text = await upstream.text();
  send(res, upstream.status, text, { "Content-Type": "application/json; charset=utf-8" });
}

async function proxyGithubDevice(req, res) {
  const input = JSON.parse(await readBody(req));
  const polling = input.action === "poll";
  const endpoint = polling ? "https://github.com/login/oauth/access_token" : "https://github.com/login/device/code";
  const fields = new URLSearchParams();
  fields.set("client_id", String(input.client_id || ""));
  if (polling) {
    fields.set("device_code", String(input.device_code || ""));
    fields.set("grant_type", "urn:ietf:params:oauth:grant-type:device_code");
  } else fields.set("scope", "repo");
  const upstream = await fetch(endpoint, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: fields,
  });
  const text = await upstream.text();
  send(res, upstream.status, text, { "Content-Type": "application/json; charset=utf-8" });
}

async function route(req, res) {
  if (!allowedHost(req)) {
    send(res, 403, "Forbidden");
    return;
  }
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method === "POST" && (url.pathname === "/_devistic/google/token" || url.pathname === "/_devistic/github/device")) {
    if (!allowedOrigin(req) || req.headers["x-devistic-vault"] !== "1") {
      send(res, 403, "Forbidden");
      return;
    }
    if (url.pathname === "/_devistic/google/token") await proxyGoogle(req, res);
    else await proxyGithubDevice(req, res);
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    send(res, 405, "Method not allowed");
    return;
  }
  const full = filePath(url.pathname);
  if (!full) {
    send(res, 404, "Not found");
    return;
  }
  let stat;
  try {
    stat = fs.statSync(full);
  } catch {
    send(res, 404, "Not found");
    return;
  }
  if (!stat.isFile()) {
    send(res, 404, "Not found");
    return;
  }
  const ext = path.extname(full).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  const headers = { ...securityHeaders(), "Content-Type": type, "Content-Length": stat.size };
  res.writeHead(200, headers);
  if (req.method === "HEAD") res.end();
  else fs.createReadStream(full).pipe(res);
}

export function startServer({ port = DEFAULT_PORT } = {}) {
  const server = http.createServer((req, res) => {
    route(req, res).catch((error) => {
      if (res.headersSent) return;
      const status = error.status || 500;
      send(res, status, status === 413 ? "Request too large" : "Server error");
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, HOST, () => resolve(server));
  });
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  startServer()
    .then((server) => {
      const address = server.address();
      console.log(`Devistic Vault at http://${HOST}:${address.port}/`);
      console.log("This server accepts connections on 127.0.0.1 only.");
    })
    .catch((error) => {
      console.error(error.code === "EADDRINUSE" ? `Port ${DEFAULT_PORT} is already in use.` : "Could not start the server.");
      process.exit(1);
    });
}
