import { faviconUrl, letterAvatar } from "./avatar.js";
import {
  activeConflicts,
  APP_VERSION,
  createItem,
  defaultSettings,
  deleteItems,
  discardConflict,
  emptyLibrary,
  filterItems,
  findDuplicate,
  importItems,
  libraryFromObject,
  listFolders,
  listTags,
  mergeLibraries,
  mergeSavedDuplicate,
  moveItems,
  restoreConflict,
  restoreDeleted,
  saveItem,
  searchItems,
  setFavourite,
  sortItems,
  withDefaults,
} from "./model.js";
import { decryptLibrary, encryptLibrary, isEncryptedEnvelope } from "./crypto.js";
import { loadFileHandle, loadLibrary, loadSettings, saveFileHandle, saveLibrary, saveSettings } from "./db.js";
import { checkLink, readPageMeta } from "./health.js";
import { parseCsv, parseNetscape, toCsv, toJson, toNetscape, toSharePage } from "./parsers.js";
import {
  PASS_SESSION,
  appRedirectUri,
  beginGoogleAuth,
  disconnectDrive,
  drivePull,
  drivePush,
  finishGoogleAuth,
  githubPull,
  githubPush,
} from "./sync.js";

const $ = (selector) => document.querySelector(selector);

let library = emptyLibrary();
let settings = defaultSettings();
let passphrase = "";
let fileHandle = null;
let editingId = null;
let pendingDuplicate = null;
let chain = Promise.resolve();
const ui = {
  query: "",
  folder: "__all__",
  tag: "",
  favourites: false,
  trash: false,
  sort: "updated",
  selected: new Set(),
  health: new Map(),
  shown: 40,
  checking: false,
};

const SAMPLES = [
  {
    name: "Devistic",
    url: "https://github.com/devistic-asim",
    description: "The Devistic GitHub profile.",
    tags: ["devistic"],
    folder: "Work",
    favourite: true,
  },
  {
    name: "MDN Web Docs",
    url: "https://developer.mozilla.org/",
    description: "Reference for the web platform.",
    tags: ["docs", "web"],
    folder: "Reading",
  },
  {
    name: "Local bookmarks",
    url: "http://127.0.0.1:8787/",
    description: "This app, served only on this computer.",
    tags: ["local"],
    folder: "Work",
  },
];

const REASONS = {
  "older-write": "An older edit was kept so the newer one could stay live.",
  "delete-kept-aside": "A delete was kept aside because a newer edit exists.",
  "merged-duplicate": "This copy was folded into another bookmark with the same link.",
  restored: "The deleted copy was kept when the link was saved again.",
  "rejected-url": "This entry is hidden because the link is not http or https.",
  "before-restore": "The live copy was kept when an older copy was restored.",
};

function runExclusive(fn) {
  const run = chain.then(fn, fn);
  chain = run.then(() => {}, () => {});
  return run;
}

function changeLibrary(mutator) {
  return runExclusive(async () => {
    const current = await loadLibrary();
    library = current;
    const next = await mutator(current);
    if (!next || next === current) {
      library = current;
      return current;
    }
    library = next;
    await saveLibrary(library);
    render();
    return library;
  });
}

function setStatus(message) {
  $("#status").textContent = message || "";
}

function setSyncStatus(message) {
  const syncStatus = $("#sync-status");
  if (syncStatus) syncStatus.textContent = message || "";
  if (message) setStatus(message);
}

function formatWhen(iso) {
  const date = new Date(iso || "");
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function isLocalHost() {
  return location.hostname === "127.0.0.1" || location.hostname === "localhost";
}

function viewItems() {
  const filtered = filterItems(library.items, {
    folder: ui.folder,
    tag: ui.tag,
    favouritesOnly: ui.favourites,
    trash: ui.trash,
  });
  return sortItems(searchItems(filtered, ui.query), ui.sort);
}

function download(filename, text, type) {
  const blob = new Blob([text], { type: type || "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function openDialog(dialog) {
  if (dialog && !dialog.open) dialog.showModal();
}

function bookmarkletCode() {
  const base = location.origin + location.pathname;
  return `javascript:(function(){var m=document.querySelector('meta[name="description"],meta[property="og:description"]');var b=${JSON.stringify(base)};window.open(b+"#/add?url="+encodeURIComponent(location.href)+"&name="+encodeURIComponent(document.title||"")+"&description="+encodeURIComponent((m&&m.content)||""),"devistic-bookmarks");})();`;
}

function applyTheme(choice) {
  localStorage.setItem("devistic-bookmarks-theme", choice);
  const dark = choice === "dark" || (choice !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  document.documentElement.setAttribute("data-theme-choice", choice);
  document.querySelectorAll(".theme button").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.choice === choice ? "true" : "false");
  });
}

function fillChipList(container, entries, action, active) {
  container.replaceChildren();
  for (const entry of entries) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = action;
    button.dataset.value = entry.value;
    button.textContent = entry.label;
    button.setAttribute("aria-pressed", entry.value === active ? "true" : "false");
    container.appendChild(button);
  }
}

