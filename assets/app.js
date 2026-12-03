/**
 * Roz UI. Renders from the document in IndexedDB. No network except optional GitHub sync.
 */

import { decryptJson, encryptJson, isEnvelope } from "./crypto-box.js";
import { localDateKey, parseDate, weekdayKey } from "./dates.js";
import { formatLong, t } from "./i18n.js";
import { describeRule } from "./recurrence.js";
import { describeParsed, parseTask } from "./parse.js";
import { getRepoFile, putRepoFile } from "./github.js";
import {
  addSubtask,
  addTask,
  blankDoc,
  buildRows,
  completeOccurrence,
  deleteSubtask,
  deleteTask,
  mergeDocs,
  projectsOf,
  publicDoc,
  reopenOccurrence,
  reorderVisible,
  replaceDoc,
  sanitizeDoc,
  tagsOf,
  toggleSubtask,
  updateTask,
  VIEWS,
} from "./model.js";
import { notificationDue, streakCount } from "./streaks.js";
import { deleteValue, loadValue, saveValue } from "./store.js";
import { escapeHtml } from "./text.js";

const state = {
  doc: blankDoc(),
  view: "today",
  query: "",
  tag: "",
  project: "",
  priority: "",
  selectedId: null,
  selectedDate: "",
  undo: [],
  redo: [],
  online: navigator.onLine,
  installEvent: null,
  importText: "",
  importName: "",
  memoryOnly: false,
  drag: null,
  toastTimer: 0,
  pullArmed: false,
  eraseArmed: false,
};

const HELP = {
  en: [
    ["n", "Focus the add box"],
    ["/", "Search"],
    ["1 – 7", "Today, Upcoming, Daily, Weekly, Monthly, All, Done"],
    ["j / k", "Next and previous task"],
    ["x", "Complete or restore"],
    ["Enter", "Open the task"],
    ["Alt + ↑ or ↓", "Reorder in this group"],
    ["u  or  Ctrl + Z", "Undo"],
    ["Ctrl + Shift + Z", "Redo"],
    ["Delete", "Delete the selected task"],
    ["t", "Cycle light, dark, and system"],
    ["?", "This list"],
    ["Esc", "Close"],
  ],
  ur: [
    ["n", "Naya kaam likho"],
    ["/", "Dhoondo"],
    ["1 – 7", "Aaj, Aane wale, Rozana, Haftawar, Mahana, Sab, Ho chuke"],
    ["j / k", "Agla ya pichla kaam"],
    ["x", "Ho gaya, ya wapas"],
    ["Enter", "Kaam kholo"],
    ["Alt + ↑ ya ↓", "Is group ka order"],
    ["u  ya  Ctrl + Z", "Wapas"],
    ["Ctrl + Shift + Z", "Dobara"],
    ["Delete", "Chuna hua kaam mitao"],
    ["t", "Roshni, andhera, system"],
    ["?", "Yeh list"],
    ["Esc", "Band"],
  ],
};

const EXAMPLES = [
  "Pay rent every month on 1st",
  "gym every mon, wed",
  "pani har roz",
];

function lang() {
  return state.doc.settings.lang === "ur" ? "ur" : "en";
}

function todayKey() {
  return localDateKey();
}

function filters() {
  return { query: state.query, tag: state.tag, project: state.project, priority: state.priority };
}

function selectedTask() {
  return state.doc.tasks.find((task) => task.id === state.selectedId) || null;
}

