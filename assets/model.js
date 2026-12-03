/**
 * The list document: tasks, views, completion, and reorder.
 * Views receive an explicit "today" so tests do not depend on the clock.
 */

import { addDaysKey, isTimeKey, parseDate } from "./dates.js";
import { nextOnOrAfter, normalizeRule, occurrencesBetween } from "./recurrence.js";
import { streakCount } from "./streaks.js";

export const VIEWS = ["today", "upcoming", "daily", "weekly", "monthly", "all", "done"];
export const OVERDUE_WINDOW_DAYS = 14;
export const UPCOMING_DAYS = 30;

export function blankDoc() {
  return {
    format: "roz-todo",
    version: 1,
    updatedAt: new Date().toISOString(),
    tasks: [],
    settings: {
      theme: "system",
      lang: "en",
      notifyLeadMinutes: 10,
      notificationsEnabled: false,
    },
  };
}

export function uid() {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef?.randomUUID) return cryptoRef.randomUUID();
  const bytes = cryptoRef.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function clip(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function clipNotes(value) {
  return String(value || "").replace(/\r\n/g, "\n").slice(0, 5000);
}

function cleanTags(value) {
  const source = Array.isArray(value) ? value : String(value || "").split(",");
  const tags = [];
  for (const item of source) {
    const tag = String(item || "").trim().replace(/^#/, "").toLowerCase().slice(0, 40);
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= 20) break;
  }
  return tags;
}

function touch(doc, task) {
  const now = new Date().toISOString();
  if (task) task.updatedAt = now;
  doc.updatedAt = now;
}

export function sanitizeDoc(raw, today) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("This file is not a Roz list.");
  if (raw.format !== "roz-todo") throw new Error("This file is not a Roz list.");
  if (raw.version !== 1) throw new Error("This file was written by a newer Roz.");
  const doc = blankDoc();
  doc.updatedAt = typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString();
  const settings = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
  if (["light", "dark", "system"].includes(settings.theme)) doc.settings.theme = settings.theme;
  if (settings.lang === "ur") doc.settings.lang = "ur";
  const lead = Math.floor(Number(settings.notifyLeadMinutes));
  if (Number.isFinite(lead)) doc.settings.notifyLeadMinutes = Math.min(240, Math.max(0, lead));
  doc.settings.notificationsEnabled = Boolean(settings.notificationsEnabled);
  const seen = new Set();
  doc.tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).slice(0, 5000)
    .map((task, index) => sanitizeTask(task, index, seen, today))
    .filter(Boolean);
  return doc;
}

function sanitizeTask(task, index, seen, today) {
  if (!task || typeof task !== "object") return null;
  const title = clip(task.title, 300);
  if (!title) return null;
  let id = typeof task.id === "string" && /^[A-Za-z0-9-]{8,80}$/.test(task.id) ? task.id : uid();
  if (seen.has(id)) id = uid();
  seen.add(id);
  const completed = {};
  if (task.completed && typeof task.completed === "object" && !Array.isArray(task.completed)) {
    for (const [key, value] of Object.entries(task.completed)) {
      if (parseDate(key) && typeof value === "string" && value.length < 40) completed[key] = value;
    }
  }
  const subtasks = (Array.isArray(task.subtasks) ? task.subtasks : []).slice(0, 50).map((item) => {
    if (!item || typeof item !== "object") return null;
    const text = clip(item.title, 200);
    if (!text) return null;
    let subId = typeof item.id === "string" && /^[A-Za-z0-9-]{8,80}$/.test(item.id) ? item.id : uid();
    return { id: subId, title: text, done: Boolean(item.done) };
  }).filter(Boolean);
  const due = parseDate(task.due) ? task.due : null;
  const recurrence = task.recurrence ? normalizeRule(task.recurrence) : null;
  return {
    id,
    title,
    notes: clipNotes(task.notes),
    priority: [0, 1, 2, 3].includes(Number(task.priority)) ? Number(task.priority) : 0,
    tags: cleanTags(task.tags),
    project: clip(task.project, 80),
    due: recurrence ? null : due,
    time: isTimeKey(task.time) ? task.time : null,
    anchor: parseDate(task.anchor) ? task.anchor : (due || today),
    recurrence,
    completedAt: typeof task.completedAt === "string" ? task.completedAt : null,
    completed,
    subtasks,
    order: Number.isFinite(Number(task.order)) ? Number(task.order) : (index + 1) * 1024,
    createdAt: typeof task.createdAt === "string" ? task.createdAt : new Date().toISOString(),
    updatedAt: typeof task.updatedAt === "string" ? task.updatedAt : new Date().toISOString(),
  };
}

