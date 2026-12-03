import { parseCsv } from "./csv.js";
import { extractTotpSecret } from "./totp.js";
import { createFolder, createItem } from "./vault.js";

function headerIndex(headers) {
  const map = new Map();
  headers.forEach((header, index) => map.set(String(header).trim().toLowerCase(), index));
  return map;
}

function cell(row, map, names) {
  for (const name of names) {
    if (map.has(name)) return row[map.get(name)] ?? "";
  }
  return "";
}

function looksLikeCard(record) {
  const blob = `${record.name} ${record.username} ${record.notes}`.toLowerCase();
  return /card number|credit card|cvv|cvc|cc-number/.test(blob) && !record.username && !record.url;
}

export function importText(text) {
  const trimmed = String(text || "").replace(/^\uFEFF/, "").trim();
  if (!trimmed) throw new Error("The file is empty.");
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return importBitwarden(trimmed);
  return importCsv(trimmed);
}

export function importBitwarden(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That JSON could not be parsed.");
  }
  if (data?.encrypted === true || typeof data?.encKeyValidation_DO_NOT_EDIT === "string") {
    throw new Error("Encrypted Bitwarden exports cannot be read. Export an unencrypted JSON file, import it, then delete that file.");
  }
  const sourceItems = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : null;
  if (!sourceItems) throw new Error("This JSON is not a Bitwarden export.");
  const payload = { items: [], folders: [], settings: { updatedAt: new Date().toISOString() }, updatedAt: new Date().toISOString() };
  const folderIds = new Map();
  for (const folder of data.folders || []) {
    if (!folder?.name) continue;
    const created = createFolder(payload, folder.name);
    folderIds.set(folder.id, created.id);
  }
  let skipped = 0;
  const items = [];
  for (const item of sourceItems) {
    const type = Number(item?.type);
    if (type === 3 || item?.card) {
      skipped += 1;
      continue;
    }
    if (type === 4 || item?.identity) {
      skipped += 1;
      continue;
    }
    if (type === 2 || (!item?.login && item?.notes && type !== 1)) {
      items.push(createItem({
        type: "note",
        name: item.name || "Secure note",
        notes: item.notes || item.secureNote?.notes || "",
        favorite: Boolean(item.favorite),
        folderId: folderIds.get(item.folderId) || null,
      }));
      continue;
    }
    const login = item.login || {};
    const record = {
      name: item.name || "",
      username: login.username || "",
      url: login.uris?.[0]?.uri || "",
      notes: item.notes || "",
    };
    if (looksLikeCard(record)) {
      skipped += 1;
      continue;
    }
    items.push(createItem({
      type: "login",
      name: item.name || login.uris?.[0]?.uri || "Imported login",
      folderId: folderIds.get(item.folderId) || null,
      favorite: Boolean(item.favorite),
      notes: item.notes || "",
      fields: {
        username: login.username || "",
        password: login.password || "",
        url: login.uris?.[0]?.uri || "",
        totp: extractTotpSecret(login.totp || ""),
      },
    }));
  }
  return { items, folders: payload.folders, skipped, warnings: skipped ? [`Skipped ${skipped} card or identity item(s). Payment cards are not imported.`] : [] };
}

export function importCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("The CSV needs a header row and at least one record.");
  const map = headerIndex(rows[0]);
  const kind = detectCsv(map);
  if (!kind) throw new Error("Unrecognized CSV. Expected a Chrome, Firefox, or KeePass header.");
  const payload = { items: [], folders: [], settings: { updatedAt: new Date().toISOString() }, updatedAt: new Date().toISOString() };
  const folderIds = new Map();
  const items = [];
  let skipped = 0;
  for (const row of rows.slice(1)) {
    if ([...map.values()].some((index) => /card|cvv|cvc/.test(String(rows[0][index] || "").toLowerCase()) && row[index])) {
      skipped += 1;
      continue;
    }
    const group = cell(row, map, ["group", "folder"]);
    let folderId = null;
    if (group && group.toLowerCase() !== "root") {
      if (!folderIds.has(group)) folderIds.set(group, createFolder(payload, group).id);
      folderId = folderIds.get(group);
    }
    const name = cell(row, map, ["name", "title", "account"]) || cell(row, map, ["url", "web site", "website"]);
    const username = cell(row, map, ["username", "login name", "login", "user name"]);
    const password = cell(row, map, ["password"]);
    const url = cell(row, map, ["url", "web site", "website", "uri"]);
    const notes = cell(row, map, ["notes", "note", "comments"]);
    const totp = extractTotpSecret(cell(row, map, ["totp", "otp"]));
    if (!name && !username && !password && !url) continue;
    items.push(createItem({
      type: "login",
      name: name || url || username || "Imported login",
      folderId,
      notes,
      fields: { username, password, url, totp },
    }));
  }
  if (!items.length) throw new Error("No logins were found in that CSV.");
  return {
    items,
    folders: payload.folders,
    skipped,
    warnings: skipped ? [`Skipped ${skipped} row(s) that looked like payment cards.`] : [],
    format: kind,
  };
}

function detectCsv(map) {
  const has = (...names) => names.some((name) => map.has(name));
  if (has("httprealm", "formactionorigin")) return "firefox";
  if (has("login name") || (has("account") && has("web site"))) return "keepass";
  if (has("group") && has("title") && has("password")) return "keepass";
  if (has("password") && (has("username") || has("login")) && (has("url") || has("name"))) return "chrome";
  return "";
}
