import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const lib = require("../assets/shared.js");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outPath = path.join(root, "data", "jobs.json");
const UA = "DevisticJobs/1.0 (+https://github.com/devistic-asim/turbo-umbrella)";

function getJson(url, headers, redirectsLeft) {
  const remaining = redirectsLeft == null ? 3 : redirectsLeft;
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: Object.assign({ "User-Agent": UA, Accept: "application/json" }, headers || {})
    }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location && remaining > 0) {
        res.resume();
        const next = new URL(res.headers.location, url).href;
        getJson(next, headers, remaining - 1).then(resolve, reject);
        return;
      }
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        if (status < 200 || status >= 300) {
          reject(new Error("HTTP " + status + " for " + url));
          return;
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.setTimeout(30000, () => req.destroy(new Error("Timed out for " + url)));
    req.on("error", reject);
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loadPrevious() {
  try {
    return JSON.parse(await readFile(outPath, "utf8"));
  } catch (err) {
    return { jobs: [], sources: [] };
  }
}

function priorJobs(previous, sourceName) {
  return (previous.jobs || []).filter((job) => job && job.source === sourceName);
}

function priorFetchedAt(previous, id) {
  const source = (previous.sources || []).find((item) => item && item.id === id);
  return source && source.status === "ok" ? source.fetchedAt : (source && source.fetchedAt) || null;
}

async function runSource(previous, spec, fetcher) {
  const fetchedAt = new Date().toISOString();
  try {
    const result = await fetcher();
    const jobs = lib.dedupeJobs(result.jobs || []);
    return {
      source: {
        id: spec.id,
        name: spec.name,
        href: spec.href,
        group: spec.group,
        kind: "snapshot",
        status: "ok",
        fetchedAt: fetchedAt,
        jobCount: jobs.length,
        note: result.note
      },
      jobs: jobs
    };
  } catch (err) {
    const saved = priorJobs(previous, spec.name).filter((job) => lib.isActive(job, new Date()));
    const message = err && err.message ? err.message : String(err);
    return {
      source: {
        id: spec.id,
        name: spec.name,
        href: spec.href,
        group: spec.group,
        kind: "snapshot",
        status: "unavailable",
        fetchedAt: priorFetchedAt(previous, spec.id),
        jobCount: saved.length,
        note: "Refresh failed (" + message.slice(0, 180) + "). " + (saved.length ? "The listings below are the last saved snapshot, still limited to the current month." : "No saved listings.")
      },
      jobs: saved
    };
  }
}

async function fetchHimalayas(now) {
  const queries = ["software engineer", "developer", "devops"];
  const jobs = [];
  let pages = 0;
  for (const query of queries) {
    for (let page = 1; page <= 4; page += 1) {
      const url = "https://himalayas.app/jobs/api/search?q=" + encodeURIComponent(query) + "&sort=recent&page=" + page;
      const payload = await getJson(url);
      pages += 1;
      lib.keepActive(lib.parseHimalayas(payload), now).forEach((job) => jobs.push(job));
      await sleep(300);
    }
  }
  return {
    jobs: jobs,
    note: "No Access-Control-Allow-Origin header, so the browser cannot call Himalayas. This snapshot searched " + pages + " recent pages for software, developer, and devops."
  };
}

async function fetchWorkingNomads(now) {
  const payload = await getJson("https://www.workingnomads.com/api/exposed_jobs/");
  const parsed = lib.parseWorkingNomads(payload);
  return {
    jobs: lib.keepActive(parsed, now),
    note: "No CORS header. The public feed is small. Only software-engineering titles from the current month are kept (" + parsed.length + " matched a software title before the date filter)."
  };
}

async function fetchArbeitnowUk(now) {
  const payload = await getJson("https://www.arbeitnow.co.uk/api/job-board-api?page=1");
  const parsed = lib.parseArbeitnow(payload, "Arbeitnow UK");
  return {
    jobs: lib.keepActive(parsed, now),
    note: "A browser request is rejected (403 and no CORS header when an Origin is sent). The scheduled job reads the first page directly and keeps software titles from the current month."
  };
}

async function fetchUsajobs(now) {
  const key = process.env.USAJOBS_API_KEY || "";
  const email = process.env.USAJOBS_EMAIL || "";
  if (!key || !email) {
    return {
      blocked: true,
      jobs: [],
      note: "Not connected. USAJOBS requires a free API key. Add repository secrets USAJOBS_API_KEY and USAJOBS_EMAIL, then run this workflow. No listings are invented in the meantime."
    };
  }
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const days = Math.min(31, Math.max(1, Math.ceil((now.getTime() - monthStart.getTime()) / 86400000) + 1));
  const queries = ["software developer", "software engineer", "devops engineer"];
  const jobs = [];
  for (const query of queries) {
    const url = "https://data.usajobs.gov/api/Search?Keyword=" + encodeURIComponent(query) + "&DatePosted=" + days + "&ResultsPerPage=100";
    const payload = await getJson(url, {
      "User-Agent": email,
      "Authorization-Key": key
    });
    lib.keepActive(lib.parseUsajobs(payload), now).forEach((job) => jobs.push(job));
  }
  return {
    jobs: jobs,
    note: "Official USAJOBS Search API for the last " + days + " day(s), then kept only if the posting falls in the current month and is not expired."
  };
}

async function main() {
  const now = new Date();
  const previous = await loadPrevious();
  const results = [];

  results.push(await runSource(previous, {
    id: "himalayas",
    name: "Himalayas",
    href: "https://himalayas.app",
    group: "private"
  }, () => fetchHimalayas(now)));

  results.push(await runSource(previous, {
    id: "workingnomads",
    name: "Working Nomads",
    href: "https://www.workingnomads.com",
    group: "private"
  }, () => fetchWorkingNomads(now)));

  results.push(await runSource(previous, {
    id: "arbeitnow-uk",
    name: "Arbeitnow UK",
    href: "https://www.arbeitnow.co.uk",
    group: "private"
  }, () => fetchArbeitnowUk(now)));

  const usajobsSpec = {
    id: "usajobs",
    name: "USAJOBS",
    href: "https://www.usajobs.gov",
    group: "government"
  };
  const usajobs = await fetchUsajobs(now).catch((err) => ({
    error: err && err.message ? err.message : String(err)
  }));
  if (usajobs.blocked) {
    results.push({
      source: {
        id: usajobsSpec.id,
        name: usajobsSpec.name,
        href: usajobsSpec.href,
        group: usajobsSpec.group,
        kind: "snapshot",
        status: "not_configured",
        fetchedAt: null,
        jobCount: 0,
        note: usajobs.note
      },
      jobs: []
    });
  } else if (usajobs.error) {
    const saved = priorJobs(previous, "USAJOBS").filter((job) => lib.isActive(job, now));
    results.push({
      source: {
        id: usajobsSpec.id,
        name: usajobsSpec.name,
        href: usajobsSpec.href,
        group: usajobsSpec.group,
        kind: "snapshot",
        status: "unavailable",
        fetchedAt: priorFetchedAt(previous, "usajobs"),
        jobCount: saved.length,
        note: "USAJOBS request failed (" + usajobs.error.slice(0, 180) + "). " + (saved.length ? "Showing the last saved snapshot." : "No saved listings.")
      },
      jobs: saved
    });
  } else {
    const jobs = lib.dedupeJobs(usajobs.jobs || []);
    results.push({
      source: {
        id: usajobsSpec.id,
        name: usajobsSpec.name,
        href: usajobsSpec.href,
        group: usajobsSpec.group,
        kind: "snapshot",
        status: "ok",
        fetchedAt: new Date().toISOString(),
        jobCount: jobs.length,
        note: usajobs.note
      },
      jobs: jobs
    });
  }

  lib.NOT_CONNECTED.forEach((source) => {
    results.push({
      source: {
        id: source.id,
        name: source.name,
        href: source.href,
        group: source.group,
        kind: "snapshot",
        status: "not_connected",
        fetchedAt: null,
        jobCount: 0,
        note: source.note
      },
      jobs: []
    });
  });

  const jobs = lib.dedupeJobs(results.flatMap((result) => result.jobs));
  jobs.sort((a, b) => a.source.localeCompare(b.source) || a.url.localeCompare(b.url));

  const document = {
    generatedAt: new Date().toISOString(),
    monthLabel: lib.monthLabel(now),
    sources: results.map((result) => result.source),
    jobs: jobs
  };

  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(document, null, 2) + "\n");

  for (const source of document.sources) {
    console.log(source.status.padEnd(16), String(source.jobCount).padStart(4), source.name);
  }
  console.log("wrote", jobs.length, "jobs to", outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
