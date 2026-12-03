/* Shared job rules for the browser page and scripts/fetch-jobs.mjs. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DevisticJobs = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTH_INDEX = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

  var LIVE_SOURCES = [
    { id: "jobicy", name: "Jobicy", href: "https://jobicy.com", group: "private", kind: "live", note: "Remote jobs. Called from the browser (CORS is open)." },
    { id: "remoteok", name: "Remote OK", href: "https://remoteok.com", group: "private", kind: "live", note: "Public feed of the latest jobs. Called from the browser. Remote OK asks sites to link back." },
    { id: "arbeitnow", name: "Arbeitnow", href: "https://www.arbeitnow.com", group: "private", kind: "live", note: "European board, first page only. Called from the browser." },
    { id: "remotive", name: "Remotive", href: "https://remotive.com", group: "private", kind: "live", note: "Software-development category. The public feed is short and often has no roles from the current month." },
    { id: "jobtech", name: "Arbetsförmedlingen", href: "https://arbetsformedlingen.se", group: "government", kind: "live", note: "Swedish Public Employment Service JobTech API. Employers are public and private. Sector is inferred from the employer name." },
    { id: "nyc", name: "NYC Jobs", href: "https://cityjobs.nyc.gov", group: "government", kind: "live", note: "NYC Open Data (city agencies). Called from the browser. A posting is linked via cityjobs.nyc.gov/job/{job id}." }
  ];

  var NOT_CONNECTED = [
    {
      id: "uk-civil-service",
      name: "UK Civil Service Jobs",
      href: "https://ckan.publishing.service.gov.uk/dataset/uk-civil-service-jobs",
      group: "government",
      status: "not_connected",
      note: "The data.gov.uk feed was discontinued in August 2016. No current keyless open feed was found, so this source is not connected."
    },
    {
      id: "find-a-job",
      name: "UK Find a Job",
      href: "https://findajob.dwp.gov.uk/",
      group: "government",
      status: "not_connected",
      note: "No keyless public API. The LMI for All vacancies endpoint (the documented Find a Job feed) returned an empty list, so it is not used."
    },
    {
      id: "pakistan-njp",
      name: "Pakistan National Job Portal",
      href: "https://njp.gov.pk/",
      group: "government",
      status: "not_connected",
      note: "No documented open feed. HTTPS to njp.gov.pk failed certificate verification, so the portal was not scraped."
    },
    {
      id: "undp",
      name: "UNDP jobs RSS",
      href: "https://jobs.undp.org/cj_rss_feed.cfm",
      group: "government",
      status: "not_connected",
      note: "The RSS address published on the UNDP feed page (jobs.undp.org/rss_feed.cfm) returns 404. Not connected."
    },
    {
      id: "un-talent",
      name: "UN Talent",
      href: "https://untalent.org/open",
      group: "government",
      status: "not_connected",
      note: "JSON and RSS access is request-only. There is no keyless feed. Not connected."
    },
    {
      id: "reliefweb",
      name: "ReliefWeb",
      href: "https://apidoc.reliefweb.int/",
      group: "government",
      status: "not_connected",
      note: "The jobs API now requires a pre-approved app name and returned 403. Not connected."
    }
  ];

  function stripHtml(value) {
    return String(value || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, "\"")
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  function clean(value, max) {
    var text = stripHtml(value).replace(/\s+/g, " ").trim();
    if (!text) return "";
    if (max && text.length > max) return text.slice(0, max - 1).trim() + "…";
    return text;
  }

  function unique(list) {
    var seen = Object.create(null);
    var out = [];
    (list || []).forEach(function (item) {
      var text = clean(item, 40);
      if (!text) return;
      var key = text.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      out.push(text);
    });
    return out;
  }

  function hasToken(text, phrase) {
    var source = phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(?:^|[^a-z0-9åäö])" + source + "(?=$|[^a-z0-9åäö])", "i").test(text);
  }

  function hasPrefix(text, phrase) {
    var source = phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(?:^|[^a-z0-9åäö])" + source, "i").test(text);
  }

  function roleText(title, extra) {
    return (String(title || "") + " " + String(extra || "")).toLowerCase();
  }

  function isSoftwareRole(title, extra) {
    var text = roleText(title, extra);
    if (!text.trim()) return false;
    if (hasToken(text, "affärsutvecklare") || hasToken(text, "säljutvecklare") || hasToken(text, "business developer") || hasToken(text, "sales developer")) {
      return false;
    }
    var blocked = ["sales", "recruiter", "recruiting", "marketing", "customer support", "customer success", "project manager", "projektledare", "it-support", "it support", "helpdesk", "help desk", "servicedesk", "service desk", "physician", "attorney", "pharmacist", "oncologist", "product owner"];
    var blockedHit = blocked.some(function (phrase) { return hasToken(text, phrase); });
    var core = ["developer", "utvecklare", "programmer", "programmerare", "entwickler", "desenvolvedor", "desarrollador", "devops", "frontend", "backend", "fullstack", "full-stack", "full stack", "sre", "site reliability", "software engineer", "software developer", "mjukvaru", "systemutvecklare"];
    var coreHit = core.some(function (phrase) {
      if (phrase === "frontend" || phrase === "backend" || phrase === "fullstack" || phrase === "mjukvaru" || phrase === "utvecklare" || phrase === "entwickler" || phrase === "programmer") {
        return hasPrefix(text, phrase);
      }
      return hasToken(text, phrase);
    });
    if (blockedHit && !coreHit) return false;

    var phrases = [
      ["software", "token"],
      ["developer", "token"],
      ["utvecklare", "prefix"],
      ["programmer", "prefix"],
      ["programmerare", "token"],
      ["entwickler", "prefix"],
      ["desenvolvedor", "prefix"],
      ["desarrollador", "prefix"],
      ["devops", "token"],
      ["dev ops", "token"],
      ["sre", "token"],
      ["site reliability", "token"],
      ["fullstack", "prefix"],
      ["full-stack", "token"],
      ["full stack", "token"],
      ["frontend", "prefix"],
      ["front-end", "token"],
      ["front end", "token"],
      ["backend", "prefix"],
      ["back-end", "token"],
      ["back end", "token"],
      ["mjukvaru", "prefix"],
      ["webbutvecklare", "token"],
      ["systemutvecklare", "token"],
      ["data engineer", "token"],
      ["machine learning", "token"],
      ["platform engineer", "token"],
      ["platform developer", "token"],
      ["sdet", "token"],
      ["qa engineer", "token"],
      ["test engineer", "token"],
      ["testautomat", "prefix"],
      ["embedded", "token"],
      ["firmware", "token"],
      ["solutions architect", "token"],
      ["lösningsarkitekt", "token"],
      ["it-arkitekt", "token"],
      ["it arkitekt", "token"],
      ["systemarkitekt", "token"],
      ["security engineer", "token"],
      ["säkerhetsingenjör", "prefix"],
      ["cloud engineer", "token"],
      ["infrastructure engineer", "token"],
      ["engineering manager", "token"],
      ["appsw", "token"],
      ["computer scientist", "token"],
      ["monorepo", "token"],
      ["ci engineer", "token"],
      ["systemsäkerhetsingenjör", "prefix"],
      ["staff engineer", "token"],
      ["founding engineer", "token"],
      ["automation engineer", "token"],
      ["test automation", "token"],
      ["qa automation", "token"],
      ["ai engineer", "token"],
      ["agentic", "token"],
      ["programador", "prefix"],
      ["mobile engineer", "token"],
      ["python engineer", "token"],
      ["qa", "token"],
      ["tester", "token"],
      ["testes", "token"],
      ["c++", "token"],
      ["java", "token"],
      ["python", "token"],
      ["php", "token"],
      ["golang", "token"],
      ["rust", "token"],
      ["kotlin", "token"],
      ["swift", "token"],
      ["typescript", "token"],
      ["javascript", "token"],
      ["ruby", "token"],
      ["react", "token"],
      ["angular", "token"],
      ["vue", "token"],
      ["django", "token"],
      ["spring", "token"],
      ["symfony", "token"],
      ["unreal", "token"],
      ["unity", "token"],
      ["kubernetes", "token"],
      ["service mesh", "token"],
      ["desarrollo", "token"],
      ["product builder", "token"]
    ];
    return phrases.some(function (pair) {
      return pair[1] === "prefix" ? hasPrefix(text, pair[0]) : hasToken(text, pair[0]);
    });
  }

  function isPublicEmployer(name) {
    var n = String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!n) return false;
    if (n.indexOf("chalmers") !== -1 || n.indexOf("handelshögskolan") !== -1) return false;
    if (/\b(undp|unicef|unesco|unhcr|united nations|world bank|world health organization)\b/.test(n)) return true;
    if (/^(city of|state of|department of|ministry of)\b/.test(n)) return true;
    if (/\bkommun(en|er|s)?\b/.test(n)) return true;
    if (/\buniversitet(et|s)?\b/.test(n)) return true;
    if (/\bhögskola(n|ns)?\b/.test(n)) return true;
    if (/\blänsstyrelse/.test(n)) return true;
    if (/^region\s+\S+/.test(n)) return true;
    if (/(verket|myndigheten|styrelsen|nämnden|förvaltningen)$/.test(n)) return true;
    if (/\b(verket|myndigheten|styrelsen|nämnden|förvaltningen)\b/.test(n)) return true;
    if (/\b(polis|försvarsmakten|arbetsförmedlingen)\b/.test(n)) return true;
    if (/\b(dept of|department of|office of the|borough president)\b/.test(n)) return true;
    return false;
  }

  function inferMode(options) {
    var opts = options || {};
    if (opts.explicit === "remote" || opts.explicit === "hybrid" || opts.explicit === "onsite") return opts.explicit;
    var text = stripHtml(opts.text || "").toLowerCase();
    var hybrid = /\bhybrid(arbete)?\b/.test(text);
    var remote = /\b(remote|work from home|working from home|wfh|fully remote|distansarbete|distansjobb|hemarbete|hemifrån)\b/.test(text);
    var onsite = /\b(on[- ]?site|in[- ]office|in person|arbete på plats|office based|office-based)\b/.test(text);
    if (hybrid || (remote && onsite)) return "hybrid";
    if (remote) return "remote";
    if (onsite) return "onsite";
    return opts.fallback === "remote" || opts.fallback === "hybrid" ? opts.fallback : "onsite";
  }

  var SKILLS = [
    { label: "JavaScript", test: function (t) { return /\bjavascript\b|(?:^|[^a-z0-9.])js\b/.test(t); } },
    { label: "TypeScript", test: function (t) { return /\btypescript\b/.test(t); } },
    { label: "React", test: function (t) { return /\breact(?:\.js|js)?\b/.test(t); } },
    { label: "React Native", test: function (t) { return /\breact native\b/.test(t); } },
    { label: "Next.js", test: function (t) { return /\bnext\.?js\b/.test(t); } },
    { label: "Node.js", test: function (t) { return /\bnode(?:\.js|js)?\b/.test(t); } },
    { label: "Vue", test: function (t) { return /\bvue(?:\.js)?\b/.test(t); } },
    { label: "Angular", test: function (t) { return /\bangular(?:js)?\b/.test(t); } },
    { label: "Python", test: function (t) { return /\bpython\b/.test(t); } },
    { label: "Java", test: function (t) { return /\bjava\b/.test(t); } },
    { label: "C#", test: function (t) { return /\bc#\b|\bcsharp\b|\.net\b/.test(t); } },
    { label: "C++", test: function (t) { return /\bc\+\+\b/.test(t); } },
    { label: "Go", test: function (t) { return /\bgolang\b/.test(t); } },
    { label: "Rust", test: function (t) { return /\brust\b/.test(t); } },
    { label: "Ruby", test: function (t) { return /\bruby\b|\brails\b/.test(t); } },
    { label: "PHP", test: function (t) { return /\bphp\b/.test(t); } },
    { label: "Kotlin", test: function (t) { return /\bkotlin\b/.test(t); } },
    { label: "Swift", test: function (t) { return /\bswift\b/.test(t); } },
    { label: "SQL", test: function (t) { return /\bsql\b/.test(t); } },
    { label: "PostgreSQL", test: function (t) { return /\bpostgres(?:ql)?\b/.test(t); } },
    { label: "MySQL", test: function (t) { return /\bmysql\b/.test(t); } },
    { label: "MongoDB", test: function (t) { return /\bmongodb\b|\bmongo\b/.test(t); } },
    { label: "Redis", test: function (t) { return /\bredis\b/.test(t); } },
    { label: "GraphQL", test: function (t) { return /\bgraphql\b/.test(t); } },
    { label: "REST", test: function (t) { return /\brest(?:ful| api)?\b/.test(t); } },
    { label: "AWS", test: function (t) { return /\baws\b|\bamazon web services\b/.test(t); } },
    { label: "Azure", test: function (t) { return /\bazure\b/.test(t); } },
    { label: "GCP", test: function (t) { return /\bgcp\b|\bgoogle cloud\b/.test(t); } },
    { label: "Docker", test: function (t) { return /\bdocker\b/.test(t); } },
    { label: "Kubernetes", test: function (t) { return /\bkubernetes\b|\bk8s\b/.test(t); } },
    { label: "Terraform", test: function (t) { return /\bterraform\b/.test(t); } },
    { label: "CI/CD", test: function (t) { return /\bci\/?cd\b|\bcontinuous integration\b/.test(t); } },
    { label: "Linux", test: function (t) { return /\blinux\b/.test(t); } },
    { label: "Git", test: function (t) { return /\bgit\b|\bgithub\b|\bgitlab\b/.test(t); } },
    { label: "Django", test: function (t) { return /\bdjango\b/.test(t); } },
    { label: "Flask", test: function (t) { return /\bflask\b/.test(t); } },
    { label: "FastAPI", test: function (t) { return /\bfastapi\b/.test(t); } },
    { label: "Spring", test: function (t) { return /\bspring boot\b|\bspring\b/.test(t); } },
    { label: "Kafka", test: function (t) { return /\bkafka\b/.test(t); } },
    { label: "Spark", test: function (t) { return /\bspark\b/.test(t); } },
    { label: "Airflow", test: function (t) { return /\bairflow\b/.test(t); } },
    { label: "PyTorch", test: function (t) { return /\bpytorch\b/.test(t); } },
    { label: "TensorFlow", test: function (t) { return /\btensorflow\b/.test(t); } },
    { label: "Machine learning", test: function (t) { return /\bmachine learning\b|\bml engineer\b/.test(t); } },
    { label: "DevOps", test: function (t) { return /\bdevops\b/.test(t); } },
    { label: "SRE", test: function (t) { return /\bsre\b|\bsite reliability\b/.test(t); } },
    { label: "Android", test: function (t) { return /\bandroid\b/.test(t); } },
    { label: "iOS", test: function (t) { return /\bios\b|\bswiftui\b/.test(t); } },
    { label: "Flutter", test: function (t) { return /\bflutter\b/.test(t); } },
    { label: "HTML", test: function (t) { return /\bhtml\b/.test(t); } },
    { label: "CSS", test: function (t) { return /\bcss\b/.test(t); } },
    { label: "Tailwind", test: function (t) { return /\btailwind\b/.test(t); } },
    { label: "GraphQL", test: function (t) { return /\bgraphql\b/.test(t); } }
  ];

  function findSkills(text) {
    var hay = String(text || "").toLowerCase();
    if (!hay.trim()) return [];
    var found = [];
    SKILLS.forEach(function (skill) {
      if (skill.test(hay)) found.push(skill.label);
    });
    return unique(found);
  }

  function deriveTags(title, rawTags, text) {
    var bag = [title].concat(rawTags || []).concat([String(text || "").slice(0, 1200)]).join(" ");
    var skills = findSkills(bag);
    if (skills.length) return skills.slice(0, 8);
    return unique(rawTags).filter(function (tag) {
      return tag.length < 28 && !/legal|remote ok|full-time|full time|permanent/i.test(tag);
    }).slice(0, 6);
  }

  function safeUrl(value) {
    var raw = String(value || "").trim();
    if (!raw) return "";
    try {
      var url = new URL(raw);
      if (url.protocol !== "https:" && url.protocol !== "http:") return "";
      return url.href;
    } catch (err) {
      return "";
    }
  }

  function storeDate(value) {
    if (value == null || value === "") return null;
    if (typeof value === "number" && isFinite(value)) {
      var ms = value < 1e12 ? value * 1000 : value;
      var instant = new Date(ms);
      if (isNaN(instant.getTime())) return null;
      return instant.toISOString();
    }
    var s = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var nyc = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(s);
    if (nyc) {
      var month = MONTH_INDEX[nyc[2].toLowerCase()];
      if (month == null) return null;
      var day = String(nyc[1]).padStart(2, "0");
      var mon = String(month + 1).padStart(2, "0");
      return nyc[3] + "-" + mon + "-" + day;
    }
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) return s;
      return s.slice(0, 10);
    }
    var parsed = new Date(s);
    if (isNaN(parsed.getTime())) return null;
    return parsed.toISOString();
  }

  function calendarParts(value) {
    if (value == null || value === "") return null;
    var s = String(value).trim();
    var day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (day) return { y: +day[1], m: +day[2], d: +day[3] };
    var dt = new Date(s);
    if (isNaN(dt.getTime())) return null;
    return { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() };
  }

  function cmpDay(a, b) {
    if (a.y !== b.y) return a.y - b.y;
    if (a.m !== b.m) return a.m - b.m;
    return a.d - b.d;
  }

  function isActive(job, now) {
    if (!job || !now) return false;
    if (job.dateBasis === "closing") {
      var closing = calendarParts(job.expiresAt);
      if (!closing) return false;
      var todayOnly = { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
      return cmpDay(closing, todayOnly) >= 0;
    }
    var posted = calendarParts(job.postedAt);
    if (!posted) return false;
    if (posted.y !== now.getFullYear() || posted.m !== now.getMonth() + 1) return false;
    if (job.expiresAt) {
      var exp = calendarParts(job.expiresAt);
      if (exp) {
        var today = { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
        if (cmpDay(exp, today) < 0) return false;
      }
    }
    return true;
  }

  function normalizeJob(fields) {
    var src = fields || {};
    var title = clean(src.title, 180);
    var url = safeUrl(src.url);
    if (!title || !url) return null;
    var mode = src.mode === "remote" || src.mode === "hybrid" || src.mode === "onsite" ? src.mode : "onsite";
    var company = clean(src.company, 140) || "Employer not listed";
    var sector = src.sector === "government" || src.sector === "private"
      ? src.sector
      : (isPublicEmployer(company) ? "government" : "private");
    var postedAt = storeDate(src.postedAt);
    if (!postedAt) return null;
    return {
      title: title,
      company: company,
      sector: sector,
      mode: mode,
      location: clean(src.location, 160) || "Location not listed",
      postedAt: postedAt,
      expiresAt: storeDate(src.expiresAt),
      url: url,
      source: clean(src.source, 60) || "Unknown source",
      tags: unique(src.tags).slice(0, 8)
    };
  }

  function keepActive(jobs, now) {
    return (jobs || []).filter(function (job) { return job && isActive(job, now); });
  }

  function dedupeJobs(jobs) {
    var seen = Object.create(null);
    var out = [];
    (jobs || []).forEach(function (job) {
      if (!job) return;
      var key = canonicalUrl(job.url) || (job.source + "|" + job.title + "|" + job.company).toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      out.push(job);
    });
    return out;
  }

  function canonicalUrl(value) {
    try {
      var url = new URL(value);
      url.hash = "";
      ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].forEach(function (key) {
        url.searchParams.delete(key);
      });
      var path = url.pathname.replace(/\/+$/, "");
      return (url.origin + path + url.search).toLowerCase();
    } catch (err) {
      return "";
    }
  }

  function scoreJob(job, skills) {
    var title = String(job.title || "").toLowerCase();
    var tags = (job.tags || []).join(" ").toLowerCase();
    var matched = [];
    var score = 0;
    (skills || []).forEach(function (label) {
      var skill = null;
      for (var i = 0; i < SKILLS.length; i++) {
        if (SKILLS[i].label === label) { skill = SKILLS[i]; break; }
      }
      if (!skill) return;
      var inTitle = skill.test(title);
      var inTags = skill.test(tags);
      if (inTitle || inTags) {
        matched.push(label);
        score += inTitle ? 5 : 2;
      }
    });
    return { score: score, matched: matched };
  }

  function rankJobs(jobs, cvText) {
    var hasCv = String(cvText || "").trim().length > 0;
    var skills = hasCv ? findSkills(cvText) : [];
    var ranked = (jobs || []).map(function (job) {
      var scored = hasCv ? scoreJob(job, skills) : { score: 0, matched: [] };
      return Object.assign({}, job, { score: scored.score, matched: scored.matched });
    });
    ranked.sort(function (a, b) {
      if (hasCv && b.score !== a.score) return b.score - a.score;
      var ad = calendarParts(a.postedAt);
      var bd = calendarParts(b.postedAt);
      if (ad && bd) {
        var cmp = cmpDay(bd, ad);
        if (cmp) return cmp;
      }
      return String(a.title).localeCompare(String(b.title));
    });
    return { hasCv: hasCv, skills: skills, jobs: ranked };
  }

  function applyFilters(jobs, filters, now) {
    var f = filters || {};
    var q = String(f.q || "").trim().toLowerCase();
    var location = String(f.location || "").trim().toLowerCase();
    var modes = Array.isArray(f.modes) ? f.modes : ["onsite", "remote", "hybrid"];
    return (jobs || []).filter(function (job) {
      if (!isActive(job, now)) return false;
      if (f.sector && job.sector !== f.sector) return false;
      if (!modes.length || modes.indexOf(job.mode) === -1) return false;
      if (f.source && f.source !== "all" && job.source !== f.source) return false;
      if (location && job.location.toLowerCase().indexOf(location) === -1) return false;
      if (q) {
        var blob = (job.title + " " + job.company + " " + job.location + " " + (job.tags || []).join(" ") + " " + job.source).toLowerCase();
        if (blob.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function monthLabel(now) {
    return MONTHS[now.getMonth()] + " " + now.getFullYear();
  }

  function formatDay(value) {
    var parts = calendarParts(value);
    if (!parts) return "Date not listed";
    return parts.d + " " + SHORT_MONTHS[parts.m - 1] + " " + parts.y;
  }

  function monthStartStamp(now) {
    var m = String(now.getMonth() + 1).padStart(2, "0");
    return now.getFullYear() + "-" + m + "-01T00:00:00";
  }

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function parseJobicy(payload) {
    return asArray(payload && payload.jobs).map(function (job) {
      if (!isSoftwareRole(job.jobTitle)) return null;
      return normalizeJob({
        title: job.jobTitle,
        company: job.companyName,
        mode: inferMode({ text: (job.jobTitle || "") + " " + (job.jobExcerpt || "") + " " + [].concat(job.jobType || []).join(" "), fallback: "remote" }),
        location: job.jobGeo || "Remote",
        postedAt: job.pubDate,
        expiresAt: job.expiryDate,
        url: job.url,
        source: "Jobicy",
        tags: deriveTags(job.jobTitle, [].concat(job.jobIndustry || [], job.jobLevel || []), job.jobExcerpt)
      });
    }).filter(Boolean);
  }

  function parseRemoteOk(payload) {
    return asArray(payload).map(function (job) {
      if (!job || !job.position || !isSoftwareRole(job.position)) return null;
      return normalizeJob({
        title: job.position,
        company: job.company,
        mode: inferMode({ text: job.position + " " + asArray(job.tags).join(" ") + " " + stripHtml(job.description || "").slice(0, 400), fallback: "remote" }),
        location: job.location || "Remote",
        postedAt: job.date,
        expiresAt: null,
        url: job.url || job.apply_url,
        source: "Remote OK",
        tags: deriveTags(job.position, job.tags, "")
      });
    }).filter(Boolean);
  }

  function parseArbeitnow(payload, sourceName) {
    return asArray(payload && payload.data).map(function (job) {
      if (!isSoftwareRole(job.title)) return null;
      var types = asArray(job.job_types).concat(asArray(job.tags)).join(" ");
      return normalizeJob({
        title: job.title,
        company: job.company_name,
        mode: inferMode({ explicit: job.remote ? "remote" : null, text: job.title + " " + types, fallback: "onsite" }),
        location: job.location || (sourceName === "Arbeitnow UK" ? "United Kingdom" : "Location not listed"),
        postedAt: job.created_at,
        expiresAt: null,
        url: job.url,
        source: sourceName || "Arbeitnow",
        tags: deriveTags(job.title, job.tags, "")
      });
    }).filter(Boolean);
  }

  function parseRemotive(payload) {
    return asArray(payload && payload.jobs).map(function (job) {
      if (!isSoftwareRole(job.title)) return null;
      return normalizeJob({
        title: job.title,
        company: job.company_name,
        mode: inferMode({ text: job.title + " " + (job.job_type || "") + " " + asArray(job.tags).join(" "), fallback: "remote" }),
        location: job.candidate_required_location || "Remote",
        postedAt: job.publication_date,
        expiresAt: null,
        url: job.url,
        source: "Remotive",
        tags: deriveTags(job.title, job.tags, "")
      });
    }).filter(Boolean);
  }

  function skillLabels(list) {
    return asArray(list).map(function (item) {
      if (!item) return "";
      if (typeof item === "string") return item;
      return item.label || item.name || "";
    }).filter(Boolean);
  }

  function parseJobtech(payload) {
    return asArray(payload && payload.hits).map(function (hit) {
      var title = hit.headline || "";
      var occupation = hit.occupation && hit.occupation.label;
      if (!isSoftwareRole(title, occupation)) return null;
      var company = hit.employer && hit.employer.name;
      var label = hit.workplace_model && hit.workplace_model.label;
      var explicit = label === "Arbete på plats" ? "onsite" : label === "Hybridarbete" ? "hybrid" : label === "Distansarbete" ? "remote" : null;
      var description = (hit.description && hit.description.text) || "";
      var address = hit.workplace_address || {};
      var place = [address.city || address.municipality, address.country].filter(Boolean).join(", ");
      var skillTags = skillLabels(hit.must_have && hit.must_have.skills).concat(skillLabels(hit.nice_to_have && hit.nice_to_have.skills));
      return normalizeJob({
        title: title,
        company: company,
        sector: isPublicEmployer(company) ? "government" : "private",
        mode: inferMode({ explicit: explicit, text: title + " " + description.slice(0, 800), fallback: "onsite" }),
        location: place || "Sweden",
        postedAt: hit.publication_date,
        expiresAt: hit.application_deadline,
        url: hit.webpage_url,
        source: "Arbetsförmedlingen",
        tags: deriveTags(title, skillTags, description)
      });
    }).filter(Boolean);
  }

  function parseNyc(rows) {
    var byId = Object.create(null);
    asArray(rows).forEach(function (row) {
      var title = row.business_title || row.civil_service_title || "";
      if (!isSoftwareRole(title)) return;
      var id = String(row.job_id || "");
      var previous = byId[id];
      if (previous && row.posting_type !== "External") return;
      var text = title + " " + (row.job_description || "") + " " + (row.preferred_skills || "") + " " + (row.work_location || "");
      var job = normalizeJob({
        title: title,
        company: row.agency,
        sector: "government",
        mode: inferMode({ text: text.slice(0, 1500), fallback: "onsite" }),
        location: row.work_location || "New York City",
        postedAt: row.posting_date,
        expiresAt: row.post_until,
        url: id ? "https://cityjobs.nyc.gov/job/" + encodeURIComponent(id) : "",
        source: "NYC Jobs",
        tags: deriveTags(title, [], (row.preferred_skills || "") + " " + (row.job_category || ""))
      });
      if (job) byId[id || job.url] = job;
    });
    return Object.keys(byId).map(function (key) { return byId[key]; });
  }

  function parseHimalayas(payload) {
    return asArray(payload && payload.jobs).map(function (job) {
      if (!isSoftwareRole(job.title)) return null;
      var places = asArray(job.locationRestrictions).join(", ");
      return normalizeJob({
        title: job.title,
        company: job.companyName,
        mode: inferMode({ text: job.title + " " + stripHtml(job.excerpt || job.description || "").slice(0, 500), fallback: "remote" }),
        location: places || "Remote",
        postedAt: job.pubDate,
        expiresAt: job.expiryDate,
        url: job.applicationLink || job.guid,
        source: "Himalayas",
        tags: deriveTags(job.title, job.categories, job.excerpt || "")
      });
    }).filter(Boolean);
  }

  function parseWorkingNomads(payload) {
    return asArray(payload).map(function (job) {
      if (!isSoftwareRole(job.title)) return null;
      var tags = typeof job.tags === "string" ? job.tags.split(",") : asArray(job.tags);
      return normalizeJob({
        title: job.title,
        company: job.company_name,
        mode: inferMode({ text: job.title + " " + (job.category_name || "") + " " + stripHtml(job.description || "").slice(0, 400), fallback: "remote" }),
        location: job.location || "Remote",
        postedAt: job.pub_date,
        expiresAt: null,
        url: job.url,
        source: "Working Nomads",
        tags: deriveTags(job.title, tags, "")
      });
    }).filter(Boolean);
  }

  function parseUsajobs(payload) {
    var items = payload && payload.SearchResult && payload.SearchResult.SearchResultItems;
    return asArray(items).map(function (item) {
      var d = item.MatchedObjectDescriptor || {};
      var title = d.PositionTitle || "";
      var categories = asArray(d.JobCategory).map(function (cat) { return cat && (cat.Name || cat.Code) || ""; }).join(" ");
      if (!isSoftwareRole(title)) return null;
      var locations = asArray(d.PositionLocation).map(function (loc) { return loc && loc.LocationName; }).filter(Boolean);
      var summary = d.QualificationSummary || "";
      var duties = d.UserArea && d.UserArea.Details && d.UserArea.Details.MajorDuties || "";
      var text = title + " " + locations.join(" ") + " " + summary + " " + duties;
      var remoteFlag = d.UserArea && d.UserArea.Details && (d.UserArea.Details.RemoteIndicator || d.UserArea.Details.TeleworkEligible);
      var explicit = remoteFlag === true || remoteFlag === "True" || remoteFlag === "Y" ? "remote" : null;
      return normalizeJob({
        title: title,
        company: d.OrganizationName || d.DepartmentName,
        sector: "government",
        mode: inferMode({ explicit: explicit, text: text.slice(0, 1500), fallback: "onsite" }),
        location: d.PositionLocationDisplay || locations.join("; ") || "United States",
        postedAt: d.PublicationStartDate,
        expiresAt: d.ApplicationCloseDate,
        url: d.PositionURI || (asArray(d.ApplyURI)[0]),
        source: "USAJOBS",
        tags: deriveTags(title, [], summary + " " + categories)
      });
    }).filter(Boolean);
  }

  return {
    LIVE_SOURCES: LIVE_SOURCES,
    NOT_CONNECTED: NOT_CONNECTED,
    stripHtml: stripHtml,
    clean: clean,
    isSoftwareRole: isSoftwareRole,
    isPublicEmployer: isPublicEmployer,
    inferMode: inferMode,
    findSkills: findSkills,
    deriveTags: deriveTags,
    storeDate: storeDate,
    calendarParts: calendarParts,
    isActive: isActive,
    normalizeJob: normalizeJob,
    keepActive: keepActive,
    dedupeJobs: dedupeJobs,
    scoreJob: scoreJob,
    rankJobs: rankJobs,
    applyFilters: applyFilters,
    monthLabel: monthLabel,
    formatDay: formatDay,
    monthStartStamp: monthStartStamp,
    parseJobicy: parseJobicy,
    parseRemoteOk: parseRemoteOk,
    parseArbeitnow: parseArbeitnow,
    parseRemotive: parseRemotive,
    parseJobtech: parseJobtech,
    parseNyc: parseNyc,
    parseHimalayas: parseHimalayas,
    parseWorkingNomads: parseWorkingNomads,
    parseUsajobs: parseUsajobs
  };
});