function applyTheme(choice) {
  const theme = choice === "dark" || choice === "light"
    ? choice
    : (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.themeChoice = choice;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === "dark" ? "#1E293B" : "#F5F9FC";
  try { localStorage.setItem("roz.theme", choice); } catch { /* private mode */ }
}

function applyLang(value) {
  const next = value === "ur" ? "ur" : "en";
  document.documentElement.lang = next;
  try { localStorage.setItem("roz.lang", next); } catch { /* private mode */ }
}

function persist() {
  if (state.memoryOnly) return;
  const doc = state.doc;
  saveValue("doc", {
    format: doc.format,
    version: doc.version,
    updatedAt: doc.updatedAt,
    settings: doc.settings,
    tasks: doc.tasks,
  }).catch((error) => showToastText(error.message || "Could not save."));
}

function commit(label, fn, options = {}) {
  const before = structuredClone(state.doc.tasks);
  fn(state.doc);
  state.undo.push({ label, before, after: structuredClone(state.doc.tasks) });
  if (state.undo.length > 50) state.undo.shift();
  state.redo = [];
  state.doc.updatedAt = new Date().toISOString();
  persist();
  paint();
  if (options.toast) showToast(label);
  if (options.detail) renderDetail();
}

function undo() {
  const step = state.undo.pop();
  if (!step) return;
  state.redo.push(step);
  state.doc.tasks = structuredClone(step.before);
  state.doc.updatedAt = new Date().toISOString();
  if (state.selectedId && !selectedTask()) closeDetail();
  persist();
  paint();
  showToast("undo");
}

function redo() {
  const step = state.redo.pop();
  if (!step) return;
  state.undo.push(step);
  state.doc.tasks = structuredClone(step.after);
  state.doc.updatedAt = new Date().toISOString();
  persist();
  paint();
}

function showToast(key) {
  showToastText(t(lang(), key), key !== "undo");
}

function showToastText(message, withUndo = false) {
  const toast = document.getElementById("toast");
  toast.hidden = false;
  toast.innerHTML = `<span>${escapeHtml(message)}</span>${withUndo ? `<button type="button" data-undo>${escapeHtml(t(lang(), "undo"))}</button>` : ""}`;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
}

function setView(view) {
  if (!VIEWS.includes(view)) return;
  state.view = view;
  try { sessionStorage.setItem("roz.view", view); } catch { /* ignore */ }
  paint();
}

function cycleTheme() {
  const order = ["system", "light", "dark"];
  const next = order[(order.indexOf(state.doc.settings.theme) + 1) % order.length];
  state.doc.settings.theme = next;
  applyTheme(next);
  persist();
  paintChrome();
}

function toggleLang() {
  state.doc.settings.lang = lang() === "ur" ? "en" : "ur";
  applyLang(state.doc.settings.lang);
  persist();
  paint();
  if (document.getElementById("settings-dialog").open) openSettings();
}

function paint() {
  paintChrome();
  renderNav();
  renderFilters();
  renderList();
  const detail = document.getElementById("detail");
  if (!detail.hidden && selectedTask()) renderDetail();
  else if (!selectedTask()) closeDetail();
}

function paintChrome() {
  const language = lang();
  const quick = document.getElementById("quick");
  const search = document.getElementById("search");
  document.getElementById("quick-label").textContent = t(language, "newTask");
  document.getElementById("quick-add").textContent = t(language, "add");
  if (quick.placeholder !== t(language, "quickPlaceholder")) quick.placeholder = t(language, "quickPlaceholder");
  document.getElementById("search-label").textContent = t(language, "search");
  if (document.activeElement !== search) search.value = state.query;
  search.placeholder = t(language, "searchPlaceholder");
  const themeBtn = document.getElementById("theme-btn");
  themeBtn.textContent = t(language, state.doc.settings.theme);
  themeBtn.setAttribute("aria-label", t(language, "theme"));
  document.getElementById("settings-btn").textContent = t(language, "settings");
  document.getElementById("lang-btn").textContent = language === "ur" ? "EN" : "UR";
  document.getElementById("lang-btn").setAttribute("aria-label", t(language, "language"));
  const today = todayKey();
  const kicker = state.view === "today" ? formatLong(today, language) : t(language, "brand");
  document.querySelector(".skip").textContent = t(language, "skip");
  document.getElementById("tabbar").setAttribute("aria-label", t(language, "today"));
  document.getElementById("heading").innerHTML = `
    <p class="kicker">${escapeHtml(kicker)}</p>
    <h1>${escapeHtml(t(language, state.view))}</h1>
    ${state.online ? "" : `<p class="offline">${escapeHtml(t(language, "offline"))}</p>`}`;
}

function viewCount(view) {
  const rows = buildRows(state.doc, view, todayKey(), filters());
  if (view === "upcoming") return new Set(rows.map((row) => row.task.id)).size;
  return rows.length;
}

function renderNav() {
  const language = lang();
  const views = VIEWS.map((view) => {
    const current = view === state.view ? ' aria-current="page"' : "";
    return `<button type="button" data-view="${view}"${current}><span>${escapeHtml(t(language, view))}</span><span class="count">${viewCount(view)}</span></button>`;
  }).join("");
  const projects = projectsOf(state.doc);
  const tags = tagsOf(state.doc);
  const projectButtons = projects.length
    ? projects.map((name) => `<button type="button" data-project-filter="${escapeHtml(name)}" aria-pressed="${state.project === name}">${escapeHtml(name)}</button>`).join("")
    : `<p class="quiet">${escapeHtml(t(language, "none"))}</p>`;
  const tagButtons = tags.length
    ? tags.map((name) => `<button type="button" data-tag-filter="${escapeHtml(name)}" aria-pressed="${state.tag === name}">#${escapeHtml(name)}</button>`).join("")
    : `<p class="quiet">${escapeHtml(t(language, "none"))}</p>`;
  const install = state.installEvent
    ? `<button type="button" id="install-btn" class="text-btn">${escapeHtml(t(language, "install"))}</button>`
    : "";
  document.getElementById("nav").innerHTML = `
    <div class="brand">
      <span class="mark" aria-hidden="true"></span>
      <div><strong>${escapeHtml(t(language, "app"))}</strong><em>${escapeHtml(t(language, "brand"))}</em></div>
    </div>
    <nav class="views" aria-label="${escapeHtml(t(language, "today"))}">${views}</nav>
    <div class="rail-block"><h2>${escapeHtml(t(language, "projects"))}</h2>${projectButtons}</div>
    <div class="rail-block"><h2>${escapeHtml(t(language, "tags"))}</h2>${tagButtons}</div>
    <div class="rail-foot">
      ${install}
      <button type="button" data-open-help class="text-btn">${escapeHtml(t(language, "shortcuts"))}</button>
      <p class="quiet">MIT · ${escapeHtml(t(language, "saved"))}</p>
    </div>`;
  document.getElementById("tabbar").innerHTML = views;
}

function renderFilters() {
  const language = lang();
  const projects = projectsOf(state.doc);
  const tags = tagsOf(state.doc);
  const active = state.query || state.tag || state.project || state.priority !== "";
  document.getElementById("filters").innerHTML = `
    <label>${escapeHtml(t(language, "project"))}
      <select id="filter-project">
        <option value="">${escapeHtml(t(language, "filterProject"))}</option>
        ${projects.map((name) => `<option value="${escapeHtml(name)}"${name === state.project ? " selected" : ""}>${escapeHtml(name)}</option>`).join("")}
      </select>
    </label>
    <label>${escapeHtml(t(language, "tags"))}
      <select id="filter-tag">
        <option value="">${escapeHtml(t(language, "filterTag"))}</option>
        ${tags.map((name) => `<option value="${escapeHtml(name)}"${name === state.tag ? " selected" : ""}>#${escapeHtml(name)}</option>`).join("")}
      </select>
    </label>
    <label>${escapeHtml(t(language, "priority"))}
      <select id="filter-priority">
        <option value="">${escapeHtml(t(language, "allPriorities"))}</option>
        <option value="3"${state.priority === "3" ? " selected" : ""}>${escapeHtml(t(language, "high"))}</option>
        <option value="2"${state.priority === "2" ? " selected" : ""}>${escapeHtml(t(language, "medium"))}</option>
        <option value="1"${state.priority === "1" ? " selected" : ""}>${escapeHtml(t(language, "low"))}</option>
        <option value="0"${state.priority === "0" ? " selected" : ""}>${escapeHtml(t(language, "noPriority"))}</option>
      </select>
    </label>
    ${active ? `<button type="button" data-clear-filters class="text-btn">${escapeHtml(t(language, "clear"))}</button>` : ""}`;
}

function emptyHtml() {
  const language = lang();
  const key = state.view === "today" ? "emptyToday"
    : state.view === "upcoming" ? "emptyUpcoming"
      : state.view === "done" ? "emptyDone"
        : state.view === "all" ? "emptyAll"
          : "emptySchedule";
  const examples = EXAMPLES.map((phrase) => `<button type="button" data-example="${escapeHtml(phrase)}">${escapeHtml(phrase)}</button>`).join("");
  return `<div class="empty"><p>${escapeHtml(t(language, key))}</p><p class="quiet">${escapeHtml(t(language, "try"))}</p><div class="examples">${examples}</div></div>`;
}

function sectionTitle(row, language) {
  if (state.view === "today") {
    if (row.section === "overdue") return t(language, "overdue");
    if (row.section === "anytime") return t(language, "anytime");
    return t(language, "today");
  }
  if (state.view === "upcoming") return formatLong(row.date, language);
  return "";
}

function rowHtml(row, language) {
  const task = row.task;
  const date = row.date || "";
  const group = `${state.view}:${state.view === "upcoming" ? date : row.section}`;
  const selected = state.selectedId === task.id && state.selectedDate === date;
  const rule = task.recurrence ? describeRule(task.recurrence, language) : (task.due ? formatLong(task.due, language) : t(language, "once"));
  const bits = [rule];
  if (task.time) bits.push(task.time);
  if (state.view !== "upcoming" && date && (row.section === "overdue" || state.view === "done")) bits.push(formatLong(date, language));
  if (task.project) bits.push(task.project);
  if (task.tags.length) bits.push(task.tags.map((tag) => `#${tag}`).join(" "));
  if (row.subtotal) bits.push(`${row.subdone}/${row.subtotal} ${t(language, "steps")}`);
  const checkLabel = row.done ? t(language, "markNotDone") : t(language, "markDone");
  const canCheck = !task.recurrence || date;
  const reorder = state.view === "done"
    ? `<span class="spacer"></span>`
    : `<button type="button" class="handle" aria-label="${escapeHtml(t(language, "drag"))}"><span class="grip" aria-hidden="true"></span></button>`;
  const pri = task.priority ? `<span class="pri pri-${task.priority}" title="${escapeHtml(priorityLabel(task.priority, language))}"></span>` : "";
  const streak = row.streak > 0 ? `<span class="streak" title="${row.streak} ${escapeHtml(t(language, "streak"))}">${row.streak}</span>` : "";
  return `<article class="row${selected ? " is-selected" : ""}${row.done ? " is-done" : ""}" data-id="${task.id}" data-date="${escapeHtml(date)}" data-group="${escapeHtml(group)}" data-open="${task.id}" data-section="${escapeHtml(row.section)}">
    ${reorder}
    <button type="button" class="check" data-check="${task.id}" data-date="${escapeHtml(date)}" data-done="${row.done ? "1" : "0"}" aria-pressed="${row.done ? "true" : "false"}" aria-label="${escapeHtml(checkLabel)}" ${canCheck ? "" : "disabled"}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.2 4.6 9 10 3"></path></svg></button>
    <div class="row-copy"><h3>${escapeHtml(task.title)}</h3><p>${escapeHtml(bits.join(" · "))}</p></div>
    <div class="row-side">${pri}${streak}</div>
  </article>`;
}

function priorityLabel(priority, language) {
  if (priority === 3) return t(language, "high");
  if (priority === 2) return t(language, "medium");
  if (priority === 1) return t(language, "low");
  return t(language, "noPriority");
}

function renderList() {
  const language = lang();
  const rows = buildRows(state.doc, state.view, todayKey(), filters());
  if (!rows.length) {
    document.getElementById("list").innerHTML = emptyHtml();
    return;
  }
  let html = "";
  let previous = null;
  for (const row of rows) {
    const title = sectionTitle(row, language);
    if (title && title !== previous && (state.view === "today" || state.view === "upcoming")) {
      html += `<h2 class="section">${escapeHtml(title)}</h2>`;
      previous = title;
    }
    html += rowHtml(row, language);
  }
  document.getElementById("list").innerHTML = html;
}

function closeDetail() {
  state.selectedId = null;
  state.selectedDate = "";
  const detail = document.getElementById("detail");
  detail.hidden = true;
  detail.innerHTML = "";
  document.getElementById("shell").classList.remove("with-detail");
}

function openTask(id, date) {
  state.selectedId = id;
  state.selectedDate = date || "";
  renderList();
  renderDetail();
  document.getElementById("detail-form")?.querySelector("[name=title]")?.focus();
}

function renderDetail() {
  const task = selectedTask();
  const detail = document.getElementById("detail");
  if (!task) {
    closeDetail();
    return;
  }
  detail.hidden = false;
  document.getElementById("shell").classList.add("with-detail");
  detail.innerHTML = detailHtml(task);
}

function detailHtml(task) {
  const language = lang();
  const rule = task.recurrence;
  const kind = rule?.kind || "";
  const end = rule?.until ? "on" : rule?.count ? "after" : "never";
  const projects = projectsOf(state.doc).map((name) => `<option value="${escapeHtml(name)}"></option>`).join("");
  const days = [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const checked = rule?.kind === "weekly" && rule.byWeekday.includes(day) ? " checked" : "";
    return `<label class="day"><input type="checkbox" name="wd" value="${day}"${checked}><span>${escapeHtml(t(language, `weekday${day}`))}</span></label>`;
  }).join("");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    .map((name, index) => `<option value="${index + 1}"${rule?.byMonth === index + 1 ? " selected" : ""}>${name}</option>`).join("");
  const nthOptions = [1, 2, 3, 4, 5].map((n) => `<option value="${n}"${rule?.nth === n ? " selected" : ""}>${n}</option>`).join("");
  const weekdayOptions = [0, 1, 2, 3, 4, 5, 6].map((day) => `<option value="${day}"${rule?.weekday === day ? " selected" : ""}>${escapeHtml(t(language, `weekday${day}`))}</option>`).join("");
  const chips = (rule?.dates || []).map((date) => `<button type="button" class="chip" data-remove-date="${escapeHtml(date)}">${escapeHtml(formatLong(date, language))}</button>`).join("");
  const subs = task.subtasks.map((item) => `<li><label><input type="checkbox" data-sub="${item.id}"${item.done ? " checked" : ""}><span>${escapeHtml(item.title)}</span></label><button type="button" data-sub-del="${item.id}" aria-label="${escapeHtml(t(language, "delete"))}">×</button></li>`).join("");
  const dateValue = rule ? (task.anchor || "") : (task.due || "");
  const streak = streakCount(task, todayKey());
  return `<form id="detail-form" data-id="${task.id}" data-kind="${kind}" data-end="${end}" data-mode="${rule?.mode || "day"}" data-dates="${escapeHtml((rule?.dates || []).join(","))}" autocomplete="off">
    <header class="detail-head">
      <div><p class="kicker">${escapeHtml(t(language, "detail"))}</p><h2>${escapeHtml(task.title)}</h2>${streak ? `<p class="quiet">${streak} ${escapeHtml(t(language, "streak"))}</p>` : ""}</div>
      <button type="button" data-close-detail>${escapeHtml(t(language, "close"))}</button>
    </header>
    <label>${escapeHtml(t(language, "name"))}<input name="title" value="${escapeHtml(task.title)}" maxlength="300" required></label>
    <label>${escapeHtml(t(language, "notes"))}<textarea name="notes" rows="4" maxlength="5000">${escapeHtml(task.notes)}</textarea></label>
    <div class="split">
      <label>${escapeHtml(t(language, "priority"))}<select name="priority">
        <option value="0"${task.priority === 0 ? " selected" : ""}>${escapeHtml(t(language, "noPriority"))}</option>
        <option value="1"${task.priority === 1 ? " selected" : ""}>${escapeHtml(t(language, "low"))}</option>
        <option value="2"${task.priority === 2 ? " selected" : ""}>${escapeHtml(t(language, "medium"))}</option>
        <option value="3"${task.priority === 3 ? " selected" : ""}>${escapeHtml(t(language, "high"))}</option>
      </select></label>
      <label>${escapeHtml(t(language, "time"))}<input name="time" type="time" value="${escapeHtml(task.time || "")}"></label>
    </div>
    <label>${escapeHtml(t(language, "project"))}<input name="project" value="${escapeHtml(task.project)}" list="project-list" maxlength="80"></label>
    <datalist id="project-list">${projects}</datalist>
    <label>${escapeHtml(t(language, "tags"))}<input name="tags" value="${escapeHtml(task.tags.join(", "))}" maxlength="200"></label>
    <label>${escapeHtml(rule ? t(language, "starts") : t(language, "due"))}<input name="due" type="date" value="${escapeHtml(dateValue)}"></label>
    <label>${escapeHtml(t(language, "repeat"))}<select name="kind">
      <option value="">${escapeHtml(t(language, "once"))}</option>
      <option value="daily"${kind === "daily" ? " selected" : ""}>${escapeHtml(t(language, "daily"))}</option>
      <option value="weekly"${kind === "weekly" ? " selected" : ""}>${escapeHtml(t(language, "weekly"))}</option>
      <option value="monthly"${kind === "monthly" ? " selected" : ""}>${escapeHtml(t(language, "monthly"))}</option>
      <option value="everyN"${kind === "everyN" ? " selected" : ""}>${escapeHtml(t(language, "everyN"))}</option>
      <option value="yearly"${kind === "yearly" ? " selected" : ""}>${escapeHtml(t(language, "yearly"))}</option>
      <option value="custom"${kind === "custom" ? " selected" : ""}>${escapeHtml(t(language, "custom"))}</option>
    </select></label>
    <label class="panel interval-field">${escapeHtml(t(language, "interval"))}<input name="interval" type="number" min="1" max="3650" value="${rule?.interval || 1}"></label>
    <div class="panel panel-weekly days">${days}</div>
    <div class="panel panel-monthly">
      <label>${escapeHtml(t(language, "mode"))}<select name="mode">
        <option value="day"${rule?.mode !== "nth" ? " selected" : ""}>${escapeHtml(t(language, "modeDay"))}</option>
        <option value="nth"${rule?.mode === "nth" ? " selected" : ""}>${escapeHtml(t(language, "modeNth"))}</option>
      </select></label>
      <label class="panel-monthday">${escapeHtml(t(language, "dayOfMonth"))}<input name="byMonthDay" type="number" min="1" max="31" value="${rule?.byMonthDay || Number(todayKey().slice(8))}"></label>
      <div class="panel-nth split">
        <label>${escapeHtml(t(language, "modeNth"))}<select name="nth"><option value="-1"${rule?.nth === -1 ? " selected" : ""}>${escapeHtml(t(language, "last"))}</option>${nthOptions}</select></label>
        <label>${escapeHtml(t(language, "weekly"))}<select name="nthWeekday">${weekdayOptions}</select></label>
      </div>
    </div>
    <div class="panel panel-yearly split">
      <label>${escapeHtml(t(language, "month"))}<select name="byMonth">${months}</select></label>
      <label>${escapeHtml(t(language, "dayOfMonth"))}<input name="yearDay" type="number" min="1" max="31" value="${rule?.byMonthDay || 1}"></label>
    </div>
    <label class="panel policy-field">${escapeHtml(t(language, "policy"))}<select name="policy">
      <option value="clamp"${rule?.policy !== "skip" ? " selected" : ""}>${escapeHtml(t(language, "clamp"))}</option>
      <option value="skip"${rule?.policy === "skip" ? " selected" : ""}>${escapeHtml(t(language, "policySkip"))}</option>
    </select></label>
    <div class="panel panel-custom">
      <p class="quiet">${escapeHtml(t(language, "chosen"))}</p>
      <div class="chips">${chips || `<span class="quiet">${escapeHtml(t(language, "noDates"))}</span>`}</div>
      <div class="split">
        <input name="customDate" type="date">
        <button type="button" id="add-date">${escapeHtml(t(language, "addDate"))}</button>
      </div>
    </div>
    <label>${escapeHtml(t(language, "ends"))}<select name="end">
      <option value="never"${end === "never" ? " selected" : ""}>${escapeHtml(t(language, "never"))}</option>
      <option value="on"${end === "on" ? " selected" : ""}>${escapeHtml(t(language, "onDate"))}</option>
      <option value="after"${end === "after" ? " selected" : ""}>${escapeHtml(t(language, "after"))}</option>
    </select></label>
    <label class="panel panel-until">${escapeHtml(t(language, "onDate"))}<input name="until" type="date" value="${escapeHtml(rule?.until || "")}"></label>
    <label class="panel panel-count">${escapeHtml(t(language, "times"))}<input name="count" type="number" min="1" max="5000" value="${rule?.count || 10}"></label>
    <section class="subs-wrap">
      <h3>${escapeHtml(t(language, "subtasks"))}</h3>
      <ul class="subs">${subs}</ul>
      <div class="split">
        <input name="subdraft" maxlength="200" placeholder="${escapeHtml(t(language, "addSubtask"))}">
        <button type="button" id="add-sub">${escapeHtml(t(language, "add"))}</button>
      </div>
    </section>
    <button type="button" class="danger" data-delete-task>${escapeHtml(t(language, "delete"))}</button>
  </form>`;
}

