/**
 * Bookmark records, search, duplicate merge, and last-writer-wins sync.
 * This file has no DOM and no network calls so Node can test it directly.
 */

export const APP_VERSION = "1.0.0";
export const FORMAT = "devistic-bookmarks";
export const FORMAT_VERSION = 1;

export class UrlError extends Error {
  constructor(message) {
    super(message);
    this.name = "UrlError";
  }
}

export function nowIso() {
  return new Date().toISOString();
}

export function newId() {
  return crypto.randomUUID();
}

export function emptyLibrary() {
  return { format: FORMAT, version: FORMAT_VERSION, items: [], conflicts: [] };
}

export function defaultSettings() {
  return {
    github: { token: "", owner: "", repo: "", path: "bookmarks.json", branch: "main" },
    drive: {
      clientId: "",
      clientSecret: "",
      refreshToken: "",
      accessToken: "",
      expiresAt: 0,
      fileId: "",
    },
    encryptionEnabled: false,
    rememberPassphrase: false,
    fetchIcons: true,
    allowPlainUpload: false,
    sort: "updated",
  };
}

export function withDefaults(settings) {
  const base = defaultSettings();
  const incoming = settings && typeof settings === "object" ? settings : {};
  return {
    ...base,
    ...incoming,
    github: { ...base.github, ...(incoming.github || {}) },
    drive: { ...base.drive, ...(incoming.drive || {}) },
  };
}

function asIso(value, fallback) {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const time = Date.parse(value);
  if (Number.isNaN(time)) return fallback;
  return new Date(time).toISOString();
}

function asBool(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") return /^(1|true|yes)$/i.test(value.trim());
  return false;
}

export function cleanName(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 300);
}

export function cleanDescription(value) {
  return String(value || "").replace(/\r\n/g, "\n").trim().slice(0, 4000);
}