function renderSidebar() {
  const folders = [{ value: "__all__", label: "All" }, { value: "__none__", label: "Unsorted" }];
  for (const folder of listFolders(library.items)) folders.push({ value: folder, label: folder });
  fillChipList($("#folder-list"), folders, "folder", ui.folder);
  const tags = [{ value: "", label: "All tags" }];
  for (const tag of listTags(library.items)) tags.push({ value: tag, label: tag });
  fillChipList($("#tag-list"), tags, "tag", ui.tag);
  $("#toggle-favourites").setAttribute("aria-pressed", ui.favourites ? "true" : "false");
  $("#toggle-trash").setAttribute("aria-pressed", ui.trash ? "true" : "false");
  const options = $("#folder-options");
  options.replaceChildren();
  for (const folder of listFolders(library.items)) {
    const option = document.createElement("option");
    option.value = folder;
    options.appendChild(option);
  }
  const share = $("#share-folder");
  const previous = share.value || "__all__";
  share.replaceChildren();
  const all = document.createElement("option");
  all.value = "__all__";
  all.textContent = "All folders";
  share.appendChild(all);
  for (const folder of listFolders(library.items)) {
    const option = document.createElement("option");
    option.value = folder;
    option.textContent = folder;
    share.appendChild(option);
  }
  const unsorted = document.createElement("option");
  unsorted.value = "__none__";
  unsorted.textContent = "Unsorted";
  share.appendChild(unsorted);
  if ([...share.options].some((option) => option.value === previous)) share.value = previous;
}

function healthLabel(health) {
  if (!health) return "";
  if (health.status === "ok") return "Link OK";
  if (health.status === "broken") return "Link broken";
  return "Link unknown";
}

function renderList() {
  const items = viewItems();
  const visible = items.slice(0, ui.shown);
  const list = $("#list");
  list.replaceChildren();
  const known = new Set(library.items.map((item) => item.id));
  for (const id of [...ui.selected]) if (!known.has(id)) ui.selected.delete(id);
  $("#conflict-count").textContent = String(activeConflicts(library).length);
  const noun = ui.trash ? "in trash" : "bookmarks";
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "panel empty";
    const text = document.createElement("p");
    text.textContent = ui.trash
      ? "Trash is empty. Deleted links stay here so other copies can learn about the delete."
      : "No bookmarks yet. Add a link, import a browser export, or try a few examples.";
    empty.appendChild(text);
    if (!ui.trash && !library.items.some((item) => !item.deletedAt)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = "samples";
      button.textContent = "Add examples";
      empty.appendChild(button);
    }
    list.appendChild(empty);
  }
  for (const item of visible) {
    const card = document.createElement("article");
    card.className = "card";
    card.dataset.id = item.id;
    const check = document.createElement("label");
    check.className = "check";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.dataset.select = item.id;
    box.checked = ui.selected.has(item.id);
    box.setAttribute("aria-label", `Select ${item.name}`);
    check.appendChild(box);
    const img = document.createElement("img");
    img.className = "avatar";
    img.width = 40;
    img.height = 40;
    img.alt = "";
    const letter = letterAvatar(item.name || item.url);
    const icon = settings.fetchIcons ? faviconUrl(item.url) : "";
    img.referrerPolicy = "no-referrer";
    img.src = icon || letter;
    img.addEventListener("error", () => {
      if (img.dataset.fallback === "1") return;
      img.dataset.fallback = "1";
      img.src = letter;
    });
    const main = document.createElement("div");
    main.className = "card-main";
    const title = document.createElement("h2");
    if (ui.trash) {
      title.textContent = item.name;
    } else {
      const link = document.createElement("a");
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = item.name;
      title.appendChild(link);
    }
    const url = document.createElement("p");
    url.className = "url";
    url.textContent = item.url;
    main.append(title, url);
    if (item.description) {
      const desc = document.createElement("p");
      desc.className = "desc";
      desc.textContent = item.description;
      main.appendChild(desc);
    }
    if (item.tags && item.tags.length) {
      const tags = document.createElement("ul");
      tags.className = "tags";
      for (const tag of item.tags) {
        const li = document.createElement("li");
        li.textContent = tag;
        tags.appendChild(li);
      }
      main.appendChild(tags);
    }
    const meta = document.createElement("p");
    meta.className = "meta";
    const bits = [item.folder || "Unsorted", item.favourite ? "Favourite" : "", `Updated ${formatWhen(item.updatedAt)}`];
    meta.textContent = bits.filter(Boolean).join(" · ");
    const health = ui.health.get(item.id);
    if (health) {
      const pill = document.createElement("span");
      pill.className = `health health-${health.status}`;
      pill.dataset.health = item.id;
      pill.textContent = healthLabel(health);
      pill.title = health.detail;
      meta.append(" ");
      meta.appendChild(pill);
    } else {
      const holder = document.createElement("span");
      holder.dataset.health = item.id;
      meta.appendChild(holder);
    }
    const actions = document.createElement("div");
    actions.className = "card-actions";
    if (ui.trash) {
      const restore = document.createElement("button");
      restore.type = "button";
      restore.dataset.action = "restore";
      restore.textContent = "Restore";
      actions.appendChild(restore);
    } else {
      const star = document.createElement("button");
      star.type = "button";
      star.className = "star";
      star.dataset.action = "favourite";
      star.setAttribute("aria-pressed", item.favourite ? "true" : "false");
      star.setAttribute("aria-label", item.favourite ? "Remove favourite" : "Mark favourite");
      star.textContent = item.favourite ? "Favourited" : "Favourite";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.dataset.action = "edit";
      edit.textContent = "Edit";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "danger";
      remove.dataset.action = "delete";
      remove.textContent = "Delete";
      actions.append(star, edit, remove);
    }
    main.append(meta, actions);
    card.append(check, img, main);
    list.appendChild(card);
  }
  const more = $("#load-more");
  more.hidden = visible.length >= items.length;
  const selectedVisible = visible.filter((item) => ui.selected.has(item.id)).length;
  $("#bulk").hidden = ui.selected.size === 0;
  $("#bulk-count").textContent = `${ui.selected.size} selected`;
  const selectAll = $("#select-all");
  selectAll.checked = visible.length > 0 && selectedVisible === visible.length;
  selectAll.indeterminate = selectedVisible > 0 && selectedVisible < visible.length;
  if ($("#conflicts").open) renderConflicts();
}