function fieldsFromForm(form) {
  const kind = form.kind.value;
  const date = form.due.value || "";
  const end = form.end.value;
  let recurrence = null;
  if (kind) {
    const interval = Number(form.interval.value) || 1;
    const base = {
      kind,
      interval: kind === "daily" ? 1 : interval,
      policy: form.policy.value === "skip" ? "skip" : "clamp",
      until: end === "on" ? (form.until.value || null) : null,
      count: end === "after" ? (Number(form.count.value) || null) : null,
      byWeekday: [...form.querySelectorAll("input[name=wd]:checked")].map((el) => Number(el.value)),
      mode: form.mode.value === "nth" ? "nth" : "day",
      byMonthDay: kind === "yearly" ? Number(form.yearDay.value) : Number(form.byMonthDay.value),
      nth: Number(form.nth.value),
      weekday: Number(form.nthWeekday.value),
      byMonth: Number(form.byMonth.value) || weekdayMonthDefault(),
      dates: (form.dataset.dates || "").split(",").filter(Boolean),
    };
    if (kind === "weekly" && !base.byWeekday.length) base.byWeekday = [weekdayKey(todayKey())];
    recurrence = base;
  }
  return {
    title: form.title.value,
    notes: form.notes.value,
    priority: Number(form.priority.value),
    project: form.project.value,
    tags: form.tags.value,
    time: form.time.value,
    due: date || null,
    anchor: date || todayKey(),
    recurrence,
  };
}

