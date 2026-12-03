const UA = "DevisticJobs/1.0 (+https://github.com/devistic-asim/turbo-umbrella; public government job index)";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitter() {
  return sleep(450 + Math.floor(Math.random() * 900));
}

function decode(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'");
}

function strip(value) {
  return decode(String(value || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function absUrl(base, href) {
  try {
    return new URL(decode(href), base).href;
  } catch (err) {
    return "";
  }
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function iso(y, m, d) {
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return y + "-" + pad(m) + "-" + pad(d);
}

function parseDmy(value) {
  const m = String(value || "").trim().match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
  if (!m) return null;
  return iso(+m[3], +m[2], +m[1]);
}

function parseMdy(value) {
  const m = String(value || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  return iso(+m[3], +m[1], +m[2]);
}

function parts(isoDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || "");
  if (!m) return null;
  return { y: +m[1], m: +m[2], d: +m[3] };
}

function cmp(a, b) {
  if (a.y !== b.y) return a.y - b.y;
  if (a.m !== b.m) return a.m - b.m;
  return a.d - b.d;
}

function todayParts(now) {
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

function notExpired(isoDate, now) {
  const exp = parts(isoDate);
  if (!exp) return false;
  return cmp(exp, todayParts(now)) >= 0;
}

function inCurrentMonth(isoDate, now) {
  const posted = parts(isoDate);
  if (!posted) return false;
  return posted.y === now.getFullYear() && posted.m === now.getMonth() + 1;
}

function gradeOf(text) {
  const m = String(text || "").match(/\b(?:BPS|BS|B)[-\s]?(\d{1,2})\b/i);
  return m ? "BPS-" + m[1] : "";
}

function withPakistan(location) {
  const text = strip(location) || "Pakistan";
  if (/pakistan/i.test(text)) return text.replace(/Pakistan,\s*Pakistan\b/gi, "Pakistan");
  return text + ", Pakistan";
}

function modeOf(text) {
  const t = String(text || "").toLowerCase();
  const remote = /\b(remote|work from home)\b/.test(t);
  const hybrid = /\bhybrid\b/.test(t);
  const onsite = /\b(on-?site|in office)\b/.test(t);
  if (hybrid || (remote && onsite)) return "hybrid";
  if (remote) return "remote";
  return "onsite";
}

function finishJob(raw, sourceName) {
  const title = strip(raw.title).slice(0, 180);
  const url = raw.url;
  if (!title || !/^https?:\/\//i.test(url)) return null;
  const grade = raw.grade || gradeOf(title);
  const tags = [];
  if (grade) tags.push(grade);
  return {
    title: title,
    company: strip(raw.company).slice(0, 140) || sourceName,
    sector: "government",
    mode: raw.mode || modeOf(title + " " + (raw.location || "")),
    location: strip(raw.location).slice(0, 160) || "Pakistan",
    postedAt: raw.postedAt || null,
    expiresAt: raw.expiresAt || null,
    url: url,
    source: sourceName,
    tags: tags,
    grade: grade || null,
    country: "Pakistan",
    dateBasis: raw.dateBasis
  };
}

function keepJob(raw, now) {
  if (raw.expiresAt && !notExpired(raw.expiresAt, now)) return false;
  if (raw.postedAt) {
    if (!inCurrentMonth(raw.postedAt, now)) return false;
    raw.dateBasis = "posted";
    return true;
  }
  if (raw.expiresAt && notExpired(raw.expiresAt, now)) {
    raw.dateBasis = "closing";
    return true;
  }
  return false;
}

async function fetchText(url, timeoutMs) {
  const response = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs || 20000)
  });
  const text = await response.text();
  return { status: response.status, url: response.url, text: text };
}

function blocked(text, status) {
  const head = text.slice(0, 500).toLowerCase();
  if (status === 401 || status === 403 || status === 429) {
    if (/just a moment|cf-browser-verification|captcha|attention required/.test(head)) {
      return "The site returned a bot challenge. It was not bypassed.";
    }
    return "HTTP " + status + ". The listing was not fetched.";
  }
  return "";
}

function fetchFailure(err) {
  const msg = String(err && (err.cause && err.cause.message || err.message) || err);
  if (/certificate|unable to verify|cert_/i.test(msg)) {
    return { status: "not_available", reason: "HTTPS certificate could not be verified, so the site was not fetched. " + msg.slice(0, 140) };
  }
  if (/timeout|timed out|aborted/i.test(msg)) {
    return { status: "error", reason: "The request timed out." };
  }
  return { status: "error", reason: msg.slice(0, 180) };
}

async function robotsAllow(origin, path) {
  try {
    const response = await fetch(origin + "/robots.txt", {
      headers: { "User-Agent": UA, Accept: "text/plain,*/*" },
      redirect: "manual",
      signal: AbortSignal.timeout(8000)
    });
    if (response.status >= 300 && response.status < 400) {
      return { allow: true, note: "robots.txt redirects away, so only the already-public listing URL is used." };
    }
    const text = await response.text();
    if (/<html/i.test(text.slice(0, 300)) || !/user-agent\s*:/i.test(text)) {
      return { allow: true, note: "No usable robots.txt was published." };
    }
    const lines = text.split(/\r?\n/);
    let star = false;
    const disallow = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const ua = /^user-agent\s*:\s*(.*)$/i.exec(trimmed);
      if (ua) {
        star = ua[1].trim() === "*";
        continue;
      }
      const rule = /^disallow\s*:\s*(.*)$/i.exec(trimmed);
      if (rule && star) disallow.push(rule[1].trim());
    }
    const hit = disallow.find((rule) => rule && (path === rule || path.startsWith(rule)));
    if (hit) return { allow: false, note: "robots.txt disallows " + hit };
    return { allow: true, note: "robots.txt allows this path." };
  } catch (err) {
    return { allow: true, note: "robots.txt could not be read (" + String(err.message || err).slice(0, 80) + ")." };
  }
}

function parseJobsGov(html, pageUrl) {
  const articles = [...html.matchAll(/<article class="(portal-job-card[^"]*)"([\s\S]*?)<\/article>/gi)];
  let parserHealth = articles.length ? "ok" : "failed";
  let chunks = articles.map((match) => ({ cls: match[1], body: match[2] }));
  if (!chunks.length && /portal-job-card__title/i.test(html)) {
    parserHealth = "degraded";
    chunks = [...html.matchAll(/portal-job-card__title([\s\S]*?)(?:portal-job-card__title|portal-job-card__actions|$)/gi)]
      .map((match) => ({ cls: /expired/i.test(match[1]) ? "expired" : "live", body: match[1] }));
  }
  const jobs = [];
  for (const chunk of chunks) {
    if (/expired/i.test(chunk.cls)) continue;
    if (!/Government/i.test(chunk.body.slice(0, 900))) continue;
    const title = /<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(chunk.body);
    if (!title) continue;
    const org = /portal-job-card__org">([\s\S]*?)<\/p>/i.exec(chunk.body);
    const facts = {};
    for (const fact of chunk.body.matchAll(/<strong>([^<]+)<\/strong>\s*([^<]+)/gi)) {
      facts[strip(fact[1]).toLowerCase()] = strip(fact[2]);
    }
    jobs.push({
      title: strip(title[2]),
      company: org ? strip(org[1]) : "Government of Pakistan",
      location: withPakistan(facts.location),
      expiresAt: parseMdy(facts.deadline),
      grade: facts.scale && /bps|bs-|b-\d/i.test(facts.scale) ? facts.scale.replace(/\s+/g, "") : gradeOf(facts.scale || ""),
      url: absUrl(pageUrl, title[1])
    });
  }
  return { parserHealth: parserHealth, fetched: chunks.length, jobs: jobs };
}

function parsePublished(html) {
  const m = /Published On:\s*(\d{1,2}-\d{1,2}-\d{4})/i.exec(html);
  return m ? parseDmy(m[1]) : null;
}

function parseKppsc(html, pageUrl) {
  const links = [...html.matchAll(/<a[^>]+href="([^"]+\.pdf)"[^>]*>([\s\S]*?)<\/a>/gi)];
  const jobs = [];
  for (const link of links) {
    const label = strip(link[2]);
    if (!/advertisement/i.test(label)) continue;
    if (/result|schedule|amendment|rules|notification|sample|rotational/i.test(label)) continue;
    const date = label.match(/(\d{1,2}-\d{1,2}-\d{4})/);
    const expiresAt = date ? parseDmy(date[1]) : null;
    if (!expiresAt) continue;
    jobs.push({
      title: label,
      company: "Khyber Pakhtunkhwa Public Service Commission",
      location: "Khyber Pakhtunkhwa, Pakistan",
      expiresAt: expiresAt,
      url: absUrl(pageUrl, link[1]),
      grade: gradeOf(label)
    });
  }
  return { parserHealth: links.length ? "ok" : "failed", fetched: links.length, jobs: jobs };
}

function parseSpsc(html, pageUrl) {
  const links = [...html.matchAll(/href="(advertisement\/\d{4}\/[^"]+)"/gi)];
  const seen = new Set();
  const jobs = [];
  let closed = 0;
  for (const link of links) {
    const href = link[1];
    if (seen.has(href)) continue;
    seen.add(href);
    const windowText = strip(html.slice(Math.max(0, link.index - 280), link.index + href.length + 40));
    if (/closed/i.test(windowText)) {
      closed += 1;
      continue;
    }
    const date = windowText.match(/(\d{1,2}-\d{1,2}-\d{4})/);
    if (!date) continue;
    jobs.push({
      title: windowText.slice(0, 140),
      company: "Sindh Public Service Commission",
      location: "Sindh, Pakistan",
      expiresAt: parseDmy(date[1]),
      url: absUrl(pageUrl, href)
    });
  }
  return {
    parserHealth: links.length ? "ok" : "failed",
    fetched: seen.size,
    jobs: jobs,
    note: closed ? closed + " advertisements are marked closed on the page." : ""
  };
}

function parseBpsc(html, pageUrl) {
  const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)];
  const jobs = [];
  for (const row of rows) {
    const label = strip(row[0].replace(/<[^>]+>/g, " | "));
    if (!label || /title\s*\|\s*download/i.test(label)) continue;
    const href = /href="([^"]+)"/i.exec(row[0]);
    if (!href) continue;
    const last = /(?:up to|last date[^0-9]{0,20})(\d{1,2}\s+[A-Za-z]+\s+\d{4}|\d{1,2}-\d{1,2}-\d{4})/i.exec(label);
    let expiresAt = null;
    if (last) {
      const named = last[1].match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
      if (named) {
        const months = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
        expiresAt = iso(+named[3], months[named[2].toLowerCase()] || 0, +named[1]);
      } else {
        expiresAt = parseDmy(last[1]);
      }
    }
    const posted = /dated\s+(\d{1,2}-\d{1,2}-\d{4})/i.exec(label);
    jobs.push({
      title: label.replace(/\s*\|\s*/g, " ").slice(0, 160),
      company: "Balochistan Public Service Commission",
      location: "Quetta, Balochistan, Pakistan",
      postedAt: posted ? parseDmy(posted[1]) : null,
      expiresAt: expiresAt,
      url: absUrl(pageUrl, href[1])
    });
  }
  return { parserHealth: rows.length > 1 ? "ok" : "failed", fetched: Math.max(0, rows.length - 1), jobs: jobs };
}