function render() {
  renderSidebar();
  renderList();
}

function renderConflicts() {
  const list = $("#conflict-list");
  list.replaceChildren();
  const conflicts = activeConflicts(library);
  if (!conflicts.length) {
    const empty = document.createElement("p");
    empty.textContent = "No kept copies.";
    list.appendChild(empty);
    return;
  }
  for (const conflict of conflicts) {
    const article = document.createElement("article");
    article.className = "panel";
    const title = document.createElement("h3");
    title.textContent = conflict.snapshot.name || conflict.snapshot.url || "Untitled";
    const reason = document.createElement("p");
    reason.textContent = REASONS[conflict.reason] || "An earlier copy was kept.";
    const url = document.createElement("p");
    url.className = "url";
    url.textContent = conflict.snapshot.url || "";
    const when = document.createElement("p");
    when.className = "meta";
    when.textContent = formatWhen(conflict.snapshot.updatedAt);
    const row = document.createElement("div");
    row.className = "row";
    const restore = document.createElement("button");
    restore.type = "button";
    restore.dataset.action = "restore-conflict";
    restore.dataset.id = conflict.id;
    restore.textContent = "Restore";
    const discard = document.createElement("button");
    discard.type = "button";
    discard.dataset.action = "discard-conflict";
    discard.dataset.id = conflict.id;
    discard.textContent = "Discard";
    row.append(restore, discard);
    article.append(title, reason, url, when, row);
    list.appendChild(article);
  }
}

function openEditor(id, preset = {}) {
  const item = id ? library.items.find((candidate) => candidate.id === id) : null;
  editingId = item ? item.id : null;
  $("#editor-title").textContent = item ? "Edit bookmark" : "New bookmark";
  $("#field-name").value = preset.name ?? (item ? item.name : "");
  $("#field-url").value = preset.url ?? (item ? item.url : "");
  $("#field-description").value = preset.description ?? (item ? item.description : "");
  $("#field-tags").value = item ? (item.tags || []).join(", ") : "";
  $("#field-folder").value = item ? item.folder : "";
  $("#field-favourite").checked = item ? item.favourite : false;
  $("#editor-error").textContent = "";
  openDialog($("#editor"));
  $("#field-name").focus();
}

async function prefetchIntoEditor(rawUrl) {
  const meta = await readPageMeta(rawUrl);
  if (!$("#editor").open) return;
  if ($("#field-url").value.trim() !== rawUrl.trim()) return;
  if (!meta.ok) {
    setStatus(meta.reason);
    return;
  }
  if (!$("#field-name").value.trim() && meta.title) $("#field-name").value = meta.title;
  if (!$("#field-description").value.trim() && meta.description) $("#field-description").value = meta.description;
  setStatus("Filled in what the page would share. You can edit it before saving.");
}

async function saveEditor(forceDuplicate) {
  $("#editor-error").textContent = "";
  const existing = editingId ? library.items.find((item) => item.id === editingId) : null;
  let draft;
  try {
    draft = createItem({
      id: existing ? existing.id : undefined,
      name: $("#field-name").value,
      url: $("#field-url").value,
      description: $("#field-description").value,
      tags: $("#field-tags").value,
      folder: $("#field-folder").value,
      favourite: $("#field-favourite").checked,
      createdAt: existing ? existing.createdAt : undefined,
    });
  } catch (error) {
    $("#editor-error").textContent = error.message;
    return;
  }
  let outcome = "saved";
  await changeLibrary((current) => {
    const result = saveItem(current, draft, { forceDuplicate });
    if (result.status === "duplicate") {
      pendingDuplicate = { item: result.item, duplicate: result.duplicate };
      outcome = "duplicate";
      return current;
    }
    if (result.status === "unchanged") {
      outcome = "unchanged";
      return current;
    }
    pendingDuplicate = null;
    outcome = "saved";
    return result.library;
  });
  if (outcome === "duplicate") {
    const duplicate = pendingDuplicate.duplicate;
    $("#merge-text").textContent = `“${duplicate.name}” already uses this link. Merge combines the name, description, tags, and favourite flag. Keep both leaves two bookmarks.`;
    openDialog($("#merge"));
    return;
  }
  $("#editor").close();
  setStatus(outcome === "unchanged" ? "No changes to save." : "Saved.");
}