export function publicDoc(doc) {
  return {
    format: "roz-todo",
    version: 1,
    exportedAt: new Date().toISOString(),
    updatedAt: doc.updatedAt,
    settings: { ...doc.settings },
    tasks: doc.tasks,
  };
}

export function addTask(doc, fields, today) {
  const title = clip(fields.title, 300);
  if (!title) throw new Error("A task needs a name.");
  const recurrence = fields.recurrence ? normalizeRule(fields.recurrence) : null;
  const due = parseDate(fields.due) ? fields.due : null;
  const anchor = parseDate(fields.anchor) ? fields.anchor : (due || today);
  const order = doc.tasks.length ? Math.min(...doc.tasks.map((task) => task.order)) - 1024 : 1024;
  const now = new Date().toISOString();
  const task = {
    id: uid(),
    title,
    notes: clipNotes(fields.notes),
    priority: [0, 1, 2, 3].includes(Number(fields.priority)) ? Number(fields.priority) : 0,
    tags: cleanTags(fields.tags),
    project: clip(fields.project, 80),
    due: recurrence ? null : due,
    time: isTimeKey(fields.time) ? fields.time : null,
    anchor,
    recurrence,
    completedAt: null,
    completed: {},
    subtasks: [],
    order,
    createdAt: now,
    updatedAt: now,
  };
  doc.tasks.push(task);
  doc.updatedAt = now;
  return task;
}

export function updateTask(doc, id, fields) {
  const task = doc.tasks.find((item) => item.id === id);
  if (!task) return null;
  if (fields.title != null) {
    const title = clip(fields.title, 300);
    if (title) task.title = title;
  }
  if (fields.notes != null) task.notes = clipNotes(fields.notes);
  if (fields.priority != null && [0, 1, 2, 3].includes(Number(fields.priority))) task.priority = Number(fields.priority);
  if (fields.tags != null) task.tags = cleanTags(fields.tags);
  if (fields.project != null) task.project = clip(fields.project, 80);
  if (fields.time != null) task.time = isTimeKey(fields.time) ? fields.time : null;
  if ("recurrence" in fields) task.recurrence = fields.recurrence ? normalizeRule(fields.recurrence) : null;
  if (fields.anchor && parseDate(fields.anchor)) task.anchor = fields.anchor;
  if ("due" in fields) task.due = !task.recurrence && parseDate(fields.due) ? fields.due : null;
  touch(doc, task);
  return task;
}

export function deleteTask(doc, id) {
  const before = doc.tasks.length;
  doc.tasks = doc.tasks.filter((task) => task.id !== id);
  if (doc.tasks.length !== before) touch(doc);
}

export function addSubtask(doc, id, title) {
  const task = doc.tasks.find((item) => item.id === id);
  const text = clip(title, 200);
  if (!task || !text || task.subtasks.length >= 50) return null;
  const subtask = { id: uid(), title: text, done: false };
  task.subtasks.push(subtask);
  touch(doc, task);
  return subtask;
}

export function toggleSubtask(doc, id, subId) {
  const task = doc.tasks.find((item) => item.id === id);
  const subtask = task?.subtasks.find((item) => item.id === subId);
  if (!subtask) return;
  subtask.done = !subtask.done;
  touch(doc, task);
}

