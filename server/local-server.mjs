/**
 * Static server for Roz. Listens on 127.0.0.1 only.
 * Node 18 or newer. No packages.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HOST = "127.0.0.1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

export function safeResolve(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(String(urlPath || "/").split("?")[0].split("#")[0]);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const parts = decoded.split("/").filter((part) => part !== "");
  if (parts.some((part) => part === "..")) return null;
  const base = path.resolve(root);
  const full = path.resolve(base, parts.join(path.sep));
  if (full !== base && !full.startsWith(base + path.sep)) return null;
  return full;
}

export function locate(root, urlPath) {
  const resolved = safeResolve(root, urlPath);
  if (!resolved) return { error: 400 };
  const pathOnly = String(urlPath || "/").split("?")[0];
  const wantsIndex = pathOnly === "/" || pathOnly.endsWith("/");
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    return { error: 404 };
  }
  let file = resolved;
  if (stat.isDirectory()) {
    if (!wantsIndex) return { error: 404 };
    file = path.join(resolved, "index.html");
  }
  let real;
  try {
    real = fs.realpathSync(file);
  } catch {
    return { error: 404 };
  }
  const base = path.resolve(root);
  if (real !== base && !real.startsWith(base + path.sep)) return { error: 404 };
  return { file: real };
}

export function createServer(root) {
  const base = path.resolve(root);
  return http.createServer((req, res) => {
    const method = req.method || "GET";
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
      res.end(method === "HEAD" ? undefined : "Method not allowed");
      return;
    }
    const found = locate(base, req.url || "/");
    if (found.error) {
      const body = found.error === 400 ? "Bad path" : "Not found";
      res.writeHead(found.error, {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      });
      res.end(method === "HEAD" ? undefined : body);
      return;
    }
    const stat = fs.statSync(found.file);
    const type = MIME[path.extname(found.file).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": stat.size,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-cache",
    });
    if (method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(found.file).pipe(res);
  });
}

function runningAsCli() {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (runningAsCli()) {
  const port = Number(process.argv[2] || process.env.PORT || 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("Port must be an integer from 1 to 65535.");
    process.exit(1);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const server = createServer(root);
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") console.error(`Port ${port} is already in use.`);
    else console.error(error.message);
    process.exit(1);
  });
  server.listen(port, HOST, () => {
    const address = server.address();
    console.log(`Roz is running at http://${address.address}:${address.port}/`);
  });
}