function fillSyncForm() {
  $("#enc-enabled").checked = settings.encryptionEnabled;
  $("#remember-pass").checked = settings.rememberPassphrase;
  $("#fetch-icons").checked = settings.fetchIcons !== false;
  $("#allow-plain").checked = settings.allowPlainUpload;
  $("#passphrase").value = "";
  $("#passphrase-confirm").value = "";
  $("#passphrase").placeholder = passphrase ? "Passphrase is set for this tab" : "At least 8 characters";
  $("#gh-token").value = settings.github.token || "";
  $("#gh-owner").value = settings.github.owner || "";
  $("#gh-repo").value = settings.github.repo || "";
  $("#gh-path").value = settings.github.path || "bookmarks.json";
  $("#gh-branch").value = settings.github.branch || "main";
  $("#drive-client").value = settings.drive.clientId || "";
  $("#drive-secret").value = settings.drive.clientSecret || "";
  $("#redirect-uri").value = appRedirectUri();
  $("#github-state").textContent = settings.github.token
    ? "A GitHub token is saved in this browser."
    : "No GitHub token saved.";
  $("#drive-state").textContent = settings.drive.refreshToken
    ? "Google Drive is connected in this browser."
    : "Google Drive is not connected.";
  $("#sync-file").disabled = !fileHandle;
}

function readSyncForm() {
  const pass = $("#passphrase").value;
  const confirm = $("#passphrase-confirm").value;
  const remember = $("#remember-pass").checked;
  if (pass || confirm) {
    if (pass.length < 8) throw new Error("Use a passphrase of at least 8 characters.");
    if (pass !== confirm) throw new Error("Type the same passphrase in both fields.");
    passphrase = pass;
  }
  if ($("#enc-enabled").checked && !passphrase) {
    throw new Error("Enter a passphrase of at least 8 characters before turning encryption on.");
  }
  if (remember && passphrase) sessionStorage.setItem(PASS_SESSION, passphrase);
  else sessionStorage.removeItem(PASS_SESSION);
  settings = withDefaults({
    ...settings,
    encryptionEnabled: $("#enc-enabled").checked,
    rememberPassphrase: remember,
    fetchIcons: $("#fetch-icons").checked,
    allowPlainUpload: $("#allow-plain").checked,
    sort: ui.sort,
    github: {
      token: $("#gh-token").value.trim(),
      owner: $("#gh-owner").value.trim(),
      repo: $("#gh-repo").value.trim(),
      path: $("#gh-path").value.trim() || "bookmarks.json",
      branch: $("#gh-branch").value.trim() || "main",
    },
    drive: {
      ...settings.drive,
      clientId: $("#drive-client").value.trim(),
      clientSecret: $("#drive-secret").value,
    },
  });
  $("#passphrase").value = "";
  $("#passphrase-confirm").value = "";
}

async function persistSettings() {
  readSyncForm();
  await saveSettings(settings);
  render();
}

async function payloadText() {
  const body = {
    format: library.format,
    version: library.version,
    items: library.items,
    conflicts: library.conflicts,
  };
  if (!settings.encryptionEnabled) return JSON.stringify(body, null, 2);
  if (!passphrase) throw new Error("Enter the passphrase before uploading an encrypted file. Nothing was uploaded.");
  setSyncStatus("Encrypting the file on this device…");
  return JSON.stringify(await encryptLibrary(body, passphrase));
}

async function mergePulled(label, pulled) {
  if (!pulled || pulled.text == null || pulled.text === "") return { upgraded: false, kept: 0 };
  let parsed;
  try {
    parsed = JSON.parse(pulled.text);
  } catch {
    throw new Error(`${label} did not contain JSON. Nothing was changed.`);
  }
  let remote = parsed;
  let upgraded = false;
  if (isEncryptedEnvelope(parsed)) {
    if (!passphrase) throw new Error(`${label} is encrypted. Enter the passphrase. Nothing was changed.`);
    if (!settings.encryptionEnabled && !settings.allowPlainUpload) {
      throw new Error(`${label} is encrypted. Turn encryption on, or allow a readable upload. Nothing was changed.`);
    }
    setSyncStatus("Opening the encrypted file…");
    remote = await decryptLibrary(parsed, passphrase);
  } else if (settings.encryptionEnabled) upgraded = true;
  let remoteLibrary;
  try {
    remoteLibrary = libraryFromObject(remote);
  } catch (error) {
    throw new Error(`${error.message} Nothing was changed.`);
  }
  let kept = 0;
  await changeLibrary((current) => {
    const merged = mergeLibraries(current, remoteLibrary);
    const before = new Set(activeConflicts(current).map((conflict) => conflict.id));
    kept = activeConflicts(merged).filter((conflict) => !before.has(conflict.id)).length;
    return merged;
  });
  return { upgraded, kept };
}