export function deleteSubtask(doc, id, subId) {
  const task = doc.tasks.find((item) => item.id === id);
  if (!task) return;
  task.subtasks = task.subtasks.filter((item) => item.id !== subId);
  touch(doc, task);
}

export function completeOccurrence(doc, id, date, now = new Date().toISOString()) {
  const task = doc.tasks.find((item) => item.id === id);
  if (!task) return;
  if (task.recurrence) {
    if (parseDate(date)) task.completed[date] = now;
  } else {
    task.completedAt = now;
  }
  touch(doc, task);
}

export function reopenOccurrence(doc, id, date) {
  const task = doc.tasks.find((item) => item.id === id);
  if (!task) return;
  if (task.recurrence) {
    if (date) delete task.completed[date];
  } else {
    task.completedAt = null;
  }
  touch(doc, task);
}

export function nextOpenDate(task, today) {
  if (!task.recurrence) return task.completedAt ? null : task.due;
  const windowStart = addDaysKey(today, -OVERDUE_WINDOW_DAYS);
  let cursor = task.anchor > windowStart ? task.anchor : windowStart;
  for (let guard = 0; guard < 800; guard += 1) {
    const date = nextOnOrAfter(task.recurrence, task.anchor, cursor);
    if (!date) return null;
    if (!task.completed?.[date]) return date;
    const step = addDaysKey(date, 1);
    if (step <= date) return null;
    cursor = step;
    if (date > addDaysKey(today, 3660)) return null;
  }
  return null;
}

function matches(task, filters) {
  if (!filters) return true;
  if (filters.project && task.project !== filters.project) return false;
  if (filters.tag && !task.tags.includes(filters.tag)) return false;
  if (filters.priority !== "" && filters.priority != null && Number(filters.priority) !== task.priority) return false;
  const query = String(filters.query || "").trim().toLowerCase();
  if (!query) return true;
  const haystack = [
    task.title,
    task.notes,
    task.project,
    ...task.tags,
    ...task.subtasks.map((item) => item.title),
  ].join("\n").toLowerCase();
  return haystack.includes(query);
}

function byOrder(a, b) {
  return a.task.order - b.task.order || a.task.title.localeCompare(b.task.title);
}

function makeRow(task, date, section, today) {
  return {
    task,
    date: date || null,
    section,
    streak: streakCount(task, today),
    done: false,
    subtotal: task.subtasks.length,
    subdone: task.subtasks.filter((item) => item.done).length,
  };
}

function todayRows(tasks, today) {
  const rows = [];
  for (const task of tasks) {
    if (!task.recurrence) {
      if (task.completedAt) continue;
      if (!task.due) rows.push(makeRow(task, null, "anytime", today));
      else if (task.due < today) rows.push(makeRow(task, task.due, "overdue", today));
      else if (task.due === today) rows.push(makeRow(task, task.due, "today", today));
      continue;
    }
    const date = nextOpenDate(task, today);
    if (!date) continue;
    if (date < today) rows.push(makeRow(task, date, "overdue", today));
    else if (date === today) rows.push(makeRow(task, date, "today", today));
  }
  const rank = { overdue: 0, today: 1, anytime: 2 };
  return rows.sort((a, b) => rank[a.section] - rank[b.section] || byOrder(a, b));
}

function upcomingRows(tasks, today) {
  const start = addDaysKey(today, 1);
  const end = addDaysKey(today, UPCOMING_DAYS);
  const rows = [];
  for (const task of tasks) {
    if (!task.recurrence) {
      if (!task.completedAt && task.due && task.due >= start && task.due <= end) {
        rows.push(makeRow(task, task.due, task.due, today));
      }
      continue;
    }
    for (const date of occurrencesBetween(task.recurrence, task.anchor, start, end)) {
      if (!task.completed?.[date]) rows.push(makeRow(task, date, date, today));
    }
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || byOrder(a, b));
}