function weekdayMonthDefault() {
  return Number(todayKey().slice(5, 7));
}

function saveDetail() {
  const form = document.getElementById("detail-form");
  if (!form) return;
  commit("edited", (doc) => updateTask(doc, form.dataset.id, fieldsFromForm(form)));
}

function addExample(phrase) {
  const quick = document.getElementById("quick");
  quick.value = phrase;
  quick.focus();
  updatePreview();
  submitQuick();
}

function updatePreview() {
  const value = document.getElementById("quick").value;
  const preview = document.getElementById("preview");
  preview.textContent = value.trim() ? describeParsed(parseTask(value, todayKey()), lang()) : "";
}

function submitQuick() {
  const quick = document.getElementById("quick");
  const parsed = parseTask(quick.value, todayKey());
  if (!parsed.title) {
    document.getElementById("preview").textContent = t(lang(), "noTitle");
    return;
  }
  commit("added", (doc) => addTask(doc, parsed, todayKey()), { toast: true });
  quick.value = "";
  document.getElementById("preview").textContent = "";
  quick.focus();
}

function rowsInGroup(group) {
  return [...document.querySelectorAll("#list .row")].filter((row) => row.dataset.group === group);
}

function currentRow() {
  const active = document.activeElement?.closest?.(".row");
  if (active) return active;
  if (!state.selectedId) return null;
  return [...document.querySelectorAll("#list .row")].find((row) => row.dataset.id === state.selectedId && (row.dataset.date || "") === state.selectedDate) || null;
}