async function exchange(label, pull, push) {
  setSyncStatus(`Reading ${label}…`);
  let pulled = await pull();
  let result = { upgraded: false, kept: 0 };
  let mergedLocally = false;
  const upload = async () => {
    const text = await payloadText();
    setSyncStatus(`Saving ${label}…`);
    await push(text, pulled && pulled.revision);
  };
  try {
    result = await mergePulled(label, pulled);
    mergedLocally = Boolean(pulled && pulled.text);
    try {
      await upload();
    } catch (error) {
      if (!error || error.code !== "REVISION") throw error;
      setSyncStatus(`${label} changed. Merging the newer copy…`);
      pulled = await pull();
      result = await mergePulled(label, pulled);
      mergedLocally = true;
      await upload();
    }
  } catch (error) {
    if (mergedLocally && !/Nothing was changed/.test(error.message || "")) {
      error.message = `${error.message} The copy on this device already includes the merge.`;
    }
    throw error;
  }
  const notes = [];
  if (result.kept) notes.push(`Kept ${result.kept} earlier ${result.kept === 1 ? "copy" : "copies"}.`);
  if (result.upgraded) notes.push("The previous file was readable and has been replaced with an encrypted one. The host may still keep the older readable copy in its history.");
  setSyncStatus([`${label} is up to date.`, ...notes].join(" "));
}

async function ingestText(name, text) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".json")) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("That file is not valid JSON. Nothing was changed.");
    }
    if (isEncryptedEnvelope(parsed)) {
      if (!passphrase) throw new Error("This file is encrypted. Enter the passphrase in Sync. Nothing was changed.");
      parsed = await decryptLibrary(parsed, passphrase);
    }
    const remote = libraryFromObject(Array.isArray(parsed) ? { items: parsed, conflicts: [] } : parsed);
    let kept = 0;
    await changeLibrary((current) => {
      const merged = mergeLibraries(current, remote);
      const before = new Set(activeConflicts(current).map((conflict) => conflict.id));
      kept = activeConflicts(merged).filter((conflict) => !before.has(conflict.id)).length;
      return merged;
    });
    setStatus(kept ? `Imported JSON and kept ${kept} earlier copies.` : "Imported JSON and merged it with this device.");
    return;
  }
  const parsed = lower.endsWith(".csv") ? parseCsv(text) : parseNetscape(text);
  let counts = { added: 0, merged: 0, skipped: parsed.skipped.length };
  await changeLibrary((current) => {
    const result = importItems(current, parsed.items);
    counts = { added: result.added, merged: result.merged, skipped: result.skipped + parsed.skipped.length };
    return result.library;
  });
  setStatus(`Added ${counts.added}, merged ${counts.merged}, skipped ${counts.skipped}.`);
}

async function withFilePermission(handle, write) {
  const mode = write ? "readwrite" : "read";
  if ((await handle.queryPermission({ mode })) === "granted") return;
  if ((await handle.requestPermission({ mode })) !== "granted") {
    throw new Error("The browser did not allow access to that file.");
  }
}

async function syncHandle(handle) {
  await withFilePermission(handle, true);
  await exchange("The file", async () => {
    const latest = await handle.getFile();
    return { text: await latest.text(), revision: latest.lastModified };
  }, async (payload, seen) => {
    const latest = await handle.getFile();
    if (seen != null && latest.lastModified !== seen) {
      const error = new Error("The file changed during sync.");
      error.code = "REVISION";
      throw error;
    }
    const writable = await handle.createWritable();
    await writable.write(payload);
    await writable.close();
  });
}

async function pullInbox() {
  if (!isLocalHost()) return;
  let data;
  try {
    const response = await fetch("/api/inbox");
    if (!response.ok) return;
    data = await response.json();
  } catch {
    return;
  }
  const incoming = Array.isArray(data.items) ? data.items : [];
  if (!incoming.length) return;
  const accepted = [];
  let added = 0;
  await changeLibrary((current) => {
    const result = importItems(current, incoming);
    added = result.added + result.merged;
    for (const raw of incoming) if (raw && raw.id) accepted.push(raw.id);
    return result.library;
  });
  if (accepted.length) {
    await fetch("/api/inbox/ack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: accepted }),
    }).catch(() => {});
  }
  if (added) setStatus(`Filed ${added} ${added === 1 ? "link" : "links"} from the extension.`);
}

function paintHealth(id) {
  const health = ui.health.get(id);
  const el = document.querySelector(`[data-health="${CSS.escape(id)}"]`);
  if (!el || !health) return;
  el.className = `health health-${health.status}`;
  el.textContent = healthLabel(health);
  el.title = health.detail;
}

async function checkVisible() {
  if (ui.checking) return;
  const items = viewItems().slice(0, ui.shown).filter((item) => !item.deletedAt);
  if (!items.length) {
    setStatus("Nothing visible to check.");
    return;
  }
  ui.checking = true;
  $("#check-links").disabled = true;
  setStatus(`Checking ${items.length} links. Unknown means this browser was blocked, not that the link is broken.`);
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const item = items[cursor];
      cursor += 1;
      const result = await checkLink(item.url);
      ui.health.set(item.id, result);
      paintHealth(item.id);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  ui.checking = false;
  $("#check-links").disabled = false;
  const values = items.map((item) => ui.health.get(item.id)).filter(Boolean);
  const unknown = values.filter((value) => value.status === "unknown").length;
  const broken = values.filter((value) => value.status === "broken").length;
  setStatus(`Checked ${values.length}. ${broken} broken, ${unknown} unknown because the browser could not tell.`);
}

