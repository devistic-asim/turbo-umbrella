(function () {
  var lib = window.DevisticJobs;
  if (!lib) return;

  var CV_KEY = "devistic-cv";
  var FILTER_KEY = "devistic-filters";
  var THEME_KEY = "devistic-theme";
  var PK_ENDPOINT_KEY = "devistic-pk-endpoint";
  var state = {
    jobs: [],
    live: {},
    snapshot: null,
    snapshotError: "",
    liveDone: false,
    cv: "",
    filters: loadFilters(),
    pk: { jobs: [], sources: [], syncedAt: "", layer: "", keywords: "" }
  };

  var cvInput = document.getElementById("cv-text");
  var cvFile = document.getElementById("cv-file");
  var cvStatus = document.getElementById("cv-status");
  var cvSkills = document.getElementById("cv-skills");
  var clearButton = document.getElementById("clear-data");
  var clearStatus = document.getElementById("clear-status");
  var results = document.getElementById("results");
  var summary = document.getElementById("result-summary");
  var sourceList = document.getElementById("source-list");
  var asOf = document.getElementById("as-of");
  var qInput = document.getElementById("q");
  var locationInput = document.getElementById("location");
  var sourceSelect = document.getElementById("source");
  var modeInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="mode"]'));
  var tabGovernment = document.getElementById("tab-government");
  var tabPrivate = document.getElementById("tab-private");
  var panel = document.getElementById("job-panel");
  var cvTimer = 0;

  function loadFilters() {
    var filters = { q: "", location: "", source: "all", modes: ["onsite", "remote", "hybrid"], sector: "private", country: "all" };
    try {
      var saved = JSON.parse(localStorage.getItem(FILTER_KEY) || "null");
      if (!saved || typeof saved !== "object") return filters;
      filters.q = String(saved.q || "");
      filters.location = String(saved.location || "");
      filters.source = String(saved.source || "all");
      if (saved.sector === "government" || saved.sector === "private") filters.sector = saved.sector;
      if (saved.country === "Pakistan" || saved.country === "all") filters.country = saved.country;
      if (Array.isArray(saved.modes) && saved.modes.length) {
        filters.modes = saved.modes.filter(function (mode) {
          return mode === "onsite" || mode === "remote" || mode === "hybrid";
        });
      }
    } catch (err) { /* keep defaults */ }
    if (!filters.modes.length) filters.modes = ["onsite", "remote", "hybrid"];
    return filters;
  }

  function saveFilters() {
    try { localStorage.setItem(FILTER_KEY, JSON.stringify(state.filters)); } catch (err) { /* ignore quota */ }
  }

  function loadCv() {
    try {
      var saved = JSON.parse(localStorage.getItem(CV_KEY) || "null");
      if (saved && typeof saved.text === "string") {
        state.cv = saved.text;
        cvInput.value = saved.text;
        cvStatus.textContent = saved.filename
          ? "Restored " + saved.filename + " from this browser."
          : "Restored the CV saved in this browser.";
      }
    } catch (err) { /* ignore */ }
  }

  function saveCv(text, filename) {
    state.cv = String(text || "").slice(0, 150000);
    try {
      localStorage.setItem(CV_KEY, JSON.stringify({
        text: state.cv,
        filename: filename || "",
        updatedAt: new Date().toISOString()
      }));
    } catch (err) {
      cvStatus.textContent = "This browser refused to store the CV (storage is full). Matching still uses the text on screen until you leave.";
    }
    render();
  }

  function applyTheme(choice) {
    var dark = choice === "dark" || (choice !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme-choice", choice);
    try { localStorage.setItem(THEME_KEY, choice); } catch (err) { /* ignore */ }
    Array.prototype.forEach.call(document.querySelectorAll(".theme button"), function (button) {
      button.setAttribute("aria-pressed", button.getAttribute("data-choice") === choice ? "true" : "false");
    });
  }

  function readControls() {
    state.filters.q = qInput.value;
    state.filters.location = locationInput.value;
    state.filters.source = sourceSelect.value || "all";
    state.filters.country = document.getElementById("country").value || "all";
    state.filters.modes = modeInputs.filter(function (input) { return input.checked; }).map(function (input) { return input.value; });
    saveFilters();
    render();
  }

  function setSector(sector) {
    state.filters.sector = sector;
    saveFilters();
    var gov = sector === "government";
    tabGovernment.setAttribute("aria-selected", gov ? "true" : "false");
    tabPrivate.setAttribute("aria-selected", gov ? "false" : "true");
    tabGovernment.tabIndex = gov ? 0 : -1;
    tabPrivate.tabIndex = gov ? -1 : 0;
    panel.setAttribute("aria-labelledby", gov ? "tab-government" : "tab-private");
    render();
  }

  function nowLabel() {
    var now = new Date();
    var localDay = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
    asOf.textContent = "Showing roles posted in " + lib.monthLabel(now) + " that are still open on " + lib.formatDay(localDay) + " (your local date). The date is checked again each time you open the page.";
  }

  async function getJson(url) {
    var response = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(25000) });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }

  async function fetchLive(id) {
    var start = lib.monthStartStamp(new Date());
    if (id === "jobicy") return lib.parseJobicy(await getJson("https://jobicy.com/api/v2/remote-jobs?count=50&industry=dev"));
    if (id === "remoteok") return lib.parseRemoteOk(await getJson("https://remoteok.com/api"));
    if (id === "arbeitnow") return lib.parseArbeitnow(await getJson("https://www.arbeitnow.com/api/job-board-api?page=1"), "Arbeitnow");
    if (id === "remotive") return lib.parseRemotive(await getJson("https://remotive.com/api/remote-jobs?category=software-dev"));
    if (id === "jobtech") {
      var url = "https://jobsearch.api.jobtechdev.se/search?occupation-group=DJh5_yyF_hEM&published-after=" + encodeURIComponent(start) + "&limit=100";
      return lib.parseJobtech(await getJson(url));
    }
    if (id === "nyc") {
      var where = "posting_date >= '" + start.slice(0, 10) + "T00:00:00'";
      var nyc = "https://data.cityofnewyork.us/resource/kpav-sd4t.json?$select=job_id,agency,business_title,civil_service_title,posting_type,posting_date,post_until,work_location,job_description,preferred_skills,job_category&$where=" + encodeURIComponent(where) + "&$limit=500";
      return lib.parseNyc(await getJson(nyc));
    }
    return [];
  }

  function mergeJobs() {
    var now = new Date();
    var liveJobs = [];
    Object.keys(state.live).forEach(function (id) {
      (state.live[id].jobs || []).forEach(function (job) { liveJobs.push(job); });
    });
    var snapshotJobs = lib.keepActive((state.snapshot && state.snapshot.jobs) || [], now);
    state.jobs = lib.dedupeJobs(liveJobs.concat(snapshotJobs)).filter(function (job) { return lib.isActive(job, now); });
  }

  function statusClass(status) {
    if (status === "ok") return "ok";
    if (status === "loading") return "loading";
    return "bad";
  }

  function statusWord(status, kind) {
    if (status === "ok" && kind && kind.indexOf("jobs.json") !== -1) return "Snapshot";
    if (status === "ok") return "Live";
    if (status === "loading") return "Checking";
    if (status === "not_configured" || status === "not_connected") return "Not connected";
    return "Unavailable";
  }

  function formatStamp(value) {
    if (!value) return "Not updated";
    var date = new Date(value);
    if (isNaN(date.getTime())) return "Not updated";
    return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  }

  function sourceCards() {
    var cards = [];
    lib.LIVE_SOURCES.forEach(function (source) {
      var live = state.live[source.id];
      if (!live) {
        cards.push({ name: source.name, href: source.href, status: "loading", kind: "Browser, every visit", updated: "", counts: "Waiting for this visit", note: source.note, group: source.group });
        return;
      }
      var counts = live.status === "ok"
        ? live.fetched + " returned · " + live.kept + " kept this month"
        : "0 kept";
      var note = source.note;
      if (live.error) note += " Error: " + live.error;
      cards.push({
        name: source.name,
        href: source.href,
        status: live.status === "ok" ? "ok" : "unavailable",
        kind: "Browser, every visit",
        updated: live.at,
        counts: counts,
        note: note,
        group: source.group
      });
    });

    var snapshotSources = state.snapshot && Array.isArray(state.snapshot.sources) ? state.snapshot.sources : null;
    if (snapshotSources) {
      snapshotSources.forEach(function (source) {
        var word = source.status === "ok" ? "Updated" : statusWord(source.status);
        cards.push({
          name: source.name,
          href: source.href,
          status: source.status,
          kind: "data/jobs.json",
          updated: source.fetchedAt,
          counts: word + " · " + (source.jobCount || 0) + " kept this month",
          note: source.note || "",
          group: source.group
        });
      });
    } else {
      cards.push({
        name: "Scheduled snapshot",
        href: "https://github.com/devistic-asim/turbo-umbrella/blob/jobs-finder/data/jobs.json",
        status: state.snapshotError ? "unavailable" : "loading",
        kind: "data/jobs.json",
        updated: "",
        counts: state.snapshotError ? "File not loaded" : "Waiting for data/jobs.json",
        note: state.snapshotError ? "Could not read data/jobs.json (" + state.snapshotError + "). Live sources still load on their own." : "Reading the snapshot committed by the scheduled workflow.",
        group: "private"
      });
      if (state.snapshotError) {
        lib.NOT_CONNECTED.forEach(function (source) {
          cards.push({ name: source.name, href: source.href, status: "not_connected", kind: "Not fetched", updated: "", counts: "0 kept", note: source.note, group: source.group });
        });
      }
    }
    return cards;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function renderSources() {
    sourceList.replaceChildren();
    sourceCards().forEach(function (card) {
      var article = el("article", "source-card " + statusClass(card.status));
      var title = el("h3");
      var link = el("a", "", card.name);
      link.href = card.href;
      link.rel = "noopener";
      title.appendChild(link);
      article.appendChild(title);
      var badge = el("p");
      var pill = el("span", "badge", statusWord(card.status, card.kind));
      badge.appendChild(pill);
      badge.appendChild(document.createTextNode(" · " + card.kind + (card.group === "government" ? " · government source" : "")));
      article.appendChild(badge);
      article.appendChild(el("p", "", card.counts));
      article.appendChild(el("p", "", "Updated " + formatStamp(card.updated)));
      article.appendChild(el("p", "", card.note));
      sourceList.appendChild(article);
    });
  }

  function renderSkills() {
    var skills = state.cv.trim() ? lib.findSkills(state.cv) : [];
    cvSkills.replaceChildren();
    if (!skills.length) {
      cvSkills.appendChild(el("li", "", state.cv.trim() ? "No listed software skills recognized." : "Paste or upload a CV to list skills."));
      return;
    }
    skills.forEach(function (skill) { cvSkills.appendChild(el("li", "", skill)); });
  }

  function fillSourceOptions(counts) {
    var current = state.filters.source || "all";
    var names = Object.keys(counts).sort();
    if (current !== "all" && names.indexOf(current) === -1) names.push(current);
    sourceSelect.replaceChildren();
    var all = el("option", "", "All sources (" + names.reduce(function (sum, name) { return sum + (counts[name] || 0); }, 0) + ")");
    all.value = "all";
    sourceSelect.appendChild(all);
    names.forEach(function (name) {
      var option = el("option", "", name + " (" + (counts[name] || 0) + ")");
      option.value = name;
      sourceSelect.appendChild(option);
    });
    sourceSelect.value = current;
    if (sourceSelect.value !== current) sourceSelect.value = "all";
  }

  function pakistanText(job) {
    return ((job.location || "") + " " + (job.company || "") + " " + (job.title || "")).toLowerCase();
  }

  function poolFor(sector) {
    if (state.filters.country === "Pakistan" && sector === "government") return state.pk.jobs || [];
    if (state.filters.country === "Pakistan") {
      return state.jobs.filter(function (job) { return pakistanText(job).indexOf("pakistan") !== -1; });
    }
    return state.jobs;
  }

  function renderPkSources() {
    var box = document.getElementById("pk-sources");
    var label = document.getElementById("sync-label");
    if (state.pkSyncing) {
      label.textContent = "Syncing Pakistani government sites…";
      return;
    }
    if (state.filters.country !== "Pakistan") {
      box.hidden = true;
      box.replaceChildren();
      label.textContent = "";
      return;
    }
    if (!state.pk.layer) {
      label.textContent = "Pakistan is selected. Click Sync to search public government sites. Only skill keywords are sent, not your CV.";
      box.hidden = true;
      return;
    }
    var when = state.pk.syncedAt ? new Date(state.pk.syncedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "unknown time";
    label.textContent = state.pk.layer === "snapshot"
      ? "Snapshot, not live. Saved " + when + "."
      : "Live synced at " + when + " via " + state.pk.layer + (state.pk.cached ? " (cached for a few minutes)." : ".");
    box.hidden = false;
    box.replaceChildren();
    (state.pk.sources || []).forEach(function (source) {
      var card = el("article", "pk-source " + (source.status === "ok" ? "ok" : "bad"));
      var title = el("p");
      var strong = document.createElement("strong");
      strong.textContent = source.name;
      title.appendChild(strong);
      var word = source.status === "empty" ? "0 results" : source.status === "not_available" ? "not available" : source.status;
      title.appendChild(document.createTextNode(" · " + word + " · parser " + (source.parserHealth || "unknown")));
      card.appendChild(title);
      card.appendChild(el("p", "", (source.fetched || 0) + " read · " + (source.kept || 0) + " kept. " + (source.reason || "")));
      box.appendChild(card);
    });
  }

  function renderJobs() {
    var now = new Date();
    var filters = state.filters;
    renderPkSources();
    ["onsite", "remote", "hybrid"].forEach(function (mode) {
      var count = lib.applyFilters(poolFor(filters.sector), {
        sector: filters.sector,
        modes: [mode],
        source: filters.source,
        q: filters.q,
        location: filters.location
      }, now).length;
      document.getElementById("count-" + mode).textContent = String(count);
    });
    ["government", "private"].forEach(function (sector) {
      var count = lib.applyFilters(poolFor(sector), {
        sector: sector,
        modes: filters.modes.length ? filters.modes : ["__none__"],
        source: filters.source,
        q: filters.q,
        location: filters.location
      }, now).length;
      document.getElementById("count-" + sector).textContent = String(count);
    });

    var pool = lib.applyFilters(poolFor(filters.sector), {
      sector: filters.sector,
      modes: filters.modes.length ? filters.modes : ["__none__"],
      source: "all",
      q: filters.q,
      location: filters.location
    }, now);
    var sourceCounts = {};
    pool.forEach(function (job) { sourceCounts[job.source] = (sourceCounts[job.source] || 0) + 1; });
    fillSourceOptions(sourceCounts);

    var visible = lib.applyFilters(poolFor(filters.sector), filters, now);
    var ranked = lib.rankJobs(visible, state.cv);
    var shown = ranked.jobs.slice(0, 400);
    var sectorName = filters.sector === "government" ? "government" : "private";
    var lead = shown.length + " " + sectorName + (shown.length === 1 ? " role" : " roles");
    if (ranked.jobs.length > shown.length) lead += " (showing 400 of " + ranked.jobs.length + ")";
    lead += ranked.hasCv ? ", best skill match first." : ", newest first. Add a CV to rank them.";
    if (!state.liveDone) lead = "Checking live sources… " + lead;
    summary.textContent = lead;

    results.replaceChildren();
    if (!shown.length) {
      var empty = el("p", "empty");
      empty.textContent = filters.country === "Pakistan" && filters.sector === "government"
        ? (state.pk.layer
          ? "No Pakistani government listing matches these filters."
          : "Click Sync to search Pakistani government sites. Nothing is shown here until that search runs.")
        : filters.sector === "government"
          ? "No government software role from the connected sources matches these filters for " + lib.monthLabel(now) + ". Sources that are not connected are listed below and are left empty on purpose."
          : "No private software role matches these filters for " + lib.monthLabel(now) + ".";
      results.appendChild(empty);
      return;
    }
    shown.forEach(function (job) {
      var card = el("article", "job");
      var top = el("div", "job-top");
      var heading = el("h3");
      var link = el("a", "", job.title);
      link.href = job.url;
      link.rel = "noopener";
      heading.appendChild(link);
      top.appendChild(heading);
      var score = el("p", "score");
      score.textContent = ranked.hasCv ? "Match " + job.score : "Not ranked";
      top.appendChild(score);
      card.appendChild(top);

      var meta = el("p", "job-meta");
      var place = String(job.location || "").replace(/Pakistan,\s*Pakistan\b/gi, "Pakistan");
      meta.appendChild(document.createTextNode(job.company + " · " + place + " · "));
      var mode = el("span", "mode mode-" + job.mode, job.mode === "onsite" ? "Onsite" : job.mode === "remote" ? "Remote" : "Hybrid");
      meta.appendChild(mode);
      meta.appendChild(document.createTextNode(" · " + job.source));
      card.appendChild(meta);

      var dates = el("p", "dates");
      dates.textContent = job.dateBasis === "closing"
        ? "No posted date listed · Open through " + lib.formatDay(job.expiresAt)
        : "Posted " + lib.formatDay(job.postedAt) + (job.expiresAt ? " · Open through " + lib.formatDay(job.expiresAt) : " · No deadline listed");
      if (job.grade) dates.textContent += " · " + job.grade;
      card.appendChild(dates);

      var tags = el("ul", "tags");
      var labels = ranked.hasCv ? job.matched : job.tags;
      if (!labels.length) {
        tags.appendChild(el("li", "", ranked.hasCv ? "No skill overlap" : "No skills listed"));
      } else {
        labels.forEach(function (label) { tags.appendChild(el("li", "", label)); });
      }
      card.appendChild(tags);
      results.appendChild(card);
    });
  }

  function render() {
    renderSkills();
    mergeJobs();
    renderJobs();
    renderSources();
  }

  async function readUpload(file) {
    var name = file.name || "upload";
    var lower = name.toLowerCase();
    if (lower.endsWith(".txt") || file.type.indexOf("text/") === 0) return file.text();
    if (lower.endsWith(".pdf") || file.type === "application/pdf") {
      if (!window.pdfjsLib) throw new Error("The PDF parser did not load. Paste the text instead.");
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      var bytes = new Uint8Array(await file.arrayBuffer());
      var pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
      var pages = Math.min(pdf.numPages, 30);
      var text = "";
      for (var i = 1; i <= pages; i += 1) {
        var page = await pdf.getPage(i);
        var content = await page.getTextContent();
        text += content.items.map(function (item) { return item.str; }).join(" ") + "\n";
      }
      if (pdf.numPages > pages) text += "\nStopped after 30 pages.";
      return text;
    }
    if (lower.endsWith(".docx")) {
      if (!window.mammoth) throw new Error("The DOCX parser did not load. Paste the text instead.");
      var parsed = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return parsed.value || "";
    }
    throw new Error("Use a PDF, DOCX, or TXT file, or paste the text.");
  }

  function bind() {
    applyTheme(document.documentElement.getAttribute("data-theme-choice") || "system");
    Array.prototype.forEach.call(document.querySelectorAll(".theme button"), function (button) {
      button.addEventListener("click", function () { applyTheme(button.getAttribute("data-choice")); });
    });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () {
      if ((document.documentElement.getAttribute("data-theme-choice") || "system") === "system") applyTheme("system");
    });

    qInput.value = state.filters.q;
    locationInput.value = state.filters.location;
    document.getElementById("country").value = state.filters.country || "all";
    try { document.getElementById("pk-endpoint").value = localStorage.getItem(PK_ENDPOINT_KEY) || ""; } catch (err) { /* ignore */ }
    modeInputs.forEach(function (input) { input.checked = state.filters.modes.indexOf(input.value) !== -1; });
    setSector(state.filters.sector);

    qInput.addEventListener("input", readControls);
    locationInput.addEventListener("input", readControls);
    sourceSelect.addEventListener("change", readControls);
    modeInputs.forEach(function (input) { input.addEventListener("change", readControls); });
    document.getElementById("filters").addEventListener("submit", function (event) { event.preventDefault(); readControls(); });
    document.getElementById("country").addEventListener("change", function () {
      readControls();
      if (state.filters.country === "Pakistan") setSector("government");
      else render();
    });
    document.getElementById("pk-endpoint").addEventListener("change", function () {
      try { localStorage.setItem(PK_ENDPOINT_KEY, document.getElementById("pk-endpoint").value.trim()); } catch (err) { /* ignore */ }
    });
    document.getElementById("sync").addEventListener("click", function () { syncPakistan(); });

    [tabGovernment, tabPrivate].forEach(function (tab, index, tabs) {
      tab.addEventListener("click", function () {
        setSector(tab === tabGovernment ? "government" : "private");
      });
      tab.addEventListener("keydown", function (event) {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        var next = event.key === "ArrowRight" ? (index + 1) % tabs.length : (index + tabs.length - 1) % tabs.length;
        tabs[next].focus();
        tabs[next].click();
      });
    });

    cvInput.addEventListener("input", function () {
      window.clearTimeout(cvTimer);
      cvTimer = window.setTimeout(function () {
        saveCv(cvInput.value, "");
        cvStatus.textContent = state.cv.trim()
          ? "Saved in this browser. It was not uploaded."
          : "CV text cleared from this browser.";
      }, 250);
    });

    cvFile.addEventListener("change", function () {
      var file = cvFile.files && cvFile.files[0];
      if (!file) return;
      cvStatus.textContent = "Reading " + file.name + " in this browser…";
      readUpload(file).then(function (text) {
        var clean = String(text || "").trim();
        if (!clean) throw new Error("No text found in that file.");
        cvInput.value = clean.slice(0, 150000);
        saveCv(cvInput.value, file.name);
        cvStatus.textContent = "Parsed " + file.name + " in this browser. The file was not uploaded.";
      }).catch(function (err) {
        cvStatus.textContent = err && err.message ? err.message : "Could not read that file.";
      });
    });

    clearButton.addEventListener("click", function () {
      if (!window.confirm("Remove the CV text and saved filters from this browser?")) return;
      try {
        localStorage.removeItem(CV_KEY);
        localStorage.removeItem(FILTER_KEY);
      } catch (err) { /* ignore */ }
      state.cv = "";
      state.filters = { q: "", location: "", source: "all", modes: ["onsite", "remote", "hybrid"], sector: "private", country: "all" };
      state.pk = { jobs: [], sources: [], syncedAt: "", layer: "", keywords: "" };
      document.getElementById("country").value = "all";
      document.getElementById("pk-endpoint").value = "";
      try { localStorage.removeItem(PK_ENDPOINT_KEY); } catch (err) { /* ignore */ }
      cvInput.value = "";
      qInput.value = "";
      locationInput.value = "";
      modeInputs.forEach(function (input) { input.checked = true; });
      cvFile.value = "";
      cvStatus.textContent = "Nothing stored yet.";
      clearStatus.textContent = "CV text and filters were removed from this browser. The theme choice was kept.";
      setSector("private");
    });
  }

  function pkKeywords() {
    var typed = document.getElementById("cv-text").value || "";
    if (typed !== state.cv) saveCv(typed, "");
    return lib.findSkills(typed || state.cv).slice(0, 8).join(",");
  }

  async function fetchPk(url) {
    var response = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(90000) });
    if (!response.ok) throw new Error("HTTP " + response.status);
    var data = await response.json();
    if (!data || !Array.isArray(data.jobs) || !Array.isArray(data.sources)) throw new Error("Unexpected crawler response");
    return data;
  }

  async function syncPakistan() {
    var button = document.getElementById("sync");
    document.getElementById("country").value = "Pakistan";
    state.filters.country = "Pakistan";
    saveFilters();
    state.pkSyncing = true;
    button.disabled = true;
    setSector("government");
    var keywords = pkKeywords();
    var query = keywords ? "keywords=" + encodeURIComponent(keywords) : "";
    var endpoint = "";
    try { endpoint = (localStorage.getItem(PK_ENDPOINT_KEY) || "").trim(); } catch (err) { endpoint = ""; }
    function withQuery(url) {
      if (!query) return url;
      return url + (url.indexOf("?") === -1 ? "?" : "&") + query;
    }
    var attempts = [
      { layer: "local crawler", url: withQuery("http://127.0.0.1:8787/pk-gov") },
      { layer: "configured endpoint", url: endpoint ? withQuery(endpoint.replace(/\/$/, "")) : "" },
      { layer: "snapshot", url: "data/pk-gov.json" }
    ];
    var used = null;
    var lastError = "";
    for (var i = 0; i < attempts.length; i += 1) {
      if (!attempts[i].url) continue;
      try {
        used = { layer: attempts[i].layer, data: await fetchPk(attempts[i].url) };
        if (attempts[i].layer !== "snapshot") break;
        if (!used.data.mode) used.data.mode = "snapshot";
        break;
      } catch (err) {
        lastError = err && err.message ? err.message : "failed";
        used = null;
      }
    }
    if (!used) {
      state.pk = { jobs: [], sources: [{ id: "sync", name: "Pakistan sync", status: "error", parserHealth: "failed", fetched: 0, kept: 0, reason: lastError }], syncedAt: new Date().toISOString(), layer: "error", keywords: keywords };
    } else {
      var jobs = (used.data.jobs || []).map(function (job) {
        return Object.assign({}, job, { sector: "government", country: "Pakistan" });
      }).filter(function (job) { return lib.isActive(job, new Date()); });
      state.pk = {
        jobs: jobs,
        sources: used.data.sources || [],
        syncedAt: used.data.syncedAt || new Date().toISOString(),
        layer: used.data.mode === "snapshot" || used.layer === "snapshot" ? "snapshot" : used.layer,
        cached: !!used.data.cached,
        keywords: used.data.keywords || keywords
      };
    }
    state.pkSyncing = false;
    button.disabled = false;
    render();
  }

  async function load() {
    nowLabel();
    loadCv();
    bind();
    render();

    var snapshotPromise = fetch("data/jobs.json", { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    });
    snapshotPromise.then(function (data) {
      state.snapshot = data;
      state.snapshotError = "";
      render();
    }).catch(function (err) {
      state.snapshotError = err && err.message ? err.message : "unavailable";
      render();
    });

    await Promise.all(lib.LIVE_SOURCES.map(async function (source) {
      var at = new Date().toISOString();
      try {
        var parsed = await fetchLive(source.id);
        var kept = lib.keepActive(parsed, new Date());
        state.live[source.id] = { status: "ok", fetched: parsed.length, kept: kept.length, jobs: kept, at: at, error: "" };
      } catch (err) {
        state.live[source.id] = { status: "unavailable", fetched: 0, kept: 0, jobs: [], at: at, error: (err && err.message ? err.message : "Failed").slice(0, 180) };
      }
      render();
    }));
    state.liveDone = true;
    render();
  }

  load();
})();