function moveSelected(direction) {
  if (state.view === "done") return;
  const current = currentRow();
  if (!current) return;
  const groupRows = rowsInGroup(current.dataset.group);
  const ids = groupRows.map((row) => row.dataset.id);
  const index = groupRows.indexOf(current);
  if (index < 0) return;
  const next = index + direction;
  if (next < 0 || next >= ids.length) return;
  const beforeId = direction > 0 ? (ids[index + 2] ?? null) : ids[index - 1];
  const keep = current.dataset.id;
  const keepDate = current.dataset.date || "";
  commit("moved", (doc) => reorderVisible(doc, ids, keep, beforeId));
  state.selectedId = keep;
  state.selectedDate = keepDate;
  renderList();
  document.querySelector(`.row[data-id="${keep}"][data-date="${keepDate}"] .check`)?.focus();
}

function visibleRows() {
  return [...document.querySelectorAll("#list .row")];
}

function moveSelection(direction) {
  const rows = visibleRows();
  if (!rows.length) return;
  const index = rows.findIndex((row) => row.dataset.id === state.selectedId && row.dataset.date === state.selectedDate);
  const next = rows[index < 0 ? (direction > 0 ? 0 : rows.length - 1) : index + direction];
  if (!next) return;
  state.selectedId = next.dataset.id;
  state.selectedDate = next.dataset.date || "";
  renderList();
  document.querySelector(`.row[data-id="${state.selectedId}"][data-date="${state.selectedDate}"] .check`)?.focus();
}

function toggleSelected() {
  const row = document.querySelector(`.row[data-id="${state.selectedId}"][data-date="${state.selectedDate}"] .check`);
  row?.click();
}

function isTyping(target) {
  if (!target) return false;
  const name = target.tagName;
  return name === "INPUT" || name === "TEXTAREA" || name === "SELECT" || target.isContentEditable;
}

function onKey(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !isTyping(event.target)) {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y" && !isTyping(event.target)) {
    event.preventDefault();
    redo();
    return;
  }
  if (event.key === "Escape") {
    document.getElementById("help-dialog").close();
    document.getElementById("settings-dialog").close();
    if (isTyping(event.target)) event.target.blur();
    else closeDetail();
    return;
  }
  if (document.querySelector("dialog[open]") || isTyping(event.target)) return;
  if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    event.preventDefault();
    moveSelected(event.key === "ArrowDown" ? 1 : -1);
    return;
  }
  const key = event.key.toLowerCase();
  if (key >= "1" && key <= "7" && !event.ctrlKey && !event.metaKey && !event.altKey) {
    setView(VIEWS[Number(key) - 1]);
    return;
  }
  if (key === "n") { event.preventDefault(); document.getElementById("quick").focus(); return; }
  if (key === "/") { event.preventDefault(); document.getElementById("search").focus(); return; }
  if (key === "j" || event.key === "ArrowDown") { event.preventDefault(); moveSelection(1); return; }
  if (key === "k" || event.key === "ArrowUp") { event.preventDefault(); moveSelection(-1); return; }
  if (key === "x") { toggleSelected(); return; }
  if (key === "enter" && state.selectedId) { openTask(state.selectedId, state.selectedDate); return; }
  if (key === "u") { undo(); return; }
  if (key === "t") { cycleTheme(); return; }
  if (event.key === "?") { openHelp(); return; }
  if (key === "backspace" || key === "delete") {
    if (!state.selectedId) return;
    event.preventDefault();
    const id = state.selectedId;
    commit("deleted", (doc) => deleteTask(doc, id), { toast: true });
  }
}

function openHelp() {
  const language = lang();
  const rows = (HELP[language] || HELP.en).map(([key, label]) => `<tr><th scope="row">${escapeHtml(key)}</th><td>${escapeHtml(label)}</td></tr>`).join("");
  const dialog = document.getElementById("help-dialog");
  dialog.innerHTML = `<header class="detail-head"><h2>${escapeHtml(t(language, "helpTitle"))}</h2><button type="button" data-close-dialog value="cancel">${escapeHtml(t(language, "close"))}</button></header><table class="help">${rows}</table>`;
  dialog.showModal();
}

async function openSettings() {
  const language = lang();
  const config = (await loadValue("github").catch(() => null)) || { owner: "", repo: "", path: "roz-todo.json", branch: "main", encrypt: false };
  const hasToken = Boolean(await loadValue("token").catch(() => null));
  const fileApi = typeof window.showSaveFilePicker === "function";
  const dialog = document.getElementById("settings-dialog");
  dialog.innerHTML = `
    <form id="settings-form" autocomplete="off">
      <header class="detail-head"><h2>${escapeHtml(t(language, "settings"))}</h2><button type="button" data-close-dialog>${escapeHtml(t(language, "close"))}</button></header>
      <fieldset><legend>${escapeHtml(t(language, "theme"))}</legend>
        ${["system", "light", "dark"].map((choice) => `<label><input type="radio" name="theme" value="${choice}"${state.doc.settings.theme === choice ? " checked" : ""}>${escapeHtml(t(language, choice))}</label>`).join("")}
      </fieldset>
      <fieldset><legend>${escapeHtml(t(language, "language"))}</legend>
        <label><input type="radio" name="lang" value="en"${lang() === "en" ? " checked" : ""}>${escapeHtml(t(language, "english"))}</label>
        <label><input type="radio" name="lang" value="ur"${lang() === "ur" ? " checked" : ""}>${escapeHtml(t(language, "roman"))}</label>
      </fieldset>
      <fieldset><legend>${escapeHtml(t(language, "notifications"))}</legend>
        <p class="quiet">${escapeHtml(t(language, "notifyHint"))}</p>
        <label>${escapeHtml(t(language, "notifyLead"))}<input id="lead" type="number" min="0" max="240" value="${state.doc.settings.notifyLeadMinutes}"></label>
        <button type="button" id="allow-notify">${escapeHtml(t(language, "allowNotify"))}</button>
      </fieldset>
      <fieldset><legend>${escapeHtml(t(language, "dataTitle"))}</legend>
        <p class="quiet">${escapeHtml(t(language, "dataBody"))}</p>
        <div class="btn-row">
          <button type="button" id="export-json">${escapeHtml(t(language, "exportJson"))}</button>
          <button type="button" id="export-enc">${escapeHtml(t(language, "exportEnc"))}</button>
        </div>
        <label class="file">${escapeHtml(t(language, "importChoose"))}<input id="import-file" type="file" accept="application/json,.json"></label>
        <p id="import-name" class="quiet"></p>
        <div class="btn-row">
          <button type="button" id="import-merge">${escapeHtml(t(language, "merge"))}</button>
          <button type="button" id="import-replace">${escapeHtml(t(language, "replace"))}</button>
        </div>
      </fieldset>
      <fieldset><legend>${escapeHtml(t(language, "fileSync"))}</legend>
        ${fileApi ? `<div class="btn-row"><button type="button" id="file-choose">${escapeHtml(t(language, "chooseFile"))}</button><button type="button" id="file-save">${escapeHtml(t(language, "saveFile"))}</button><button type="button" id="file-load">${escapeHtml(t(language, "loadFile"))}</button></div>` : `<p class="quiet">${escapeHtml(t(language, "fileMissing"))}</p>`}
      </fieldset>
      <fieldset><legend>${escapeHtml(t(language, "github"))}</legend>
        <p class="quiet">${escapeHtml(t(language, "tokenHint"))}</p>
        <p class="quiet">${escapeHtml(t(language, "syncHint"))}</p>
        <label>${escapeHtml(t(language, "owner"))}<input name="owner" value="${escapeHtml(config.owner || "")}" autocapitalize="off" spellcheck="false"></label>
        <label>${escapeHtml(t(language, "repo"))}<input name="repo" value="${escapeHtml(config.repo || "")}" autocapitalize="off" spellcheck="false"></label>
        <label>${escapeHtml(t(language, "branch"))}<input name="branch" value="${escapeHtml(config.branch || "main")}" autocapitalize="off" spellcheck="false"></label>
        <label>${escapeHtml(t(language, "path"))}<input name="path" value="${escapeHtml(config.path || "roz-todo.json")}" autocapitalize="off" spellcheck="false"></label>
        <label>${escapeHtml(t(language, "token"))}<input name="token" type="password" value="" placeholder="${escapeHtml(hasToken ? t(language, "tokenSaved") : "")}" autocomplete="off"></label>
        <label class="checkline"><input name="encrypt" type="checkbox"${config.encrypt ? " checked" : ""}>${escapeHtml(t(language, "encrypt"))}</label>
        <label>${escapeHtml(t(language, "passphrase"))}<input id="passphrase" type="password" value="" autocomplete="off"></label>
        <p class="quiet">${escapeHtml(t(language, "passphraseHint"))}</p>
        <div class="btn-row">
          <button type="button" id="gh-push">${escapeHtml(t(language, "push"))}</button>
          <button type="button" id="gh-pull">${escapeHtml(t(language, "pull"))}</button>
          <button type="button" id="token-clear">${escapeHtml(t(language, "removeToken"))}</button>
        </div>
      </fieldset>
      <p id="sync-status" class="status" role="status"></p>
      <button type="button" class="danger" id="erase">${escapeHtml(t(language, "erase"))}</button>
    </form>`;
  dialog.showModal();
}

