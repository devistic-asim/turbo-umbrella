import { newId, nowIso } from "./bytes.js";

export const ITEM_TYPES = ["login", "server", "api", "note", "totp"];

export const HISTORY_LIMIT = 30;

export function defaultSettings() {
  return {
    autoLockMinutes: 5,
    clipboardClearSeconds: 30,
    theme: "system",
    breachCheck: false,
    autoSync: false,
    updatedAt: nowIso(),
  };
}

export function emptyPayload() {
  const settings = defaultSettings();
  return {
    items: [],
    folders: [],
    settings,
    recoveryPendingAck: false,
    updatedAt: settings.updatedAt,
  };
}

export function normalizeTags(tags) {
  const list = Array.isArray(tags)
    ? tags
    : String(tags || "")
        .split(",");
  const out = [];
  for (const tag of list) {
    const clean = String(tag).trim().replace(/\s+/g, " ");
    if (clean && !out.some((t) => t.toLowerCase() === clean.toLowerCase())) out.push(clean.slice(0, 40));
  }
  return out.slice(0, 20);
}

export function createFolder(payload, name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) throw new Error("folder-name");
  const now = nowIso();
  const folder = { id: newId(), name: trimmed.slice(0, 80), createdAt: now, updatedAt: now, history: [] };
  payload.folders.push(folder);
  payload.updatedAt = now;
  return folder;
}

export function renameFolder(payload, id, name) {
  const folder = payload.folders.find((f) => f.id === id);
  if (!folder) throw new Error("folder-not-found");
  const trimmed = String(name || "").trim();
  if (!trimmed) throw new Error("folder-name");
  if (trimmed === folder.name) return folder;
  folder.history = [{ at: folder.updatedAt, name: folder.name }, ...(folder.history || [])].slice(0, 10);
  folder.name = trimmed.slice(0, 80);
  folder.updatedAt = nowIso();
  payload.updatedAt = folder.updatedAt;
  return folder;
}

export function createItem(input = {}) {
  const type = ITEM_TYPES.includes(input.type) ? input.type : "login";
  const now = input.updatedAt || nowIso();
  return {
    id: input.id || newId(),
    type,
    name: String(input.name || "").trim().slice(0, 200) || "Untitled",
    folderId: input.folderId || null,
    tags: normalizeTags(input.tags),
    favorite: Boolean(input.favorite),
    fields: sanitizeFields(input.fields || {}),
    notes: String(input.notes || "").slice(0, 100_000),
    createdAt: input.createdAt || now,
    updatedAt: now,
    deletedAt: input.deletedAt || null,
    history: [],
  };
}

function sanitizeFields(fields) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,40}$/.test(key)) continue;
    if (value == null) continue;
    out[key] = String(value).slice(0, 100_000);
  }
  return out;
}

function cloneWithoutHistory(item) {
  const copy = structuredClone(item);
  delete copy.history;
  return copy;
}

function material(item) {
  const copy = cloneWithoutHistory(item);
  delete copy.updatedAt;
  return JSON.stringify(copy);
}

export function updateItem(payload, id, patch) {
  const index = payload.items.findIndex((item) => item.id === id);
  if (index < 0) throw new Error("item-not-found");
  const current = payload.items[index];
  const next = {
    ...current,
    ...patch,
    id: current.id,
    createdAt: current.createdAt,
    type: ITEM_TYPES.includes(patch.type) ? patch.type : current.type,
    name: patch.name != null ? String(patch.name).trim().slice(0, 200) || "Untitled" : current.name,
    folderId: patch.folderId !== undefined ? patch.folderId || null : current.folderId,
    tags: patch.tags != null ? normalizeTags(patch.tags) : current.tags,
    favorite: patch.favorite !== undefined ? Boolean(patch.favorite) : current.favorite,
    fields: patch.fields ? sanitizeFields(patch.fields) : current.fields,
    notes: patch.notes != null ? String(patch.notes).slice(0, 100_000) : current.notes,
    deletedAt: patch.deletedAt !== undefined ? patch.deletedAt : current.deletedAt,
    updatedAt: current.updatedAt,
    history: current.history || [],
  };
  if (material(next) === material(current)) return current;
  const snapshot = cloneWithoutHistory(current);
  next.updatedAt = nowIso();
  next.history = [{ at: current.updatedAt, item: snapshot }, ...(current.history || [])].slice(0, HISTORY_LIMIT);
  payload.items[index] = next;
  payload.updatedAt = next.updatedAt;
  return next;
}

export function trashItem(payload, id) {
  return updateItem(payload, id, { deletedAt: nowIso() });
}

export function restoreItem(payload, id) {
  return updateItem(payload, id, { deletedAt: null });
}

export function destroyItem(payload, id) {
  const before = payload.items.length;
  payload.items = payload.items.filter((item) => item.id !== id);
  if (payload.items.length === before) throw new Error("item-not-found");
  payload.updatedAt = nowIso();
}

export function restoreHistory(payload, id, historyIndex) {
  const item = payload.items.find((entry) => entry.id === id);
  if (!item) throw new Error("item-not-found");
  const entry = (item.history || [])[historyIndex];
  if (!entry?.item) throw new Error("history-not-found");
  const snapshot = entry.item;
  return updateItem(payload, id, {
    type: snapshot.type,
    name: snapshot.name,
    folderId: snapshot.folderId,
    tags: snapshot.tags,
    favorite: snapshot.favorite,
    fields: snapshot.fields,
    notes: snapshot.notes,
    deletedAt: snapshot.deletedAt,
  });
}

