/**
 * Serves the app on 127.0.0.1 only, plus a small inbox the browser extension can post to.
 * It is not a multi-user server and it does not check links (that would be an open proxy).
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAX_JSON = 8_000_000;
const MAX_INBOX = 500;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
};

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'sha256-F1bU/1Z4MeMikRFFuwPQaVJJWcZr9KFa6Xjx9Bl/J5c='",
  "img-src 'self' data: https: http:",
  "connect-src 'self' https: http:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "manifest-src 'self'",
  "worker-src 'self'",
].join("; ");

function allowedOrigin(origin) {
  return /^chrome-extension:\/\/[a-p]{32}$/.test(origin)
    || /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin)
    || /^http:\/\/localhost(:\d+)?$/.test(origin);
}

function applyCors(req, res) {
  const origin = req.headers.origin || "";
  if (!allowedOrigin(origin)) return;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "600");
}

function send(res, status, body, type = "application/json; charset=utf-8") {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": type,
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_JSON) {
        reject(Object.assign(new Error("Body is too large."), { code: "LIMIT" }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function readJsonFile(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (error && error.code === "ENOENT") return fallback;
    throw error;
  }
}

function writeJsonFile(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

function sanitizeInboxItem(input) {
  if (!input || typeof input !== "object") return null;
  if (typeof input.url !== "string" || !input.url.trim() || input.url.length > 2000) return null;
  if (input.name != null && typeof input.name !== "string") return null;
  if (input.description != null && typeof input.description !== "string") return null;
  const id = typeof input.id === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(input.id) ? input.id : "";
  return {
    id,
    name: String(input.name || "").slice(0, 300),
    url: input.url.trim(),
    description: String(input.description || "").slice(0, 4000),
    tags: Array.isArray(input.tags) ? input.tags.slice(0, 30).map((tag) => String(tag).slice(0, 40)) : [],
    folder: String(input.folder || "").slice(0, 80),
    favourite: Boolean(input.favourite),
    createdAt: typeof input.createdAt === "string" ? input.createdAt.slice(0, 40) : "",
    updatedAt: typeof input.updatedAt === "string" ? input.updatedAt.slice(0, 40) : "",
    deletedAt: null,
  };
}

function safeFile(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    return null;
  }
  const cleaned = decoded.replace(/^\/+/, "");
  if (!cleaned) return path.join(root, "index.html");
  const parts = cleaned.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || part.startsWith("."))) return null;
  if (parts[0] === "data" || parts[0] === "node_modules") return null;
  const full = path.resolve(root, cleaned);
  const relative = path.relative(path.resolve(root), full);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return full;
}

export function createApp({ root = ROOT, inboxFile, libraryFile } = {}) {
  const inboxPath = inboxFile || path.join(root, "data", "inbox.json");
  const libraryPath = libraryFile || path.join(root, "data", "library.json");
  let chain = Promise.resolve();
  const enqueue = (fn) => {
    const run = chain.then(fn, fn);
    chain = run.then(() => {}, () => {});
    return run;
  };

  return function handle(req, res) {
    const host = String(req.headers.host || "").replace(/:\d+$/, "");
    if (host !== "127.0.0.1" && host !== "localhost") {
      send(res, 403, { error: "This server only answers on localhost." });
      return;
    }
    applyCors(req, res);
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Content-Length": 0 });
      res.end();
      return;
    }
    let pathname = "/";
    try {
      pathname = new URL(req.url || "/", "http://127.0.0.1").pathname;
    } catch {
      send(res, 400, { error: "Bad request." });
      return;
    }

    if (pathname === "/api/health" && req.method === "GET") {
      send(res, 200, { ok: true });
      return;
    }
    if (pathname === "/api/inbox" && req.method === "GET") {
      enqueue(async () => {
        const data = readJsonFile(inboxPath, { items: [] });
        send(res, 200, { items: Array.isArray(data.items) ? data.items : [] });
      }).catch(() => send(res, 500, { error: "Could not read the inbox." }));
      return;
    }
    if (pathname === "/api/inbox" && req.method === "POST") {
      enqueue(async () => {
        const text = await readBody(req);
        const body = JSON.parse(text || "{}");
        const item = sanitizeInboxItem(body.item || body);
        if (!item) {
          send(res, 400, { error: "The link was not accepted." });
          return;
        }
        if (!item.id) item.id = crypto.randomUUID();
        const data = readJsonFile(inboxPath, { items: [] });
        const items = Array.isArray(data.items) ? data.items : [];
        if (items.length >= MAX_INBOX) {
          send(res, 413, { error: "The inbox is full. Open the app so it can file the waiting links." });
          return;
        }
        items.push(item);
        writeJsonFile(inboxPath, { items });
        send(res, 201, { ok: true, id: item.id });
      }).catch((error) => {
        if (error && error.code === "LIMIT") send(res, 413, { error: "That upload is too large." });
        else send(res, 400, { error: "The link was not accepted." });
      });
      return;
    }
    if (pathname === "/api/inbox/ack" && req.method === "POST") {
      enqueue(async () => {
        const text = await readBody(req);
        const body = JSON.parse(text || "{}");
        const ids = new Set(Array.isArray(body.ids) ? body.ids.map(String) : []);
        const data = readJsonFile(inboxPath, { items: [] });
        const items = (Array.isArray(data.items) ? data.items : []).filter((item) => !ids.has(String(item.id)));
        writeJsonFile(inboxPath, { items });
        send(res, 200, { ok: true, remaining: items.length });
      }).catch(() => send(res, 400, { error: "Could not update the inbox." }));
      return;
    }
    if (pathname === "/api/library" && req.method === "GET") {
      enqueue(async () => {
        try {
          const text = fs.readFileSync(libraryPath, "utf8");
          send(res, 200, text, "application/json; charset=utf-8");
        } catch (error) {
          if (error && error.code === "ENOENT") send(res, 404, { error: "No local library file yet." });
          else send(res, 500, { error: "Could not read the library file." });
        }
      }).catch(() => send(res, 500, { error: "Could not read the library file." }));
      return;
    }
    if (pathname === "/api/library" && req.method === "PUT") {
      enqueue(async () => {
        const text = await readBody(req);
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          send(res, 400, { error: "The library file must be a JSON object." });
          return;
        }
        fs.mkdirSync(path.dirname(libraryPath), { recursive: true });
        const tmp = `${libraryPath}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(parsed));
        fs.renameSync(tmp, libraryPath);
        send(res, 200, { ok: true });
      }).catch((error) => {
        if (error && error.code === "LIMIT") send(res, 413, { error: "That library is too large." });
        else send(res, 400, { error: "The library was not valid JSON." });
      });
      return;
    }
    if (pathname.startsWith("/api/")) {
      send(res, 404, { error: "No such API." });
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      send(res, 405, { error: "Method not allowed." });
      return;
    }
    const filePath = safeFile(root, pathname);
    if (!filePath) {
      send(res, 404, { error: "Not found." });
      return;
    }
    fs.stat(filePath, (error, stat) => {
      const target = !error && stat.isDirectory() ? path.join(filePath, "index.html") : filePath;
      if (error || stat.isDirectory()) {
        fs.stat(target, (dirError, dirStat) => {
          if (dirError || !dirStat.isFile()) {
            send(res, 404, { error: "Not found." });
            return;
          }
          streamFile(target, req, res);
        });
        return;
      }
      if (!stat.isFile()) {
        send(res, 404, { error: "Not found." });
        return;
      }
      streamFile(filePath, req, res);
    });
  };
}

function streamFile(filePath, req, res) {
  const ext = path.extname(filePath).toLowerCase();
  const type = TYPES[ext] || "application/octet-stream";
  const headers = {
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": CSP,
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  };
  if (ext === ".html" || path.basename(filePath) === "sw.js") headers["Cache-Control"] = "no-cache";
  res.writeHead(200, headers);
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) send(res, 404, { error: "Not found." });
    else res.destroy();
  });
  stream.pipe(res);
}

export function startServer({ root = ROOT, host = "127.0.0.1", port = 8787, inboxFile, libraryFile } = {}) {
  if (host !== "127.0.0.1") {
    throw new Error("Refusing to bind to anything except 127.0.0.1.");
  }
  const server = http.createServer(createApp({ root, inboxFile, libraryFile }));
  server.requestTimeout = 30_000;
  server.headersTimeout = 20_000;
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      resolve({ server, host, port: address.port });
    });
  });
}

const launchedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (launchedDirectly) {
  const port = Number(process.env.PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("PORT must be a number from 1 to 65535.");
    process.exit(1);
  }
  startServer({ port }).then(({ port: chosen }) => {
    console.log(`Devistic Bookmarks is at http://127.0.0.1:${chosen}`);
    console.log("This server answers only on this computer. Leave this window open while you use the app.");
  }).catch((error) => {
    console.error(error && error.code === "EADDRINUSE"
      ? `Port ${port} is already in use. Close the other copy, or set PORT to a free port.`
      : error.message);
    process.exit(1);
  });
}