export function cleanFolder(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function normalizeTags(tags) {
  const list = Array.isArray(tags) ? tags : String(tags || "").split(/[,;]/);
  const seen = new Set();
  const out = [];
  for (const tag of list) {
    const cleaned = String(tag).trim().replace(/\s+/g, " ").slice(0, 40);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out.slice(0, 30);
}

function parseHttpUrl(raw) {
  if (typeof raw !== "string") throw new UrlError("A URL is required.");
  const trimmed = raw.trim();
  if (!trimmed) throw new UrlError("A URL is required.");
  if (trimmed.length > 2000) throw new UrlError("That URL is too long.");
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    throw new UrlError("That URL could not be read.");
  }
  if (url.username || url.password) {
    throw new UrlError("Remove the username and password from the URL before saving.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UrlError("Only http and https links can be saved.");
  }
  url.hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if ((url.protocol === "https:" && url.port === "443") || (url.protocol === "http:" && url.port === "80")) {
    url.port = "";
  }
  return url;
}

/** Canonical href stored on the bookmark. Query order and hash are kept. */
export function normalizeUrl(raw) {
  return parseHttpUrl(raw).href;
}

/** Comparison key: trailing slash and query order do not create a second bookmark. */
export function duplicateKey(raw) {
  const url = parseHttpUrl(raw);
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  const entries = [...url.searchParams.entries()].sort((a, b) => {
    if (a[0] === b[0]) return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0;
    return a[0] < b[0] ? -1 : 1;
  });
  url.search = "";
  for (const [key, value] of entries) url.searchParams.append(key, value);
  return url.href;
}

export function hostLabel(raw) {
  try {
    return new URL(normalizeUrl(raw)).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function createItem(input, timestamp = nowIso()) {
  const source = input && typeof input === "object" ? input : {};
  const url = normalizeUrl(source.url);
  const createdAt = asIso(source.createdAt, timestamp);
  const updatedAt = asIso(source.updatedAt, createdAt);
  const id = typeof source.id === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(source.id) ? source.id : newId();
  return {
    id,
    name: cleanName(source.name) || hostLabel(url),
    url,
    description: cleanDescription(source.description),
    tags: normalizeTags(source.tags),
    folder: cleanFolder(source.folder),
    favourite: asBool(source.favourite),
    createdAt,
    updatedAt,
    deletedAt: source.deletedAt ? asIso(source.deletedAt, null) : null,
  };
}

export function cloneItem(item) {
  return {
    id: String(item.id),
    name: String(item.name || ""),
    url: String(item.url || ""),
    description: String(item.description || ""),
    tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
    folder: String(item.folder || ""),
    favourite: Boolean(item.favourite),
    createdAt: item.createdAt || item.updatedAt || nowIso(),
    updatedAt: item.updatedAt || item.createdAt || nowIso(),
    deletedAt: item.deletedAt || null,
  };
}

export function visibleKey(item) {
  return JSON.stringify({
    name: item.name || "",
    url: item.url || "",
    description: item.description || "",
    tags: item.tags || [],
    folder: item.folder || "",
    favourite: Boolean(item.favourite),
    deletedAt: item.deletedAt || null,
  });
}

function hashText(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function conflictRecord(snapshot, itemId, reason, recordedAt, winnerUpdatedAt) {
  const copy = cloneItem(snapshot);
  const id = `c-${itemId}-${reason}-${copy.updatedAt || "none"}-${hashText(visibleKey(copy))}`;
  return {
    id,
    itemId: String(itemId),
    snapshot: copy,
    reason,
    winnerUpdatedAt: winnerUpdatedAt || recordedAt,
    recordedAt,
    discardedAt: null,
  };
}

function dedupeConflictList(list) {
  const map = new Map();
  for (const conflict of list) {
    if (!conflict || !conflict.id) continue;
    const existing = map.get(conflict.id);
    if (!existing) {
      map.set(conflict.id, conflict);
      continue;
    }
    if (conflict.discardedAt && !existing.discardedAt) map.set(conflict.id, conflict);
    else if (conflict.discardedAt && existing.discardedAt && conflict.discardedAt > existing.discardedAt) {
      map.set(conflict.id, conflict);
    }
  }
  return [...map.values()];
}

function pushConflict(list, record) {
  if (!record) return list;
  if (list.some((conflict) => conflict.id === record.id)) return list;
  list.push(record);
  return list;
}

export function compareUpdated(a, b) {
  const left = Date.parse(a || "");
  const right = Date.parse(b || "");
  const aTime = Number.isNaN(left) ? 0 : left;
  const bTime = Number.isNaN(right) ? 0 : right;
  if (aTime === bTime) return 0;
  return aTime > bTime ? 1 : -1;
}

function isSafeItem(item) {
  try {
    normalizeUrl(item.url);
    return Boolean(item.id);
  } catch {
    return false;
  }
}

export function findDuplicate(items, url, exceptId) {
  let key;
  try {
    key = duplicateKey(url);
  } catch {
    return null;
  }
  return items.find((item) => {
    if (item.id === exceptId || item.deletedAt) return false;
    try {
      return duplicateKey(item.url) === key;
    } catch {
      return false;
    }
  }) || null;
}

function preferName(a, b) {
  const left = (a || "").trim();
  const right = (b || "").trim();
  if (!left) return right;
  if (!right) return left;
  return left.length >= right.length ? left : right;
}

function mergeDescription(a, b) {
  const left = (a || "").trim();
  const right = (b || "").trim();
  if (!left) return right;
  if (!right) return left;
  if (left.includes(right)) return left;
  if (right.includes(left)) return right;
  return `${left}\n\n${right}`;
}

export function mergePair(primary, secondary, timestamp = nowIso()) {
  const createdCandidates = [primary.createdAt, secondary.createdAt].filter(Boolean).sort();
  return {
    id: primary.id,
    name: preferName(primary.name, secondary.name),
    url: primary.url,
    description: mergeDescription(primary.description, secondary.description),
    tags: normalizeTags([...(primary.tags || []), ...(secondary.tags || [])]),
    folder: primary.folder || secondary.folder || "",
    favourite: Boolean(primary.favourite || secondary.favourite),
    createdAt: createdCandidates[0] || timestamp,
    updatedAt: timestamp,
    deletedAt: null,
  };
}

function upsertItem(items, item) {
  const index = items.findIndex((candidate) => candidate.id === item.id);
  if (index === -1) return items.concat(item);
  const copy = items.slice();
  copy[index] = item;
  return copy;
}

export function tombstone(item, timestamp = nowIso()) {
  return { ...cloneItem(item), deletedAt: timestamp, updatedAt: timestamp };
}

export function saveItem(library, item, options = {}) {
  const timestamp = options.timestamp || nowIso();
  const forceDuplicate = Boolean(options.forceDuplicate);
  const stored = { ...item, updatedAt: timestamp, deletedAt: null };
  const previous = library.items.find((candidate) => candidate.id === stored.id);
  if (previous && !previous.deletedAt && visibleKey(previous) === visibleKey(stored)) {
    return { status: "unchanged", library };
  }
  const active = findDuplicate(library.items, stored.url, stored.id);
  if (active && !forceDuplicate) {
    return { status: "duplicate", library, duplicate: active, item: stored };
  }
  if (active && forceDuplicate) {
    return {
      status: "saved",
      library: { ...library, items: upsertItem(library.items, stored) },
    };
  }
  const tomb = library.items.find((candidate) => {
    if (candidate.id === stored.id || !candidate.deletedAt) return false;
    try {
      return duplicateKey(candidate.url) === duplicateKey(stored.url);
    } catch {
      return false;
    }
  });
  if (tomb && !library.items.some((candidate) => candidate.id === stored.id)) {
    const merged = mergePair({ ...tomb, deletedAt: null }, stored, timestamp);
    merged.id = tomb.id;
    merged.deletedAt = null;
    const conflicts = library.conflicts.slice();
    pushConflict(conflicts, conflictRecord(tomb, tomb.id, "restored", timestamp, merged.updatedAt));
    return {
      status: "saved",
      library: { ...library, items: upsertItem(library.items, merged), conflicts },
    };
  }
  return {
    status: "saved",
    library: { ...library, items: upsertItem(library.items, stored) },
  };
}

export function mergeSavedDuplicate(library, existing, item, timestamp = nowIso()) {
  const merged = mergePair(existing, item, timestamp);
  merged.id = existing.id;
  merged.deletedAt = null;
  const needsTombstone = Boolean(
    item.id && item.id !== existing.id && library.items.some((candidate) => candidate.id === item.id && !candidate.deletedAt),
  );
  if (visibleKey(existing) === visibleKey(merged) && !needsTombstone) return library;
  let items = upsertItem(library.items, merged);
  const conflicts = library.conflicts.slice();
  if (visibleKey(existing) !== visibleKey(merged)) {
    pushConflict(conflicts, conflictRecord(existing, existing.id, "merged-duplicate", timestamp, merged.updatedAt));
  }
  if (visibleKey(item) !== visibleKey(merged) && visibleKey(item) !== visibleKey(existing)) {
    pushConflict(conflicts, conflictRecord(item, existing.id, "merged-duplicate", timestamp, merged.updatedAt));
  }
  if (item.id && item.id !== existing.id) {
    const other = items.find((candidate) => candidate.id === item.id);
    if (other && !other.deletedAt) items = upsertItem(items, tombstone(other, timestamp));
    if (visibleKey(item) !== visibleKey(merged)) {
      pushConflict(conflicts, conflictRecord(item, existing.id, "merged-duplicate", timestamp, merged.updatedAt));
    }
  }
  return { ...library, items, conflicts };
}

export function importItems(library, incoming, timestamp = nowIso()) {
  let next = library;
  let added = 0;
  let merged = 0;
  let skipped = 0;
  for (const raw of incoming || []) {
    let item;
    try {
      item = createItem(raw, timestamp);
    } catch {
      skipped += 1;
      continue;
    }
    const active = findDuplicate(next.items, item.url, item.id);
    if (active) {
      const mergedLibrary = mergeSavedDuplicate(next, active, item, timestamp);
      if (mergedLibrary !== next) merged += 1;
      next = mergedLibrary;
      continue;
    }
    const existed = next.items.some((candidate) => candidate.id === item.id);
    const placed = saveItem(next, item, { timestamp });
    if (placed.status === "unchanged") continue;
    if (placed.status === "saved") {
      if (existed) merged += 1;
      else added += 1;
      next = placed.library;
    }
  }
  return { library: next, added, merged, skipped };
}

export function deleteItems(library, ids, timestamp = nowIso()) {
  const selected = new Set(ids);
  return {
    ...library,
    items: library.items.map((item) => (selected.has(item.id) && !item.deletedAt ? tombstone(item, timestamp) : item)),
  };
}

export function moveItems(library, ids, folder, timestamp = nowIso()) {
  const selected = new Set(ids);
  const cleaned = cleanFolder(folder);
  return {
    ...library,
    items: library.items.map((item) => (
      selected.has(item.id) && !item.deletedAt ? { ...item, folder: cleaned, updatedAt: timestamp } : item
    )),
  };
}

export function setFavourite(library, id, favourite, timestamp = nowIso()) {
  return {
    ...library,
    items: library.items.map((item) => (
      item.id === id ? { ...item, favourite: Boolean(favourite), updatedAt: timestamp } : item
    )),
  };
}

export function restoreDeleted(library, id, timestamp = nowIso()) {
  return {
    ...library,
    items: library.items.map((item) => (
      item.id === id ? { ...item, deletedAt: null, updatedAt: timestamp } : item
    )),
  };
}

export function discardConflict(library, conflictId, timestamp = nowIso()) {
  return {
    ...library,
    conflicts: library.conflicts.map((conflict) => (
      conflict.id === conflictId ? { ...conflict, discardedAt: timestamp } : conflict
    )),
  };
}

export function restoreConflict(library, conflictId, timestamp = nowIso()) {
  const conflict = library.conflicts.find((candidate) => candidate.id === conflictId);
  if (!conflict || conflict.discardedAt) return library;
  const revived = createItem({ ...conflict.snapshot, deletedAt: null, updatedAt: timestamp }, timestamp);
  revived.updatedAt = timestamp;
  revived.deletedAt = null;
  const current = library.items.find((item) => item.id === revived.id);
  let conflicts = library.conflicts.map((candidate) => (
    candidate.id === conflictId ? { ...candidate, discardedAt: timestamp } : candidate
  ));
  if (current && visibleKey(current) !== visibleKey(revived)) {
    conflicts = conflicts.slice();
    pushConflict(conflicts, conflictRecord(current, current.id, "before-restore", timestamp, timestamp));
  }
  return { ...library, items: upsertItem(library.items, revived), conflicts };
}

function considerItem(map, conflicts, item) {
  if (!item || !item.id) return;
  const incoming = cloneItem(item);
  const existing = map.get(incoming.id);
  if (!existing) {
    if (isSafeItem(incoming)) map.set(incoming.id, incoming);
    else pushConflict(conflicts, conflictRecord(incoming, incoming.id, "rejected-url", nowIso(), incoming.updatedAt));
    return;
  }
  const compared = compareUpdated(incoming.updatedAt, existing.updatedAt);
  let winner;
  let loser;
  if (compared > 0) {
    winner = incoming;
    loser = existing;
  } else if (compared < 0) {
    winner = existing;
    loser = incoming;
  } else if (visibleKey(incoming) === visibleKey(existing)) {
    return;
  } else if (visibleKey(incoming) > visibleKey(existing)) {
    winner = incoming;
    loser = existing;
  } else {
    winner = existing;
    loser = incoming;
  }
  if (!isSafeItem(winner) && isSafeItem(loser)) {
    const unsafe = winner;
    winner = loser;
    loser = unsafe;
  }
  if (visibleKey(winner) !== visibleKey(loser)) {
    pushConflict(conflicts, conflictRecord(loser, winner.id, loser.deletedAt && !winner.deletedAt ? "delete-kept-aside" : "older-write", nowIso(), winner.updatedAt));
  }
  if (isSafeItem(winner)) map.set(winner.id, winner);
  else pushConflict(conflicts, conflictRecord(winner, winner.id, "rejected-url", nowIso(), winner.updatedAt));
}

export function mergeLibraries(local, remote) {
  const map = new Map();
  const fresh = [];
  for (const item of (local && local.items) || []) considerItem(map, fresh, item);
  for (const item of (remote && remote.items) || []) considerItem(map, fresh, item);
  const conflicts = dedupeConflictList([
    ...((local && local.conflicts) || []),
    ...((remote && remote.conflicts) || []),
    ...fresh,
  ]);
  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    items: [...map.values()],
    conflicts,
  };
}

function normalizeConflict(conflict) {
  if (!conflict || typeof conflict !== "object" || !conflict.id || !conflict.snapshot) return null;
  try {
    const snapshot = cloneItem(conflict.snapshot);
    return {
      id: String(conflict.id).slice(0, 160),
      itemId: String(conflict.itemId || snapshot.id),
      snapshot,
      reason: String(conflict.reason || "older-write").slice(0, 40),
      winnerUpdatedAt: conflict.winnerUpdatedAt || snapshot.updatedAt,
      recordedAt: conflict.recordedAt || snapshot.updatedAt,
      discardedAt: conflict.discardedAt || null,
    };
  } catch {
    return null;
  }
}

export function libraryFromObject(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("That file is not a Devistic Bookmarks library.");
  }
  if (data.format === "devistic-bookmarks-encrypted") {
    const error = new Error("This file is encrypted. Unlock it with the passphrase. Nothing was changed.");
    error.code = "ENCRYPTED";
    throw error;
  }
  if (typeof data.version === "number" && data.version > FORMAT_VERSION) {
    throw new Error("This file uses a newer format. Update the app before opening it. Nothing was changed.");
  }
  const items = [];
  const quarantined = [];
  const rows = Array.isArray(data.items) ? data.items : Array.isArray(data.bookmarks) ? data.bookmarks : null;
  if (!rows) throw new Error("That file does not contain a list of bookmarks.");
  for (const raw of rows) {
    try {
      items.push(createItem(raw));
    } catch {
      if (raw && typeof raw === "object" && raw.id) {
        quarantined.push(conflictRecord({
          id: String(raw.id),
          name: String(raw.name || ""),
          url: String(raw.url || ""),
          description: String(raw.description || ""),
          tags: Array.isArray(raw.tags) ? raw.tags : [],
          folder: String(raw.folder || ""),
          favourite: Boolean(raw.favourite),
          createdAt: raw.createdAt || nowIso(),
          updatedAt: raw.updatedAt || raw.createdAt || nowIso(),
          deletedAt: raw.deletedAt || null,
        }, String(raw.id), "rejected-url", nowIso(), raw.updatedAt || nowIso()));
      }
    }
  }
  const conflicts = [];
  for (const conflict of Array.isArray(data.conflicts) ? data.conflicts : []) {
    const normalized = normalizeConflict(conflict);
    if (normalized) conflicts.push(normalized);
  }
  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    items,
    conflicts: dedupeConflictList([...conflicts, ...quarantined]),
  };
}

export function searchItems(items, query) {
  const terms = String(query || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return items.slice();
  return items.filter((item) => {
    const haystack = [item.name, item.url, item.description, item.folder, ...(item.tags || [])].join("\n").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function filterItems(items, options = {}) {
  const folder = options.folder;
  const tag = options.tag ? String(options.tag).toLowerCase() : "";
  return items.filter((item) => {
    if (options.trash) {
      if (!item.deletedAt) return false;
    } else if (item.deletedAt) return false;
    if (options.favouritesOnly && !item.favourite) return false;
    if (folder && folder !== "__all__") {
      const name = item.folder || "";
      if (folder === "__none__" && name) return false;
      if (folder !== "__none__" && name !== folder) return false;
    }
    if (tag && !(item.tags || []).some((value) => value.toLowerCase() === tag)) return false;
    return true;
  });
}

export function sortItems(items, sort) {
  const copy = items.slice();
  const text = (left, right) => String(left || "").localeCompare(String(right || ""), undefined, { sensitivity: "base" });
  copy.sort((a, b) => {
    if (sort === "name") return text(a.name, b.name) || text(a.url, b.url);
    if (sort === "url") return text(a.url, b.url);
    if (sort === "created") return compareUpdated(b.createdAt, a.createdAt) || text(a.name, b.name);
    if (sort === "favourite") {
      if (a.favourite !== b.favourite) return a.favourite ? -1 : 1;
      return compareUpdated(b.updatedAt, a.updatedAt);
    }
    return compareUpdated(b.updatedAt, a.updatedAt) || text(a.name, b.name);
  });
  return copy;
}

export function listFolders(items) {
  const names = new Set();
  for (const item of items) {
    if (!item.deletedAt && item.folder) names.add(item.folder);
  }
  return [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export function listTags(items) {
  const tags = new Map();
  for (const item of items) {
    if (item.deletedAt) continue;
    for (const tag of item.tags || []) {
      const key = tag.toLowerCase();
      if (!tags.has(key)) tags.set(key, tag);
    }
  }
  return [...tags.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export function activeConflicts(library) {
  return (library.conflicts || []).filter((conflict) => !conflict.discardedAt);
}
