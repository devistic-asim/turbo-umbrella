import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crawlPakistan } from "./pk-gov-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const snapshotPath = path.join(root, "data", "pk-gov.json");
const PORT = Number(process.env.PORT || 8787);
const cache = new Map();
const CACHE_MS = 3 * 60 * 1000;

function cacheKey(keywords) {
  return String(keywords || "").trim().toLowerCase();
}

async function cachedCrawl(keywords) {
  const key = cacheKey(keywords);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    return Object.assign({}, hit.body, { cached: true });
  }
  const body = await crawlPakistan({ keywords: keywords });
  cache.set(key, { at: Date.now(), body: body });
  return Object.assign({}, body, { cached: false });
}

function send(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Accept, Content-Type",
    "Cache-Control": "public, max-age=180"
  });
  res.end(body);
}

async function snapshot() {
  const body = await crawlPakistan({ keywords: "" });
  body.mode = "snapshot";
  await mkdir(path.dirname(snapshotPath), { recursive: true });
  await writeFile(snapshotPath, JSON.stringify(body, null, 2) + "\n");
  for (const source of body.sources) {
    console.log(String(source.status).padEnd(14), String(source.kept).padStart(3), source.name, "-", source.reason.slice(0, 110));
  }
  console.log("wrote", body.jobCount, "jobs to", snapshotPath);
}

function listen() {
  const server = createServer(async (req, res) => {
    if (!req.url) {
      send(res, 400, { error: "Missing URL" });
      return;
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "Accept, Content-Type"
      });
      res.end();
      return;
    }
    const url = new URL(req.url, "http://localhost:" + PORT);
    if (url.pathname === "/health") {
      send(res, 200, { ok: true });
      return;
    }
    if (url.pathname !== "/pk-gov") {
      send(res, 404, { error: "Use /pk-gov?keywords=react,python" });
      return;
    }
    try {
      const body = await cachedCrawl(url.searchParams.get("keywords") || "");
      send(res, 200, body);
    } catch (err) {
      send(res, 500, { error: String(err && err.message || err).slice(0, 200) });
    }
  });
  server.listen(PORT, "127.0.0.1", () => {
    console.log("Pakistan government crawler at http://127.0.0.1:" + PORT + "/pk-gov");
  });
}

const snapshotMode = process.argv.includes("--snapshot") || process.argv.includes("--once");
if (snapshotMode) {
  snapshot().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  listen();
}