async function consumeHashAdd() {
  const hash = location.hash || "";
  if (!hash.startsWith("#/add?")) return;
  const params = new URLSearchParams(hash.slice("#/add?".length));
  history.replaceState({}, "", location.pathname + location.search);
  const preset = {
    url: params.get("url") || "",
    name: params.get("name") || "",
    description: params.get("description") || "",
  };
  openEditor(null, preset);
  if (preset.url && !preset.name) await prefetchIntoEditor(preset.url);
}

async function consumeOAuthRedirect() {
  const params = new URLSearchParams(location.search);
  if (!params.has("code") && !params.has("error")) return;
  const error = params.get("error");
  const code = params.get("code");
  const state = params.get("state");
  history.replaceState({}, "", location.pathname + location.hash);
  if (error) {
    setStatus(`Google sign-in stopped (${error}). Nothing was connected.`);
    return;
  }
  try {
    await finishGoogleAuth(settings, code, state);
    await saveSettings(settings);
    fillSyncForm();
    openDialog($("#sync"));
    setSyncStatus("Google Drive is connected in this browser. Sync when you want to merge.");
  } catch (err) {
    setStatus(err.message);
  }
}

function bind() {
  document.addEventListener("click", async (event) => {
    const theme = event.target.closest("[data-choice]");
    if (theme) {
      applyTheme(theme.dataset.choice);
      return;
    }
    const actionEl = event.target.closest("[data-action]");
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    const card = actionEl.closest("[data-id]");
    const id = card ? card.dataset.id : actionEl.dataset.id;
    if (action === "close-dialog") {
      const dialog = actionEl.closest("dialog");
      if (dialog) dialog.close();
      return;
    }
    if (action === "open-sync") {
      fillSyncForm();
      openDialog($("#sync"));
      return;
    }
    if (action === "open-transfer") {
      const code = bookmarkletCode();
      $("#bookmarklet").href = code;
      $("#bookmarklet-code").value = code;
      openDialog($("#transfer"));
      return;
    }
    if (action === "open-shortcuts") {
      openDialog($("#shortcuts"));
      return;
    }
    if (action === "open-conflicts") {
      renderConflicts();
      openDialog($("#conflicts"));
      return;
    }
    if (action === "folder") {
      ui.folder = actionEl.dataset.value;
      ui.shown = 40;
      render();
      return;
    }
    if (action === "tag") {
      ui.tag = actionEl.dataset.value;
      ui.shown = 40;
      render();
      return;
    }
    if (action === "edit") {
      openEditor(id);
      return;
    }
    if (action === "favourite") {
      await changeLibrary((current) => {
        const item = current.items.find((candidate) => candidate.id === id);
        if (!item) return current;
        return setFavourite(current, id, !item.favourite);
      });
      return;
    }
    if (action === "delete") {
      const item = library.items.find((candidate) => candidate.id === id);
      if (!item) return;
      if (!window.confirm(`Delete “${item.name}”? It stays in Trash so other copies can learn about the delete.`)) return;
      await changeLibrary((current) => deleteItems(current, [id]));
      ui.selected.delete(id);
      setStatus("Moved to Trash.");
      return;
    }
    if (action === "restore") {
      await changeLibrary((current) => restoreDeleted(current, id));
      setStatus("Restored.");
      return;
    }
    if (action === "samples") {
      await changeLibrary((current) => importItems(current, SAMPLES).library);
      setStatus("Added the examples. You can delete them.");
      return;
    }
    if (action === "bulk-clear") {
      ui.selected.clear();
      render();
      return;
    }
    if (action === "bulk-delete") {
      const ids = [...ui.selected];
      if (!ids.length) return;
      if (!window.confirm(`Delete ${ids.length} bookmarks? They stay in Trash.`)) return;
      await changeLibrary((current) => deleteItems(current, ids));
      ui.selected.clear();
      setStatus("Moved the selection to Trash.");
      return;
    }
    if (action === "bulk-move") {
      const ids = [...ui.selected];
      if (!ids.length) return;
      const folder = $("#bulk-folder").value;
      await changeLibrary((current) => moveItems(current, ids, folder));
      setStatus(folder.trim() ? `Moved the selection to ${folder.trim()}.` : "Moved the selection to Unsorted.");
      return;
    }
    if (action === "restore-conflict") {
      try {
        await changeLibrary((current) => restoreConflict(current, id));
        setStatus("Restored the kept copy. The copy it replaced is now kept too.");
      } catch (error) {
        setStatus(error.message);
      }
      return;
    }
    if (action === "discard-conflict") {
      if (!window.confirm("Discard this kept copy on this device? It cannot be brought back from here.")) return;
      await changeLibrary((current) => discardConflict(current, id));
      setStatus("Discarded the kept copy.");
    }
  });

  $("#list").addEventListener("change", (event) => {
    const box = event.target.closest("[data-select]");
    if (!box) return;
    if (box.checked) ui.selected.add(box.dataset.select);
    else ui.selected.delete(box.dataset.select);
    renderList();
  });

  $("#select-all").addEventListener("change", () => {
    const ids = viewItems().slice(0, ui.shown).map((item) => item.id);
    if ($("#select-all").checked) ids.forEach((id) => ui.selected.add(id));
    else ids.forEach((id) => ui.selected.delete(id));
    renderList();
  });

  let searchTimer = 0;
  $("#q").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      ui.query = $("#q").value;
      ui.shown = 40;
      renderList();
    }, 80);
  });

  $("#sort").addEventListener("change", () => {
    ui.sort = $("#sort").value;
    settings.sort = ui.sort;
    saveSettings(settings).catch(() => {});
    renderList();
  });

  $("#load-more").addEventListener("click", () => {
    ui.shown += 40;
    renderList();
  });

  $("#toggle-favourites").addEventListener("click", () => {
    ui.favourites = !ui.favourites;
    ui.shown = 40;
    render();
  });

  $("#toggle-trash").addEventListener("click", () => {
    ui.trash = !ui.trash;
    ui.shown = 40;
    render();
  });

  $("#new-bookmark").addEventListener("click", () => openEditor(null));
  $("#quick-add").addEventListener("submit", async (event) => {
    event.preventDefault();
    const raw = $("#quick-url").value.trim();
    if (!raw) return;
    $("#quick-url").value = "";
    openEditor(null, { url: raw });
    await prefetchIntoEditor(raw);
  });

  $("#editor-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveEditor(false);
  });

  $("#merge-into").addEventListener("click", async () => {
    if (!pendingDuplicate) return;
    const pending = pendingDuplicate;
    await changeLibrary((current) => {
      const existing = current.items.find((item) => item.id === pending.duplicate.id) || pending.duplicate;
      return mergeSavedDuplicate(current, existing, pending.item);
    });
    pendingDuplicate = null;
    $("#merge").close();
    $("#editor").close();
    setStatus("Merged the two copies. Anything that did not fit in the live bookmark is under Kept copies.");
  });

  $("#keep-both").addEventListener("click", async () => {
    if (!pendingDuplicate) return;
    const pending = pendingDuplicate;
    await changeLibrary((current) => saveItem(current, pending.item, { forceDuplicate: true }).library);
    pendingDuplicate = null;
    $("#merge").close();
    $("#editor").close();
    setStatus("Kept both bookmarks.");
  });

  $("#merge-cancel").addEventListener("click", () => {
    pendingDuplicate = null;
    $("#merge").close();
  });

  $("#check-links").addEventListener("click", () => { checkVisible().catch((error) => setStatus(error.message)); });

  $("#import-file").addEventListener("change", async () => {
    const file = $("#import-file").files && $("#import-file").files[0];
    $("#import-file").value = "";
    if (!file) return;
    try {
      await ingestText(file.name, await file.text());
    } catch (error) {
      setStatus(error.message);
    }
  });

  $("#export-html").addEventListener("click", () => download("bookmarks.html", toNetscape(library.items), "text/html"));
  $("#export-json").addEventListener("click", () => download("bookmarks.json", toJson(library), "application/json"));
  $("#export-csv").addEventListener("click", () => download("bookmarks.csv", toCsv(library.items), "text/csv"));
  $("#download-json").addEventListener("click", () => download("bookmarks.json", toJson(library), "application/json"));

  $("#download-share").addEventListener("click", () => {
    const folder = $("#share-folder").value;
    const items = library.items.filter((item) => {
      if (item.deletedAt) return false;
      if (folder === "__all__") return true;
      if (folder === "__none__") return !item.folder;
      return item.folder === folder;
    });
    const title = folder === "__all__" ? "Bookmarks" : folder === "__none__" ? "Unsorted" : folder;
    download(`${title.replace(/[^\w.-]+/g, "-").toLowerCase() || "bookmarks"}.html`, toSharePage(items, title), "text/html");
  });

  $("#bookmarklet").addEventListener("click", (event) => {
    event.preventDefault();
    $("#bookmarklet-code").focus();
    $("#bookmarklet-code").select();
  });

  $("#copy-bookmarklet").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("#bookmarklet-code").value);
      setStatus("Copied the bookmarklet.");
    } catch {
      $("#bookmarklet-code").focus();
      $("#bookmarklet-code").select();
      setStatus("Select the bookmarklet text and copy it.");
    }
  });

  $("#upload-json").addEventListener("change", async () => {
    const file = $("#upload-json").files && $("#upload-json").files[0];
    $("#upload-json").value = "";
    if (!file) return;
    try {
      await readSyncForm();
      await ingestText(file.name, await file.text());
    } catch (error) {
      setSyncStatus(error.message);
    }
  });

  $("#save-settings").addEventListener("click", async () => {
    try {
      await persistSettings();
      setSyncStatus("Saved settings on this device.");
    } catch (error) {
      setSyncStatus(error.message);
    }
  });

  $("#sync-github").addEventListener("click", async () => {
    try {
      await persistSettings();
      await exchange("GitHub", () => githubPull(settings), (text, revision) => githubPush(settings, text, revision));
    } catch (error) {
      setSyncStatus(error.message);
    }
  });

  $("#clear-token").addEventListener("click", async () => {
    settings.github.token = "";
    $("#gh-token").value = "";
    await saveSettings(settings);
    fillSyncForm();
    setSyncStatus("Removed the GitHub token from this browser.");
  });

  $("#connect-drive").addEventListener("click", async () => {
    try {
      await persistSettings();
      location.assign(await beginGoogleAuth(settings));
    } catch (error) {
      setSyncStatus(error.message);
    }
  });

  $("#sync-drive").addEventListener("click", async () => {
    try {
      await persistSettings();
      await exchange("Google Drive", () => drivePull(settings), (text, revision) => drivePush(settings, text, revision));
      await saveSettings(settings);
    } catch (error) {
      setSyncStatus(error.message);
    }
  });

  $("#disconnect-drive").addEventListener("click", async () => {
    disconnectDrive(settings);
    await saveSettings(settings);
    fillSyncForm();
    setSyncStatus("Disconnected Google Drive in this browser. The file in Drive was left as it is.");
  });

  $("#sync-server").addEventListener("click", async () => {
    if (!isLocalHost()) {
      setSyncStatus("The local server file is only available when the app is opened from 127.0.0.1.");
      return;
    }
    try {
      await persistSettings();
      await exchange("The local server file", async () => {
        const response = await fetch("/api/library");
        if (response.status === 404) return { text: null, revision: null };
        if (!response.ok) throw new Error("The local server did not return the library.");
        return { text: await response.text(), revision: null };
      }, async (text) => {
        const response = await fetch("/api/library", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: text,
        });
        if (!response.ok) throw new Error("The local server did not save the library.");
      });
    } catch (error) {
      setSyncStatus(error.message);
    }
  });

  $("#pick-open").addEventListener("click", async () => {
    try {
      await persistSettings();
      if (!window.showOpenFilePicker) throw new Error("This browser has no file picker. Use Upload JSON.");
      const [handle] = await window.showOpenFilePicker({
        types: [{ description: "Bookmarks JSON", accept: { "application/json": [".json"] } }],
      });
      fileHandle = handle;
      await saveFileHandle(handle);
      await syncHandle(handle);
    } catch (error) {
      if (error && error.name === "AbortError") setSyncStatus("Cancelled. Nothing was changed.");
      else setSyncStatus(error.message);
    }
  });

  $("#pick-save").addEventListener("click", async () => {
    try {
      await persistSettings();
      if (!window.showSaveFilePicker) throw new Error("This browser has no save picker. Use Download JSON.");
      const handle = await window.showSaveFilePicker({
        suggestedName: "bookmarks.json",
        types: [{ description: "Bookmarks JSON", accept: { "application/json": [".json"] } }],
      });
      fileHandle = handle;
      await saveFileHandle(handle);
      await syncHandle(handle);
    } catch (error) {
      if (error && error.name === "AbortError") setSyncStatus("Cancelled. Nothing was changed.");
      else setSyncStatus(error.message);
    }
  });

  $("#sync-file").addEventListener("click", async () => {
    try {
      await persistSettings();
      if (!fileHandle) throw new Error("Choose a file first.");
      await syncHandle(fileHandle);
    } catch (error) {
      setSyncStatus(error.message);
    }
  });

  document.addEventListener("keydown", (event) => {
    const typing = event.target && (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      $("#q").focus();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && $("#editor").open) {
      event.preventDefault();
      $("#editor-form").requestSubmit();
      return;
    }
    if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "/") {
      event.preventDefault();
      $("#q").focus();
    } else if (event.key.toLowerCase() === "n") openEditor(null);
    else if (event.key === "?") openDialog($("#shortcuts"));
    else if (event.key.toLowerCase() === "s") {
      fillSyncForm();
      openDialog($("#sync"));
    } else if (event.key.toLowerCase() === "i") {
      $("#bookmarklet-code").value = bookmarkletCode();
      $("#bookmarklet").href = bookmarkletCode();
      openDialog($("#transfer"));
    } else if (event.key === "Delete" && ui.selected.size) {
      const ids = [...ui.selected];
      if (!window.confirm(`Delete ${ids.length} bookmarks? They stay in Trash.`)) return;
      changeLibrary((current) => deleteItems(current, ids)).then(() => {
        ui.selected.clear();
        setStatus("Moved the selection to Trash.");
      });
    }
  });

  const fileApi = typeof window.showOpenFilePicker === "function";
  $("#pick-open").hidden = !fileApi;
  $("#pick-save").hidden = !fileApi;
  $("#sync-file").hidden = !fileApi;
  $("#sync-server").hidden = !isLocalHost();
}

async function init() {
  $("#app-version").textContent = APP_VERSION;
  $("#version-inline").textContent = APP_VERSION;
  applyTheme(localStorage.getItem("devistic-bookmarks-theme") || "system");
  library = await loadLibrary();
  settings = withDefaults(await loadSettings());
  ui.sort = settings.sort || "updated";
  $("#sort").value = ui.sort;
  if (settings.rememberPassphrase) passphrase = sessionStorage.getItem(PASS_SESSION) || "";
  try {
    fileHandle = await loadFileHandle();
  } catch {
    fileHandle = null;
  }
  bind();
  await consumeOAuthRedirect();
  await consumeHashAdd();
  render();
  if (location.protocol === "file:") {
    setStatus("Open this app from the local server or a website. A file opened from disk cannot use the full app.");
  }
  await pullInbox();
  if (isLocalHost()) setInterval(() => { pullInbox().catch(() => {}); }, 4000);
  if (location.protocol.startsWith("http") && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if ((localStorage.getItem("devistic-bookmarks-theme") || "system") === "system") applyTheme("system");
  });
}

init().catch((error) => {
  const status = document.querySelector("#status");
  if (status) status.textContent = error.message || "The app could not start.";
});