function scheduleRows(tasks, today, view) {
  const kinds = view === "daily" ? ["daily", "everyN"] : view === "weekly" ? ["weekly"] : ["monthly", "yearly"];
  return tasks
    .filter((task) => task.recurrence && kinds.includes(task.recurrence.kind))
    .map((task) => makeRow(task, nextOpenDate(task, today), "tasks", today))
    .sort(byOrder);
}

function allRows(tasks, today) {
  const rows = [];
  for (const task of tasks) {
    if (!task.recurrence) {
      if (!task.completedAt) rows.push(makeRow(task, task.due, task.due && task.due < today ? "overdue" : "tasks", today));
      continue;
    }
    rows.push(makeRow(task, nextOpenDate(task, today), "tasks", today));
  }
  return rows.sort((a, b) => {
    const section = (a.section === "overdue" ? 0 : 1) - (b.section === "overdue" ? 0 : 1);
    return section || byOrder(a, b);
  });
}

function doneRows(tasks, today) {
  const cutoff = addDaysKey(today, -90);
  const rows = [];
  for (const task of tasks) {
    if (!task.recurrence && task.completedAt) {
      rows.push({ ...makeRow(task, task.due, "done", today), done: true, when: task.completedAt });
    }
    if (task.recurrence) {
      for (const [date, when] of Object.entries(task.completed || {})) {
        if (date >= cutoff) rows.push({ ...makeRow(task, date, "done", today), done: true, when });
      }
    }
  }
  return rows.sort((a, b) => String(b.when).localeCompare(String(a.when)));
}

export function buildRows(doc, view, today, filters) {
  const tasks = doc.tasks.filter((task) => matches(task, filters));
  if (view === "today") return todayRows(tasks, today);
  if (view === "upcoming") return upcomingRows(tasks, today);
  if (view === "done") return doneRows(tasks, today);
  if (view === "all") return allRows(tasks, today);
  if (view === "daily" || view === "weekly" || view === "monthly") return scheduleRows(tasks, today, view);
  return [];
}

export function reorderVisible(doc, visibleIds, id, beforeId) {
  if (!visibleIds.includes(id)) return;
  const nextIds = visibleIds.filter((item) => item !== id);
  const index = beforeId == null ? nextIds.length : nextIds.indexOf(beforeId);
  if (beforeId != null && index < 0) return;
  nextIds.splice(index, 0, id);
  const visible = new Set(visibleIds);
  const ordered = doc.tasks.slice().sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  const queue = nextIds.map((itemId) => ordered.find((task) => task.id === itemId));
  const full = ordered.map((task) => (visible.has(task.id) ? queue.shift() : task));
  full.forEach((task, position) => {
    task.order = (position + 1) * 1024;
  });
  doc.tasks = full;
  touch(doc);
}

export function mergeDocs(local, incoming) {
  const map = new Map(local.tasks.map((task) => [task.id, task]));
  for (const task of incoming.tasks) {
    const previous = map.get(task.id);
    if (!previous || String(task.updatedAt) >= String(previous.updatedAt)) map.set(task.id, task);
  }
  local.tasks = [...map.values()];
  if (String(incoming.updatedAt) > String(local.updatedAt)) {
    local.settings = { ...local.settings, ...incoming.settings };
  }
  touch(local);
  return local;
}

export function replaceDoc(incoming) {
  const doc = blankDoc();
  doc.updatedAt = incoming.updatedAt;
  doc.settings = { ...doc.settings, ...incoming.settings };
  doc.tasks = incoming.tasks;
  touch(doc);
  return doc;
}

export function projectsOf(doc) {
  const names = [];
  for (const task of doc.tasks) {
    if (task.project && !names.includes(task.project)) names.push(task.project);
  }
  return names.sort((a, b) => a.localeCompare(b));
}

export function tagsOf(doc) {
  const names = [];
  for (const task of doc.tasks) {
    for (const tag of task.tags) {
      if (!names.includes(tag)) names.push(tag);
    }
  }
  return names.sort((a, b) => a.localeCompare(b));
}
