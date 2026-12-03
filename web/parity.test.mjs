import fs from "fs";
import vm from "vm";
import { fileURLToPath } from "url";
import path from "path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "web", "index.html"), "utf8");
const match = html.match(/<script id="pattern-gen-core">([\s\S]*?)<\/script>/);
if (!match) {
  console.error("missing core script");
  process.exit(1);
}
const banned = ["fetch(", "XMLHttpRequest", "WebSocket", "EventSource", "http://", "https://", "navigator.sendBeacon", "Math.random"];
for (const token of banned) {
  if (html.includes(token)) {
    console.error("disallowed token in web/index.html: " + token);
    process.exit(1);
  }
}
if (!html.includes("connect-src 'none'")) {
  console.error("web/index.html must set connect-src 'none'");
  process.exit(1);
}

const sandbox = {
  console,
  crypto: globalThis.crypto,
  Uint8Array,
  Uint32Array,
  BigInt,
  Map,
  Set,
  Array,
  Object,
  String,
  Error,
  TypeError,
  RangeError,
  JSON,
  Math,
  Number,
  parseInt,
  isNaN,
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(match[1], sandbox, { filename: "web/index.html" });
const PG = sandbox.PatternGen;
if (!PG || typeof PG.infer !== "function" || typeof PG.generate !== "function") {
  console.error("PatternGen API missing");
  process.exit(1);
}

const vectors = JSON.parse(fs.readFileSync(path.join(root, "testdata", "vectors.json"), "utf8"));
let failed = 0;
function fail(name, msg) {
  failed++;
  console.error(name + ": " + msg);
}

for (const c of vectors.cases) {
  const got = PG.infer(c.samples, c.part || "");
  if (c.error) {
    if (!got || got.error !== c.error) fail(c.name, "error " + JSON.stringify(got) + " want " + c.error);
    continue;
  }
  for (const key of ["mask", "symbol", "plainEN", "plainUR", "reading", "prefix", "suffix"]) {
    const g = got[key] || "";
    const w = c[key] || "";
    if (g !== w) fail(c.name, key + "\n got  " + g + "\n want " + w);
  }
  const pack = (list) => (list || []).map((n) => n.id + "|" + n.en + "|" + n.ur).join("\n");
  if (pack(got.notes) !== pack(c.notes)) fail(c.name, "notes\n" + pack(got.notes) + "\n---\n" + pack(c.notes));
  if (pack(got.checks) !== pack(c.checks)) fail(c.name, "checks\n" + pack(got.checks) + "\n---\n" + pack(c.checks));
  if (!PG.matches(got.atoms, got.codes[0])) fail(c.name, "sample does not match mask");
  const parsed = PG.parse(got.mask);
  if (parsed.error || PG.format(parsed.atoms) !== got.mask) {
    fail(c.name, "mask round trip " + JSON.stringify(parsed));
  }
}

const user = PG.infer(
  ["anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything"],
  "8DMAZ4HJ60KJC02QC7NX",
);
const made = PG.generate(user, { count: 30 });
if (made.error) fail("gen", JSON.stringify(made));
const seen = new Set();
const prefix = "anything/myproject_details/";
const suffix = "?anything&anything";
for (const line of made.lines || []) {
  if (!line.startsWith(prefix) || !line.endsWith(suffix)) fail("gen template", line);
  const code = line.slice(prefix.length, line.length - suffix.length);
  if (!PG.matches(user.atoms, code)) fail("gen match", code);
  if (code === "8DMAZ4HJ60KJC02QC7NX") fail("gen sample repeated", code);
  if (seen.has(code)) fail("gen dup", code);
  seen.add(code);
}
if ((made.lines || []).length !== 30) fail("gen count", String((made.lines || []).length));

const tiny = PG.infer(["00"], "");
const over = PG.generate(tiny, { count: 101 });
if (!over.error || over.error !== "space") fail("overflow", JSON.stringify(over));

const excluded = PG.generate(tiny, { count: 5, exclude: ["01", "nope"] });
if (excluded.error) fail("exclude", JSON.stringify(excluded));
if (excluded.ignored !== 1) fail("exclude ignored", String(excluded.ignored));
for (const line of excluded.lines) {
  if (line === "00" || line === "01") fail("exclude leaked", line);
}

const luhn = PG.infer(["12345674", "76543214", "31415920"], "");
const applied = PG.generate(luhn, { count: 15, check: "apply" });
if (applied.error) fail("luhn", JSON.stringify(applied));
for (const line of applied.lines) {
  if (!PG.luhnOK(line)) fail("luhn bad", line);
}

if (failed) {
  console.error(failed + " failure(s)");
  process.exit(1);
}
console.log("parity ok: " + vectors.cases.length + " inference cases; generation, exclude, overflow, and luhn checks passed");