function syncStatus(message, isError = false) {
  const node = document.getElementById("sync-status");
  if (!node) return;
  node.textContent = message;
  node.dataset.error = isError ? "1" : "0";
}

function download(filename, text) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function exportedText(encrypted) {
  const payload = publicDoc(state.doc);
  if (!encrypted) return JSON.stringify(payload, null, 2);
  const passphrase = document.getElementById("passphrase")?.value || "";
  return JSON.stringify(await encryptJson(payload, passphrase));
}

async function readIncoming(text) {
  if (text.length > 5_000_000) throw new Error("That file is too large.");
  let raw = JSON.parse(text);
  if (isEnvelope(raw)) {
    const passphrase = document.getElementById("passphrase")?.value || "";
    raw = await decryptJson(raw, passphrase);
  }
  return sanitizeDoc(raw, todayKey());
}

async function importBackup(mode) {
  if (!state.importText) throw new Error(t(lang(), "importChoose"));
  const incoming = await readIncoming(state.importText);
  const beforeTasks = structuredClone(state.doc.tasks);
  if (mode === "replace") {
    const theme = state.doc.settings.theme;
    state.doc = replaceDoc(incoming);
    if (!incoming.settings.theme) state.doc.settings.theme = theme;
  } else {
    mergeDocs(state.doc, incoming);
  }
  state.undo.push({ label: "imported", before: beforeTasks, after: structuredClone(state.doc.tasks) });
  state.redo = [];
  applyTheme(state.doc.settings.theme);
  applyLang(state.doc.settings.lang);
  persist();
  paint();
  showToast("imported");
}

function githubForm() {
  const form = document.getElementById("settings-form");
  return {
    owner: form.owner.value.trim(),
    repo: form.repo.value.trim(),
    branch: form.branch.value.trim() || "main",
    path: form.path.value.trim() || "roz-todo.json",
    encrypt: form.encrypt.checked,
    token: form.token.value.trim(),
  };
}

async function tokenFor(form) {
  if (form.token) {
    await saveValue("token", form.token);
    form.token = "";
    const input = document.querySelector("#settings-form [name=token]");
    if (input) {
      input.value = "";
      input.placeholder = t(lang(), "tokenSaved");
    }
  }
  const saved = form.token || await loadValue("token");
  if (!saved) throw new Error(t(lang(), "token"));
  return saved;
}

async function pushGithub() {
  if (!state.online) throw new Error(t(lang(), "offline"));
  const form = githubForm();
  await saveValue("github", { owner: form.owner, repo: form.repo, branch: form.branch, path: form.path, encrypt: form.encrypt });
  const token = await tokenFor(form);
  const payload = publicDoc(state.doc);
  const passphrase = document.getElementById("passphrase").value;
  const content = form.encrypt ? JSON.stringify(await encryptJson(payload, passphrase)) : JSON.stringify(payload, null, 2);
  const remote = await getRepoFile({ ...form, token });
  await putRepoFile({ ...form, token, content, sha: remote.notFound ? undefined : remote.sha, message: "Update Roz tasks" });
  syncStatus(t(lang(), "pushed"));
}

async function pullGithub() {
  if (!state.online) throw new Error(t(lang(), "offline"));
  if (!state.pullArmed) {
    state.pullArmed = true;
    syncStatus(t(lang(), "confirmPull"));
    return;
  }
  state.pullArmed = false;
  const form = githubForm();
  await saveValue("github", { owner: form.owner, repo: form.repo, branch: form.branch, path: form.path, encrypt: form.encrypt });
  const token = await tokenFor(form);
  const remote = await getRepoFile({ ...form, token });
  if (remote.notFound) throw new Error("No file at that path yet.");
  const incoming = await readIncoming(remote.text);
  const before = structuredClone(state.doc.tasks);
  state.doc = replaceDoc(incoming);
  state.undo.push({ label: "pulled", before, after: structuredClone(state.doc.tasks) });
  state.redo = [];
  applyTheme(state.doc.settings.theme);
  applyLang(state.doc.settings.lang);
  persist();
  paint();
  syncStatus(t(lang(), "pulled"));
  showToast("pulled");
}

async function chooseFile() {
  const handle = await window.showSaveFilePicker({
    id: "roz-todo",
    suggestedName: "roz-todo.json",
    types: [{ description: "JSON", accept: { "application/json": [".json"] } }],
  });
  await saveValue("fileHandle", handle);
  syncStatus(t(lang(), "chooseFile"));
  return handle;
}

async function linkedHandle(create) {
  let handle = await loadValue("fileHandle");
  if (!handle && create) handle = await chooseFile();
  if (!handle) throw new Error(t(lang(), "chooseFile"));
  const permission = await handle.requestPermission({ mode: "readwrite" });
  if (permission !== "granted") throw new Error(t(lang(), "fileMissing"));
  return handle;
}

