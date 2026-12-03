/* Local static server. Listens on 127.0.0.1 only. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const ALLOWED_EXT = new Set([".html", ".css", ".js", ".mjs", ".json", ".webmanifest", ".svg", ".png", ".csv", ".txt", ".md", ".ico"]);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".csv": "text/csv; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".ico": "image/x-icon"
};

export function isAllowedHost(header) {
  const host = String(header || "").trim().toLowerCase();
  const name = host.replace(/:\d+$/, "");
  return name === "127.0.0.1" || name === "localhost";
}

export function resolveStatic(root, urlPath) {
  let pathname = String(urlPath || "/").split("?")[0].split("#")[0];
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (pathname.includes("\0")) return null;
  const parts = pathname.split("/").filter((part) => part.length > 0);
  if (parts.some((part) => part === "." || part === ".." || part.startsWith("."))) return null;
  const base = path.resolve(root);
  const full = path.resolve(base, ...parts);
  if (full !== base && !full.startsWith(base + path.sep)) return null;
  if (parts.length === 0) return full;
  const ext = path.extname(full).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) return null;
  return full;
}

function send(res, status, body, headers) {
  res.writeHead(status, {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-cache",
    ...headers
  });
  res.end(body);
}

export function handleRequest(req, res, root) {
  if (!isAllowedHost(req.headers.host)) {
    send(res, 403, "Forbidden\n", { "Content-Type": "text/plain; charset=utf-8" });
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    send(res, 405, "Method not allowed\n", { "Content-Type": "text/plain; charset=utf-8", Allow: "GET, HEAD" });
    return;
  }
  const resolved = resolveStatic(root, req.url || "/");
  if (!resolved) {
    send(res, 400, "Bad path\n", { "Content-Type": "text/plain; charset=utf-8" });
    return;
  }
  let filePath = resolved;
  try {
    const stat = fs.existsSync(filePath) ? fs.statSync(filePath) : null;
    if (stat && stat.isDirectory()) filePath = path.join(filePath, "index.html");
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      send(res, 404, "Not found\n", { "Content-Type": "text/plain; charset=utf-8" });
      return;
    }
    const finalStat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": finalStat.size,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-cache"
    };
    res.writeHead(200, headers);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  } catch {
    send(res, 500, "Read failed\n", { "Content-Type": "text/plain; charset=utf-8" });
  }
}

export function startServer(options = {}) {
  const host = "127.0.0.1";
  const port = options.port ?? 4173;
  const root = options.root || repoRoot;
  const server = http.createServer((req, res) => handleRequest(req, res, root));
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
}

function openBrowser(url) {
  const command = process.platform === "win32" ? "cmd" : process.platform === "darwin" ? "open" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    const child = spawn(command, args, { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch {
    /* The printed URL is enough when no opener exists. */
  }
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const arg = Number(process.argv[2]);
  const port = Number.isInteger(arg) && arg > 0 && arg < 65536 ? arg : (Number(process.env.PORT) || 4173);
  try {
    const server = await startServer({ port });
    const shown = server.address().port;
    const url = `http://127.0.0.1:${shown}/`;
    console.log(`Devistic Expenses  ${url}`);
    console.log("This server accepts connections on 127.0.0.1 only.");
    if (process.env.NO_OPEN !== "1") openBrowser(url);
  } catch (err) {
    if (err && err.code === "EADDRINUSE") {
      console.error(`Port ${port} is already in use. Try: node server/local-server.mjs ${port + 1}`);
      process.exit(1);
    }
    throw err;
  }
}