function stamp(value) {
  const t = Date.parse(value?.updatedAt || value?.createdAt || "");
  return Number.isFinite(t) ? t : 0;
}

function sameBody(a, b) {
  return JSON.stringify(cloneWithoutHistory(a)) === JSON.stringify(cloneWithoutHistory(b));
}

function unionHistory(primary, secondary, loserItem) {
  const list = [];
  const push = (entry) => {
    if (!entry?.item) return;
    const key = `${entry.item.updatedAt}|${entry.item.name}|${entry.item.deletedAt || ""}`;
    if (list.some((have) => `${have.item.updatedAt}|${have.item.name}|${have.item.deletedAt || ""}` === key)) return;
    list.push({ at: entry.at || entry.item.updatedAt, item: cloneWithoutHistory(entry.item) });
  };
  for (const entry of primary || []) push(entry);
  for (const entry of secondary || []) push(entry);
  if (loserItem) push({ at: loserItem.updatedAt, item: loserItem });
  list.sort((a, b) => stamp(b.item) - stamp(a.item));
  return list.slice(0, HISTORY_LIMIT);
}

export function mergePayloads(local, remote) {
  let archived = 0;
  const items = new Map();
  const consider = (item) => {
    const normalized = { ...cloneWithoutHistory(item), history: Array.isArray(item.history) ? item.history : [] };
    const prev = items.get(item.id);
    if (!prev) {
      items.set(item.id, structuredClone(normalized));
      return;
    }
    const incomingNewer = stamp(normalized) >= stamp(prev);
    const winner = incomingNewer ? normalized : prev;
    const loser = incomingNewer ? prev : normalized;
    const merged = cloneWithoutHistory(winner);
    const bodiesDiffer = !sameBody(winner, loser);
    if (bodiesDiffer) archived += 1;
    merged.history = unionHistory(winner.history, loser.history, bodiesDiffer ? cloneWithoutHistory(loser) : null);
    items.set(item.id, merged);
  };
  for (const item of local?.items || []) consider(item);
  for (const item of remote?.items || []) consider(item);

  const folders = new Map();
  const considerFolder = (folder) => {
    const prev = folders.get(folder.id);
    if (!prev) {
      folders.set(folder.id, structuredClone(folder));
      return;
    }
    const winner = stamp(folder) >= stamp(prev) ? folder : prev;
    const loser = winner === folder ? prev : folder;
    const merged = structuredClone(winner);
    if (loser.name !== winner.name) {
      merged.history = [{ at: loser.updatedAt, name: loser.name }, ...(winner.history || []), ...(loser.history || [])].slice(0, 10);
    }
    folders.set(folder.id, merged);
  };
  for (const folder of local?.folders || []) considerFolder(folder);
  for (const folder of remote?.folders || []) considerFolder(folder);

  const localSettings = local?.settings || defaultSettings();
  const remoteSettings = remote?.settings || defaultSettings();
  const settings = stamp(remoteSettings) >= stamp(localSettings) ? structuredClone(remoteSettings) : structuredClone(localSettings);
  const newerPayload = stamp(remote) >= stamp(local) ? remote : local;

  const payload = {
    items: [...items.values()],
    folders: [...folders.values()],
    settings,
    recoveryPendingAck: Boolean(newerPayload?.recoveryPendingAck),
    updatedAt: new Date(Math.max(stamp(local), stamp(remote), 0) || Date.now()).toISOString(),
  };
  return { payload, archived };
}

export function canonicalPayload(payload) {
  const items = [...(payload?.items || [])]
    .map((item) => structuredClone(item))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const folders = [...(payload?.folders || [])]
    .map((folder) => structuredClone(folder))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return JSON.stringify({
    items,
    folders,
    settings: payload?.settings || {},
    recoveryPendingAck: Boolean(payload?.recoveryPendingAck),
  });
}

export function secretValues(item) {
  const fields = item?.fields || {};
  return [fields.password, fields.token, fields.privateKey, fields.secret].filter((value) => value);
}

export function searchItems(payload, query, filter = {}) {
  const q = String(query || "").trim().toLowerCase();
  return (payload.items || [])
    .filter((item) => {
      if (filter.trash) return Boolean(item.deletedAt);
      if (item.deletedAt) return false;
      if (filter.type && filter.type !== "all" && item.type !== filter.type) return false;
      if (filter.favorite && !item.favorite) return false;
      if (filter.folderId && item.folderId !== filter.folderId) return false;
      if (filter.tag && !(item.tags || []).some((tag) => tag.toLowerCase() === String(filter.tag).toLowerCase())) {
        return false;
      }
      if (!q) return true;
      const folder = (payload.folders || []).find((f) => f.id === item.folderId);
      const hay = [
        item.name,
        item.notes,
        folder?.name,
        ...(item.tags || []),
        item.fields?.username,
        item.fields?.url,
        item.fields?.host,
        item.fields?.service,
        item.fields?.protocol,
        item.fields?.account,
        item.fields?.issuer,
        item.fields?.database,
      ]
        .filter(Boolean)
        .join("\n")
        .toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name));
}

export function reusedItemNames(items, password, exceptId) {
  if (!password) return [];
  return (items || [])
    .filter((item) => !item.deletedAt && item.id !== exceptId && secretValues(item).includes(password))
    .map((item) => item.name);
}