async function saveLinkedFile() {
  const handle = await linkedHandle(true);
  const passphrase = document.getElementById("passphrase")?.value || "";
  const encrypt = document.querySelector("#settings-form [name=encrypt]")?.checked;
  const payload = publicDoc(state.doc);
  const text = encrypt ? JSON.stringify(await encryptJson(payload, passphrase)) : JSON.stringify(payload, null, 2);
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
  syncStatus(t(lang(), "fileSaved"));
}

async function loadLinkedFile() {
  const handle = await linkedHandle(false);
  const file = await handle.getFile();
  const incoming = await readIncoming(await file.text());
  const before = structuredClone(state.doc.tasks);
  state.doc = replaceDoc(incoming);
  state.undo.push({ label: "imported", before, after: structuredClone(state.doc.tasks) });
  applyTheme(state.doc.settings.theme);
  applyLang(state.doc.settings.lang);
  persist();
  paint();
  syncStatus(t(lang(), "fileLoaded"));
}

function checkNotifications() {
  if (!state.doc.settings.notificationsEnabled || !("Notification" in window) || Notification.permission !== "granted") return;
  const today = todayKey();
  const now = new Date();
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem("roz.notified") || "[]"); } catch { seen = []; }
  for (const task of state.doc.tasks) {
    if (!notificationDue(task, today, now, state.doc.settings.notifyLeadMinutes)) continue;
    const key = `${task.id}|${today}|${task.time}`;
    if (seen.includes(key)) continue;
    seen.push(key);
    const options = { body: task.time, tag: key, icon: "icons/icon-192.png" };
    if (navigator.serviceWorker?.ready) {
      navigator.serviceWorker.ready.then((registration) => registration.showNotification(task.title, options)).catch(() => {
        new Notification(task.title, options);
      });
    } else {
      new Notification(task.title, options);
    }
  }
  try { localStorage.setItem("roz.notified", JSON.stringify(seen.slice(-200))); } catch { /* ignore */ }
}

function mount() {
  document.body.innerHTML = `
    <a class="skip" href="#list">${escapeHtml(t(lang(), "skip"))}</a>
    <div class="shell" id="shell">
      <aside class="rail" id="nav"></aside>
      <div class="stage">
        <header class="top">
          <div id="heading"></div>
          <div class="top-actions">
            <label class="search"><span class="visually-hidden" id="search-label"></span><input id="search" type="search" autocomplete="off"></label>
            <button type="button" id="lang-btn"></button>
            <button type="button" id="theme-btn"></button>
            <button type="button" id="settings-btn"></button>
          </div>
        </header>
        <form id="quick-form" autocomplete="off">
          <label class="quick"><span class="visually-hidden" id="quick-label"></span><input id="quick" maxlength="300" aria-describedby="preview"></label>
          <button class="primary" id="quick-add" type="submit"></button>
          <p id="preview" class="preview"></p>
        </form>
        <div id="filters" class="filters"></div>
        <div id="list" tabindex="-1"></div>
      </div>
      <aside id="detail" class="detail" hidden></aside>
    </div>
    <nav id="tabbar" class="tabbar" aria-label="${escapeHtml(t(lang(), "today"))}"></nav>
    <div id="toast" class="toast" role="status" hidden></div>
    <dialog id="help-dialog"></dialog>
    <dialog id="settings-dialog"></dialog>`;

  document.getElementById("quick-form").addEventListener("submit", (event) => {
    event.preventDefault();
    submitQuick();
  });
  document.getElementById("quick").addEventListener("input", updatePreview);
  document.getElementById("search").addEventListener("input", (event) => {
    state.query = event.target.value;
    renderNav();
    renderFilters();
    renderList();
  });
  document.getElementById("theme-btn").addEventListener("click", cycleTheme);
  document.getElementById("lang-btn").addEventListener("click", toggleLang);
  document.getElementById("settings-btn").addEventListener("click", () => { openSettings().catch((error) => showToastText(error.message)); });
  document.body.addEventListener("click", onClick);
  document.body.addEventListener("change", onChange);
  document.addEventListener("keydown", onKey);
  document.addEventListener("pointerdown", onPointerDown);
  document.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerup", onPointerUp);
  document.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("online", () => { state.online = true; paintChrome(); });
  window.addEventListener("offline", () => { state.online = false; paintChrome(); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (state.doc.settings.theme === "system") applyTheme("system");
  });
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.installEvent = event;
    renderNav();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkNotifications(); });
  setInterval(checkNotifications, 30000);
}