function parseEtea(html) {
  const titles = [...html.matchAll(/material-card-title">([^<]+)/gi)].map((m) => strip(m[1]));
  return {
    parserHealth: titles.length ? "degraded" : "failed",
    fetched: titles.length,
    jobs: [],
    note: titles.length
      ? "Found " + titles.length + " advertisement titles in the page, but the closing dates are only inside images, so none are listed."
      : "No machine-readable advertisement list was found.",
    statusHint: "not_available"
  };
}

function emptyResult(source, extra) {
  return Object.assign({
    id: source.id,
    name: source.name,
    href: source.page,
    status: "empty",
    reason: "",
    parserHealth: "failed",
    fetched: 0,
    kept: 0,
    jobs: []
  }, extra);
}

async function runSource(source, now, keywords) {
  const base = {
    id: source.id,
    name: source.name,
    href: source.page,
    status: "error",
    reason: "",
    parserHealth: "failed",
    fetched: 0,
    kept: 0,
    jobs: []
  };
  const robots = await robotsAllow(new URL(source.page).origin, new URL(source.page).pathname);
  if (!robots.allow) {
    return Object.assign(base, { status: "not_available", reason: robots.note, parserHealth: "failed" });
  }
  try {
    const page = await fetchText(source.page, source.timeout || 20000);
    const block = blocked(page.text, page.status);
    if (block) return Object.assign(base, { status: "blocked", reason: block });
    if (page.status >= 400) return Object.assign(base, { status: "error", reason: "HTTP " + page.status });
    const parsed = await source.parse(page.text, page.url, now, keywords);
    const kept = [];
    for (const job of parsed.jobs) {
      if (!keepJob(job, now)) continue;
      const done = finishJob(job, source.name);
      if (done) kept.push(done);
    }
    const status = parsed.statusHint || (kept.length ? "ok" : "empty");
    const reason = parsed.note || (kept.length
      ? robots.note
      : "The page was read (" + parsed.fetched + " items) but none are open under the date rules. " + robots.note);
    return Object.assign(base, {
      status: status,
      reason: reason,
      parserHealth: parsed.parserHealth,
      fetched: parsed.fetched,
      kept: kept.length,
      jobs: kept
    });
  } catch (err) {
    const failure = fetchFailure(err);
    return Object.assign(base, failure);
  }
}

async function crawlJobsGov(html, pageUrl, now, keywords) {
  const first = parseJobsGov(html, pageUrl);
  const jobs = first.jobs.slice();
  const words = String(keywords || "").split(/[,\s]+/).map((w) => w.trim()).filter((w) => w.length > 2).slice(0, 3);
  for (const word of words) {
    await jitter();
    try {
      const search = await fetchText("https://jobs.gov.pk/JobSeeker/SearchJobs?keyword=" + encodeURIComponent(word), 20000);
      if (search.status === 200) {
        const extra = parseJobsGov(search.text, search.url);
        jobs.push(...extra.jobs);
      }
    } catch (err) { /* the browse page still stands */ }
  }
  const seen = new Set();
  const unique = [];
  for (const job of jobs) {
    if (seen.has(job.url)) continue;
    seen.add(job.url);
    unique.push(job);
  }
  const detailed = [];
  for (const job of unique.slice(0, 8)) {
    await jitter();
    try {
      const detail = await fetchText(job.url, 20000);
      if (detail.status === 200) {
        const published = parsePublished(detail.text);
        if (published) job.postedAt = published;
        const deadline = /Deadline:\s*(\d{1,2}-\d{1,2}-\d{4})/i.exec(detail.text);
        if (deadline) job.expiresAt = parseDmy(deadline[1]) || job.expiresAt;
      }
    } catch (err) { /* keep the list-page dates */ }
    detailed.push(job);
  }
  return {
    parserHealth: first.parserHealth,
    fetched: first.fetched,
    jobs: detailed,
    note: words.length ? "Also searched keywords: " + words.join(", ") + ". Only skill words were sent, not the CV." : "No CV keywords were available, so the public live list was used."
  };
}

const SOURCES = [
  {
    id: "jobs-gov-pk",
    name: "jobs.gov.pk",
    page: "https://jobs.gov.pk/JobSeeker/JobSeekerJobs",
    parse: crawlJobsGov
  },
  {
    id: "kppsc",
    name: "KPPSC",
    page: "https://www.kppsc.gov.pk/advertisement",
    parse: async (html, url) => parseKppsc(html, url)
  },
  {
    id: "spsc",
    name: "SPSC",
    page: "https://spsc.gov.pk/",
    parse: async (html, url) => parseSpsc(html, url)
  },
  {
    id: "bpsc",
    name: "BPSC",
    page: "https://bpsc.gob.pk/BPSC/pages?jobs",
    parse: async (html, url) => parseBpsc(html, url)
  },
  {
    id: "etea",
    name: "ETEA",
    page: "https://www.etea.edu.pk/",
    parse: async (html) => parseEtea(html)
  },
  {
    id: "nts",
    name: "NTS",
    page: "https://www.nts.org.pk/new/",
    parse: async (html) => ({
      parserHealth: /test\s*&\s*products|announced/i.test(html) ? "ok" : "degraded",
      fetched: 0,
      jobs: [],
      note: "The public NTS page lists tests and products, not dated government vacancies.",
      statusHint: "not_available"
    })
  },
  {
    id: "pts",
    name: "PTS",
    page: "https://www.pts.org.pk/",
    parse: async (html) => ({
      parserHealth: /Pakistan Testing Service/i.test(html) ? "degraded" : "failed",
      fetched: 0,
      jobs: [],
      note: "The public PTS page has no machine-readable vacancy list.",
      statusHint: "not_available"
    })
  },
  {
    id: "fpsc",
    name: "FPSC",
    page: "https://fpsc.gov.pk/",
    timeout: 15000,
    parse: async () => ({ parserHealth: "failed", fetched: 0, jobs: [], note: "" })
  },
  {
    id: "ppsc",
    name: "PPSC",
    page: "https://www.ppsc.gop.pk/",
    timeout: 12000,
    parse: async () => ({ parserHealth: "failed", fetched: 0, jobs: [], note: "" })
  },
  {
    id: "rozee",
    name: "Rozee.pk",
    page: "https://www.rozee.pk/government-jobs",
    timeout: 15000,
    parse: async () => ({ parserHealth: "failed", fetched: 0, jobs: [], note: "" })
  },
  {
    id: "mustakbil",
    name: "Mustakbil",
    page: "https://www.mustakbil.com/",
    parse: async (html) => ({
      parserHealth: /mustakbil/i.test(html) ? "degraded" : "failed",
      fetched: 0,
      jobs: [],
      note: "No public government-jobs listing URL was found (category paths return 404 or 410).",
      statusHint: "not_available"
    })
  },
  {
    id: "njp",
    name: "National Job Portal",
    page: "https://njp.gov.pk/",
    timeout: 15000,
    parse: async () => ({ parserHealth: "failed", fetched: 0, jobs: [], note: "" })
  }
];

export async function crawlPakistan(options) {
  const now = (options && options.now) || new Date();
  const keywords = String((options && options.keywords) || "").slice(0, 180);
  const sources = [];
  const jobs = [];
  for (const source of SOURCES) {
    await jitter();
    const result = await runSource(source, now, keywords);
    jobs.push(...result.jobs);
    sources.push({
      id: result.id,
      name: result.name,
      href: result.href,
      status: result.status,
      reason: result.reason,
      parserHealth: result.parserHealth,
      fetched: result.fetched,
      kept: result.kept
    });
  }
  const seen = new Set();
  const unique = [];
  for (const job of jobs) {
    const key = job.url.replace(/#.*$/, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(job);
  }
  return {
    syncedAt: new Date().toISOString(),
    mode: "live",
    country: "Pakistan",
    keywords: keywords,
    jobCount: unique.length,
    sources: sources,
    jobs: unique
  };
}

export const __test = { parseJobsGov, parseKppsc, parseDmy, parseMdy, keepJob, finishJob };