function onClick(event) {
  const target = event.target;
  if (target.closest("[data-undo]")) { undo(); return; }
  if (target.closest("[data-close-dialog]")) { target.closest("dialog")?.close(); return; }
  if (target.closest("[data-open-help]")) { openHelp(); return; }
  if (target.closest("#install-btn")) {
    state.installEvent?.prompt();
    state.installEvent = null;
    renderNav();
    return;
  }
  const view = target.closest("[data-view]");
  if (view) { setView(view.dataset.view); return; }
  const project = target.closest("[data-project-filter]");
  if (project) {
    state.project = state.project === project.dataset.projectFilter ? "" : project.dataset.projectFilter;
    paint();
    return;
  }
  const tag = target.closest("[data-tag-filter]");
  if (tag) {
    state.tag = state.tag === tag.dataset.tagFilter ? "" : tag.dataset.tagFilter;
    paint();
    return;
  }
  if (target.closest("[data-clear-filters]")) {
    state.query = "";
    state.tag = "";
    state.project = "";
    state.priority = "";
    paint();
    return;
  }
  const example = target.closest("[data-example]");
  if (example) { addExample(example.dataset.example); return; }
  if (target.closest(".handle")) return;
  const check = target.closest("[data-check]");
  if (check && !check.disabled) {
    const id = check.dataset.check;
    const date = check.dataset.date || null;
    const done = check.dataset.done === "1";
    state.selectedId = id;
    state.selectedDate = check.dataset.date || "";
    commit(done ? "reopened" : "completed", (doc) => {
      if (done) reopenOccurrence(doc, id, date);
      else completeOccurrence(doc, id, date);
    }, { toast: true });
    return;
  }
  const open = target.closest("[data-open]");
  if (open && open.classList.contains("row")) {
    openTask(open.dataset.open, open.dataset.date || "");
    return;
  }
  if (target.closest("[data-close-detail]")) { closeDetail(); renderList(); return; }
  if (target.closest("[data-delete-task]")) {
    const id = state.selectedId;
    commit("deleted", (doc) => deleteTask(doc, id), { toast: true });
    return;
  }
  if (target.closest("#add-sub")) {
    const form = document.getElementById("detail-form");
    const title = form.subdraft.value;
    commit("edited", (doc) => addSubtask(doc, form.dataset.id, title), { detail: true });
    return;
  }
  const removeDate = target.closest("[data-remove-date]");
  if (removeDate) {
    const form = document.getElementById("detail-form");
    const dates = (form.dataset.dates || "").split(",").filter((date) => date && date !== removeDate.dataset.removeDate);
    form.dataset.dates = dates.join(",");
    saveDetail();
    renderDetail();
    return;
  }
  if (target.closest("#add-date")) {
    const form = document.getElementById("detail-form");
    const key = form.customDate.value;
    if (!parseDate(key)) return;
    const dates = new Set((form.dataset.dates || "").split(",").filter(Boolean));
    dates.add(key);
    form.dataset.dates = [...dates].sort().join(",");
    saveDetail();
    renderDetail();
    return;
  }
  const subDel = target.closest("[data-sub-del]");
  if (subDel) {
    const id = document.getElementById("detail-form").dataset.id;
    commit("edited", (doc) => deleteSubtask(doc, id, subDel.dataset.subDel), { detail: true });
    return;
  }
  if (target.closest("#export-json")) {
    exportedText(false).then((text) => download("roz-todo.json", text)).catch((error) => syncStatus(error.message, true));
    return;
  }
  if (target.closest("#export-enc")) {
    exportedText(true).then((text) => download("roz-todo.enc.json", text)).catch((error) => syncStatus(error.message, true));
    return;
  }
  if (target.closest("#import-merge")) { importBackup("merge").catch((error) => syncStatus(error.message, true)); return; }
  if (target.closest("#import-replace")) { importBackup("replace").catch((error) => syncStatus(error.message, true)); return; }
  if (target.closest("#allow-notify")) { allowNotifications().catch((error) => syncStatus(error.message, true)); return; }
  if (target.closest("#gh-push")) { pushGithub().catch((error) => syncStatus(error.message, true)); return; }
  if (target.closest("#gh-pull")) { pullGithub().catch((error) => syncStatus(error.message, true)); return; }
  if (target.closest("#token-clear")) {
    deleteValue("token").then(() => syncStatus(t(lang(), "removeToken"))).catch((error) => syncStatus(error.message, true));
    return;
  }
  if (target.closest("#file-choose")) { chooseFile().catch((error) => { if (error.name !== "AbortError") syncStatus(error.message, true); }); return; }
  if (target.closest("#file-save")) { saveLinkedFile().catch((error) => { if (error.name !== "AbortError") syncStatus(error.message, true); }); return; }
  if (target.closest("#file-load")) { loadLinkedFile().catch((error) => syncStatus(error.message, true)); return; }
  if (target.closest("#erase")) { eraseList(); }
}

function onChange(event) {
  const target = event.target;
  if (target.name === "theme") {
    state.doc.settings.theme = target.value;
    applyTheme(target.value);
    persist();
    paintChrome();
    return;
  }
  if (target.name === "lang") {
    state.doc.settings.lang = target.value === "ur" ? "ur" : "en";
    applyLang(state.doc.settings.lang);
    persist();
    paint();
    return;
  }
  if (target.id === "lead") {
    const lead = Math.min(240, Math.max(0, Number(target.value) || 0));
    state.doc.settings.notifyLeadMinutes = lead;
    persist();
    return;
  }
  if (target.id === "filter-project") { state.project = target.value; renderNav(); renderList(); return; }
  if (target.id === "filter-tag") { state.tag = target.value; renderNav(); renderList(); return; }
  if (target.id === "filter-priority") { state.priority = target.value; renderNav(); renderList(); return; }
  if (target.id === "import-file" && target.files?.[0]) {
    const file = target.files[0];
    file.text().then((text) => {
      state.importText = text;
      state.importName = file.name;
      const node = document.getElementById("import-name");
      if (node) node.textContent = file.name;
    }).catch((error) => syncStatus(error.message, true));
    return;
  }
  if (target.dataset.sub) {
    const id = document.getElementById("detail-form")?.dataset.id;
    commit("edited", (doc) => toggleSubtask(doc, id, target.dataset.sub), { detail: true });
    return;
  }
  const form = target.closest("#detail-form");
  if (!form) return;
  if (target.name === "kind") form.dataset.kind = target.value;
  if (target.name === "end") form.dataset.end = target.value;
  if (target.name === "mode") form.dataset.mode = target.value;
  saveDetail();
}

async function allowNotifications() {
  if (!("Notification" in window)) throw new Error(t(lang(), "notifyUnsupported"));
  const result = await Notification.requestPermission();
  state.doc.settings.notificationsEnabled = result === "granted";
  persist();
  if (result !== "granted") throw new Error(t(lang(), "notifyBlocked"));
  syncStatus(t(lang(), "allowNotify"));
  checkNotifications();
}

function eraseList() {
  const button = document.getElementById("erase");
  if (!state.eraseArmed) {
    state.eraseArmed = true;
    if (button) button.textContent = t(lang(), "confirmErase");
    return;
  }
  state.eraseArmed = false;
  const settings = { ...state.doc.settings };
  commit("erased", (doc) => {
    doc.tasks = [];
    doc.settings = settings;
  }, { toast: true });
  closeDetail();
}

function onPointerDown(event) {
  const handle = event.target.closest?.(".handle");
  if (!handle || event.button !== 0) return;
  const row = handle.closest(".row");
  if (!row) return;
  event.preventDefault();
  state.drag = {
    pointerId: event.pointerId,
    id: row.dataset.id,
    group: row.dataset.group,
    y: event.clientY,
    row,
    active: false,
    overId: null,
  };
  handle.setPointerCapture(event.pointerId);
}

function onPointerMove(event) {
  const drag = state.drag;
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (!drag.active && Math.abs(event.clientY - drag.y) < 8) return;
  drag.active = true;
  drag.row.classList.add("is-dragging");
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  const over = hit?.closest?.(".row");
  document.querySelectorAll(".drop-before").forEach((node) => node.classList.remove("drop-before"));
  if (over && over.dataset.group === drag.group && over !== drag.row) {
    over.classList.add("drop-before");
    drag.overId = over.dataset.id;
  } else {
    drag.overId = null;
  }
}

function onPointerUp(event) {
  const drag = state.drag;
  if (!drag || (event.pointerId != null && event.pointerId !== drag.pointerId)) return;
  state.drag = null;
  drag.row.classList.remove("is-dragging");
  document.querySelectorAll(".drop-before").forEach((node) => node.classList.remove("drop-before"));
  if (!drag.active || !drag.overId) return;
  const ids = rowsInGroup(drag.group).map((row) => row.dataset.id);
  commit("moved", (doc) => reorderVisible(doc, ids, drag.id, drag.overId));
}

async function start() {
  try { state.view = sessionStorage.getItem("roz.view") || "today"; } catch { /* ignore */ }
  if (!VIEWS.includes(state.view)) state.view = "today";
  try {
    const saved = await loadValue("doc");
    state.doc = saved ? sanitizeDoc(saved, todayKey()) : blankDoc();
  } catch {
    state.doc = blankDoc();
    state.memoryOnly = true;
  }
  applyTheme(state.doc.settings.theme || "system");
  applyLang(state.doc.settings.lang || "en");
  mount();
  paint();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  checkNotifications();
}

start();
