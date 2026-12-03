import { aesGcmDecrypt, aesGcmEncrypt, changePasswordWithCurrent, createVault, kdfWarning, openPayload, PBKDF2_ITERATIONS, pickEnvelopeSecrets, publicKdfDescription, removeRecoveryKey, sealPayload, setRecoveryWithPassword, unlockVault, unlockWithRecovery, VAULT_FILENAME } from "../shared/crypto.js";
import { bytesToUtf8, utf8ToBytes, wipe } from "../shared/bytes.js";
import { exportCsv } from "../shared/export.js";
import { hibpRange } from "../shared/hibp.js";
import { importText } from "../shared/import.js";
import { generatePassword, isCommonPassword, passwordStrength } from "../shared/passwords.js";
import { codeChallenge, gdriveFind, gdriveRead, gdriveWrite, githubReadVault, githubWriteVault, googleAuthUrl, parseGithubRepo, postForm, randomVerifier } from "../shared/remote.js";
import { extractTotpSecret, totpFromBase32, totpRemaining } from "../shared/totp.js";
import { canonicalPayload, createFolder, createItem, destroyItem, emptyPayload, mergePayloads, restoreHistory, restoreItem, reusedItemNames, searchItems, trashItem, updateItem } from "../shared/vault.js";
import { download, field, h, icon, toast } from "./dom.js";
import { idbClearHandle, idbGet, idbGetHandle, idbSet, idbSetHandle } from "./idb.js";

const app = document.querySelector("#app");
const state = {
  dek: null,
  envelope: null,
  payload: null,
  sync: null,
  filter: { type: "all", query: "", folderId: null, tag: null, favorite: false, trash: false },
  selectedId: null,
  draft: null,
  copyToken: null,
  lockTimer: 0,
  totpTimer: 0,
  syncTimer: 0,
  pendingOauth: null,
  device: null,
};

const TYPE_LABEL = { login: "Login", server: "Server", api: "API key", note: "Secure note", totp: "TOTP" };
const FIELDS = {
  login: [["username", "Username", "text"], ["password", "Password", "password"], ["url", "Website", "url"], ["totp", "TOTP secret", "password"]],
  server: [["protocol", "Protocol", "select", ["ssh", "database", "rdp", "ftp", "sftp"]], ["host", "Host", "text"], ["port", "Port", "text"], ["username", "Username", "text"], ["password", "Password", "password"], ["database", "Database", "text"], ["privateKey", "Private key", "textarea"]],
  api: [["service", "Service", "text"], ["username", "Username", "text"], ["token", "Token", "password"]],
  note: [],
  totp: [["issuer", "Issuer", "text"], ["account", "Account", "text"], ["secret", "Secret", "password"], ["algorithm", "Algorithm", "select", ["SHA-1", "SHA-256", "SHA-512"]], ["digits", "Digits", "select", ["6", "8"]], ["period", "Period (seconds)", "text"]],
};

function explain(error) {
  const code = error?.code || "";
  const known = {
    "decrypt-failed": "Wrong master password, or the vault file is damaged.",
    "not-a-vault": "That file is not a Devistic Vault.",
    "unsupported-version": "This vault uses a newer format than this app understands.",
    "different-vault": "That file belongs to a different vault. Nothing was overwritten.",
    "remote-undecryptable": "The other copy could not be decrypted with this master key. Nothing was overwritten.",
    "no-recovery-key": "This vault has no recovery key.",
    "bad-recovery-key": "That recovery key is not valid.",
    "github-conflict": "The remote vault changed while syncing. Try again.",
    "repo-format": "Use a GitHub repo as owner/name.",
  };
  return known[code] || error?.message || "Something went wrong.";
}

function applyTheme(theme) {
  const mode = theme || "system";
  const dark = mode === "dark" || (mode !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  localStorage.setItem("devistic-theme", mode);
}

function bumpActivity() {
  clearTimeout(state.lockTimer);
  if (!state.dek) return;
  const minutes = Number(state.payload?.settings?.autoLockMinutes ?? 5);
  if (!minutes) return;
  state.lockTimer = setTimeout(lock, minutes * 60 * 1000);
}

async function persist() {
  state.envelope = await sealPayload(state.dek, state.payload, state.envelope);
  await idbSet("envelope", state.envelope);
}

async function saveSync(secrets) {
  state.sync = secrets;
  const plain = utf8ToBytes(JSON.stringify(secrets));
  try {
    await idbSet("syncSecrets", await aesGcmEncrypt(state.dek, plain));
  } finally {
    wipe(plain);
  }
}

async function loadSync() {
  const box = await idbGet("syncSecrets");
  if (!box) return { github: null, gdrive: null };
  const plain = await aesGcmDecrypt(state.dek, box);
  try {
    return JSON.parse(bytesToUtf8(plain));
  } finally {
    wipe(plain);
  }
}

function lock() {
  state.dek = null;
  state.payload = null;
  state.sync = null;
  state.draft = null;
  state.selectedId = null;
  state.pendingOauth = null;
  clearTimeout(state.lockTimer);
  clearInterval(state.totpTimer);
  clearInterval(state.syncTimer);
  mountUnlock();
}

function scheduleAutoSync() {
  clearInterval(state.syncTimer);
  if (state.dek && state.payload?.settings?.autoSync) {
    state.syncTimer = setInterval(() => {
      syncAll().catch((error) => toast(explain(error)));
    }, 60_000);
  }
}

function brand() {
  return h("div", { class: "brand" }, [
    h("div", { class: "mark", "aria-hidden": "true" }, [icon("key")]),
    h("div", {}, [h("strong", { text: "Devistic Vault" }), h("div", { class: "muted", text: "On this device" })]),
  ]);
}

function mountCreate() {
  applyTheme(localStorage.getItem("devistic-theme") || "system");
  const error = h("p", { class: "error", "data-testid": "form-error" });
  const password = h("input", { type: "password", required: true, minlength: "10", autocomplete: "new-password", "data-testid": "create-password", spellcheck: "false" });
  const confirm = h("input", { type: "password", required: true, autocomplete: "new-password", "data-testid": "create-confirm", spellcheck: "false" });
  const meter = h("div", { class: "meter", "data-score": "0", "aria-hidden": "true" }, [h("i"), h("i"), h("i"), h("i")]);
  const strength = h("div", { class: "muted", text: "" });
  const weak = h("label", { class: "check", hidden: true }, [h("input", { type: "checkbox", "data-testid": "weak-ack" }), "I understand this master password is easy to guess."]);
  const recovery = h("label", { class: "check" }, [h("input", { type: "checkbox", checked: true, "data-testid": "want-recovery" }), "Create a recovery key and show it once."]);
  const submit = h("button", { class: "btn primary", type: "submit", "data-testid": "create-submit", text: "Create vault" });
  password.addEventListener("input", () => {
    const score = passwordStrength(password.value);
    meter.dataset.score = String(score.score);
    strength.textContent = password.value ? `${score.label} · about ${score.bits} bits` : "";
    weak.hidden = !(password.value.length >= 10 && score.score < 2 && !isCommonPassword(password.value));
  });
  const form = h("form", { "data-devistic-ignore": "true", on: { submit: onSubmit } }, [
    field("Master password", password),
    meter,
    strength,
    weak,
    field("Confirm master password", confirm),
    recovery,
    error,
    h("div", { class: "actions" }, [submit]),
  ]);
  app.replaceChildren(h("main", { class: "auth-screen", "data-testid": "screen-create" }, [
    h("section", { class: "card" }, [
      brand(),
      h("h1", { text: "Create your vault" }),
      h("p", { class: "lede", text: `The master password never leaves this device. ${publicKdfDescription()}. There is no account and no server of ours.` }),
      form,
    ]),
  ]));

  async function onSubmit(event) {
    event.preventDefault();
    error.textContent = "";
    if (password.value.length < 10) {
      error.textContent = "Use at least 10 characters.";
      return;
    }
    if (password.value !== confirm.value) {
      error.textContent = "The passwords do not match.";
      return;
    }
    if (isCommonPassword(password.value)) {
      error.textContent = "That master password is too common.";
      return;
    }
    if (passwordStrength(password.value).score < 2 && !weak.querySelector("input").checked) {
      error.textContent = "Confirm that you want to use a weak master password, or choose a stronger one.";
      weak.hidden = false;
      return;
    }
    submit.disabled = true;
    submit.textContent = "Deriving key…";
    try {
      const payload = emptyPayload();
      const wantRecovery = recovery.querySelector("input").checked;
      payload.recoveryPendingAck = wantRecovery;
      const made = await createVault(password.value, payload, { recovery: wantRecovery });
      state.dek = made.dek;
      state.envelope = made.envelope;
      state.payload = payload;
      state.sync = { github: null, gdrive: null };
      await idbSet("envelope", made.envelope);
      password.value = "";
      confirm.value = "";
      if (made.recoveryKey) mountRecovery(made.recoveryKey);
      else mountVault();
    } catch (err) {
      error.textContent = explain(err);
      submit.disabled = false;
      submit.textContent = "Create vault";
    }
  }
}

async function mountUnlock() {
  const stored = await idbGet("envelope");
  applyTheme(localStorage.getItem("devistic-theme") || "system");
  if (!stored) {
    mountCreate();
    return;
  }
  const error = h("p", { class: "error", "data-testid": "form-error" });
  const password = h("input", { type: "password", required: true, autocomplete: "current-password", "data-testid": "unlock-password", spellcheck: "false" });
  const submit = h("button", { class: "btn primary", type: "submit", "data-testid": "unlock-submit", text: "Unlock" });
  const form = h("form", { "data-devistic-ignore": "true" }, [
    field("Master password", password),
    error,
    h("div", { class: "actions" }, [submit, h("button", { class: "btn ghost", type: "button", "data-testid": "use-recovery", text: "Use recovery key" })]),
  ]);
  const low = kdfWarning(stored);
  app.replaceChildren(h("main", { class: "auth-screen", "data-testid": "screen-unlock" }, [
    h("section", { class: "card" }, [
      brand(),
      h("h1", { text: "Unlock" }),
      h("p", { class: "lede", text: "The vault file stays encrypted. The key exists only in this tab until the timer locks it." }),
      low ? h("p", { class: "banner", text: low }) : null,
      form,
    ]),
  ]));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true;
    submit.textContent = "Checking password…";
    try {
      const opened = await unlockVault(password.value, stored);
      password.value = "";
      await enter(opened);
    } catch (err) {
      error.textContent = explain(err);
      submit.disabled = false;
      submit.textContent = "Unlock";
    }
  });
  form.querySelector("[data-testid=use-recovery]").addEventListener("click", () => mountRecoveryUnlock(stored));
}

function mountRecoveryUnlock(stored) {
  const error = h("p", { class: "error", "data-testid": "form-error" });
  const key = h("textarea", { "data-testid": "recovery-input", spellcheck: "false", autocapitalize: "off" });
  const form = h("form", { "data-devistic-ignore": "true" }, [
    field("Recovery key", key),
    error,
    h("div", { class: "actions" }, [
      h("button", { class: "btn primary", type: "submit", text: "Unlock with recovery key" }),
      h("button", { class: "btn ghost", type: "button", text: "Back", on: { click: () => mountUnlock() } }),
    ]),
  ]);
  app.replaceChildren(h("main", { class: "auth-screen" }, [h("section", { class: "card" }, [brand(), h("h1", { text: "Recovery key" }), form])]));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const opened = await unlockWithRecovery(key.value, stored);
      key.value = "";
      await enter(opened);
    } catch (err) {
      error.textContent = explain(err);
    }
  });
}

async function enter(opened) {
  state.dek = opened.dek;
  state.envelope = opened.envelope;
  state.payload = opened.payload;
  state.sync = await loadSync().catch(() => ({ github: null, gdrive: null }));
  applyTheme(state.payload.settings?.theme || "system");
  if (state.payload.recoveryPendingAck) mountRecovery(null, true);
  else mountVault();
}

function mountRecovery(recoveryKey, pendingOnly = false) {
  const printed = h("div", { class: "recovery-print" }, [
    h("h1", { text: "Devistic Vault recovery key" }),
    h("p", { text: "Anyone with this key and a copy of the vault file can open it. Store it offline." }),
    h("p", { class: "recovery-key", "data-testid": "recovery-key", text: recoveryKey || "The previous key was shown once and is not stored." }),
  ]);
  const ack = h("label", { class: "check" }, [h("input", { type: "checkbox", "data-testid": "recovery-ack" }), "I saved this recovery key somewhere that is not the vault."]);
  const error = h("p", { class: "error", "data-testid": "form-error" });
  const actions = h("div", { class: "actions" });
  if (recoveryKey) {
    actions.append(
      h("button", { class: "btn ghost", type: "button", text: "Download", on: { click: () => download("devistic-vault-recovery.txt", `Devistic Vault recovery key\r\nAnyone with this key and the vault file can open it.\r\n\r\n${recoveryKey}\r\n`, "text/plain") } }),
      h("button", { class: "btn ghost", type: "button", text: "Print", on: { click: () => window.print() } }),
      h("button", { class: "btn primary", type: "button", "data-testid": "recovery-continue", text: "Continue", on: { click: finish } })
    );
  } else {
    actions.append(
      h("button", { class: "btn primary", type: "button", text: "I already saved it", on: { click: finish } }),
      h("button", { class: "btn ghost", type: "button", text: "Create a new key in Settings", on: { click: () => { state.payload.recoveryPendingAck = false; mountSettings(); } } })
    );
  }
  app.replaceChildren(h("main", { class: "auth-screen", "data-testid": "screen-recovery" }, [
    h("section", { class: "card" }, [
      brand(),
      h("h1", { text: pendingOnly ? "Did you save the recovery key?" : "Save the recovery key" }),
      h("p", { class: "lede", text: pendingOnly ? "If you did not save it, create a new one. The old key keeps working until you replace it." : "This is the only time the recovery key is shown. It is not saved in the vault." }),
      printed,
      recoveryKey ? ack : null,
      error,
      actions,
    ]),
  ]));

  async function finish() {
    if (recoveryKey && !ack.querySelector("input").checked) {
      error.textContent = "Confirm that you saved the key, or you can be locked out.";
      return;
    }
    state.payload.recoveryPendingAck = false;
    await persist();
    mountVault();
  }
}

function mountVault() {
  bumpActivity();
  scheduleAutoSync();
  const shell = h("div", { class: "shell", "data-testid": "screen-vault", "data-pane": "list" });
  const sidebar = h("aside", { class: "sidebar" });
  const list = h("section", { class: "list", "data-region": "list" });
  const detail = h("section", { class: "detail", "data-region": "detail" });
  shell.append(sidebar, list, detail);
  app.replaceChildren(shell);
  renderSidebar();
  renderList();
  renderDetail();
}

function renderSidebar() {
  const sidebar = document.querySelector(".sidebar");
  const filters = [
    ["all", "All items", { type: "all", favorite: false, trash: false, folderId: null, tag: null }],
    ["fav", "Favourites", { type: "all", favorite: true, trash: false, folderId: null, tag: null }],
    ["login", "Logins", { type: "login", favorite: false, trash: false, folderId: null, tag: null }],
    ["server", "Servers", { type: "server", favorite: false, trash: false, folderId: null, tag: null }],
    ["api", "API keys", { type: "api", favorite: false, trash: false, folderId: null, tag: null }],
    ["note", "Notes", { type: "note", favorite: false, trash: false, folderId: null, tag: null }],
    ["totp", "TOTP", { type: "totp", favorite: false, trash: false, folderId: null, tag: null }],
    ["trash", "Trash", { type: "all", favorite: false, trash: true, folderId: null, tag: null }],
  ];
  const nav = filters.map(([id, label, patch]) => h("button", {
    class: "nav-btn",
    type: "button",
    "data-testid": `nav-${id}`,
    "aria-current": state.filter.type === patch.type && state.filter.favorite === patch.favorite && state.filter.trash === patch.trash && !state.filter.folderId && !state.filter.tag ? "true" : "false",
    text: label,
    on: { click: () => { state.filter = { ...state.filter, ...patch, query: state.filter.query }; renderSidebar(); renderList(); } },
  }));
  const folders = (state.payload.folders || []).map((folder) => h("button", {
    class: "folder-btn",
    type: "button",
    "aria-current": state.filter.folderId === folder.id ? "true" : "false",
    text: folder.name,
    on: { click: () => { state.filter = { ...state.filter, folderId: folder.id, type: "all", favorite: false, trash: false, tag: null }; renderSidebar(); renderList(); } },
  }));
  const folderName = h("input", { "data-testid": "folder-name", placeholder: "New folder", maxlength: "80" });
  const tags = [...new Set(state.payload.items.filter((item) => !item.deletedAt).flatMap((item) => item.tags || []))].slice(0, 20).map((tag) => h("button", {
    class: "tag-btn", type: "button", text: tag,
    on: { click: () => { state.filter = { ...state.filter, tag, trash: false, favorite: false }; renderSidebar(); renderList(); } },
  }));
  sidebar.replaceChildren(...[
    brand(),
    ...nav,
    h("div", { class: "side-label", text: "Folders" }),
    ...folders,
    h("form", { class: "row", style: "padding:8px", on: { submit: async (event) => {
      event.preventDefault();
      if (!folderName.value.trim()) return;
      createFolder(state.payload, folderName.value);
      folderName.value = "";
      await persist();
      renderSidebar();
    } } }, [folderName, h("button", { class: "btn small", type: "submit", "data-testid": "folder-add", text: "Add" })]),
    tags.length ? h("div", { class: "side-label", text: "Tags" }) : null,
    ...tags,
    h("div", { class: "spacer" }),
    h("button", { class: "btn ghost", type: "button", "data-testid": "nav-settings", text: "Settings", on: { click: () => mountSettings() } }),
    h("button", { class: "btn ghost", type: "button", "data-testid": "lock-button", text: "Lock", on: { click: lock } }),
  ].filter(Boolean));
}

function renderList() {
  const region = document.querySelector("[data-region=list]");
  const items = searchItems(state.payload, state.filter.query, state.filter);
  const search = h("input", { type: "search", placeholder: "Search", "data-testid": "search", value: state.filter.query, autocomplete: "off", spellcheck: "false" });
  search.addEventListener("input", () => {
    state.filter.query = search.value;
    const rows = searchItems(state.payload, state.filter.query, state.filter);
    paintRows(rows);
  });
  const bar = h("div", { class: "topbar" }, [
    search,
    h("button", { class: "btn small", type: "button", "data-testid": "generator-open", text: "Generator", on: { click: openGenerator } }),
    h("button", { class: "btn primary small", type: "button", "data-testid": "new-item", text: "New", on: { click: () => startDraft(state.filter.type !== "all" && !state.filter.trash ? state.filter.type : "login") } }),
  ]);
  const rows = h("div", { "data-region": "rows" });
  region.replaceChildren(bar, rows);
  paintRows(items);

  function paintRows(listItems) {
    if (!listItems.length) {
      rows.replaceChildren(h("p", { class: "empty", text: state.filter.trash ? "Trash is empty." : "No items yet. New stores a login, server, API token, note, or TOTP secret." }));
      return;
    }
    rows.replaceChildren(...listItems.map((item) => {
      const secondary = item.fields?.username || item.fields?.host || item.fields?.service || item.fields?.account || TYPE_LABEL[item.type];
      return h("div", { class: "item-row", "data-testid": "item-row", "data-name": item.name, "aria-current": state.selectedId === item.id ? "true" : "false" }, [
        h("button", { class: "badge", type: "button", title: TYPE_LABEL[item.type], text: TYPE_LABEL[item.type].slice(0, 1), on: { click: () => select(item.id) } }),
        h("button", { type: "button", style: "all:unset;cursor:pointer", on: { click: () => select(item.id) } }, [h("strong", { text: item.name }), h("small", { text: secondary })]),
        h("button", { class: "star", type: "button", "aria-pressed": item.favorite ? "true" : "false", "aria-label": "Favourite", text: item.favorite ? "★" : "☆", on: { click: async () => {
          updateItem(state.payload, item.id, { favorite: !item.favorite });
          await persist();
          renderList();
        } } }),
      ]);
    }));
  }
}

function select(id) {
  state.selectedId = id;
  state.draft = null;
  document.querySelector(".shell")?.setAttribute("data-pane", "detail");
  renderList();
  renderDetail();
}

function startDraft(type) {
  state.selectedId = null;
  state.draft = { type, name: "", folderId: state.filter.folderId, tags: [], favorite: false, fields: {}, notes: "" };
  document.querySelector(".shell")?.setAttribute("data-pane", "detail");
  renderDetail();
}

function renderDetail() {
  clearInterval(state.totpTimer);
  const region = document.querySelector("[data-region=detail]");
  const item = state.draft || state.payload.items.find((entry) => entry.id === state.selectedId);
  if (!item) {
    region.replaceChildren(h("div", { class: "empty" }, [
      h("h2", { text: "Nothing selected" }),
      h("p", { text: "Choose an item or create one. Secrets are decrypted only in this tab." }),
    ]));
    return;
  }
  if (item.deletedAt && !state.draft) {
    region.replaceChildren(h("div", { class: "detail-head" }, [
      h("button", { class: "btn ghost small back", type: "button", text: "Back", on: { click: () => document.querySelector(".shell")?.setAttribute("data-pane", "list") } }),
      h("h2", { text: item.name }),
    ]), h("div", { class: "settings" }, [
      h("p", { text: "This item is in the trash." }),
      h("div", { class: "actions" }, [
        h("button", { class: "btn primary", type: "button", text: "Restore", on: { click: async () => { restoreItem(state.payload, item.id); await persist(); state.filter.trash = false; renderSidebar(); renderList(); renderDetail(); } } }),
        h("button", { class: "btn danger", type: "button", text: "Destroy", on: { click: async () => {
          if (!confirm("Destroy this item on this device? Another device can restore it on the next sync if it still has a copy.")) return;
          destroyItem(state.payload, item.id);
          state.selectedId = null;
          await persist();
          renderList();
          renderDetail();
        } } }),
      ]),
    ]));
    return;
  }
  const form = editorForm(item);
  region.replaceChildren(form);
}

function editorForm(item) {
  const draft = Boolean(state.draft);
  const name = h("input", { "data-testid": "field-name", "data-field": "name", value: item.name === "Untitled" ? "" : item.name || "", required: true, maxlength: "200", autocomplete: "off" });
  const type = h("select", { "data-testid": "field-type", "data-field": "type" }, Object.entries(TYPE_LABEL).map(([value, label]) => h("option", { value, text: label, selected: item.type === value })));
  const folder = h("select", { "data-field": "folder" }, [h("option", { value: "", text: "No folder" }), ...(state.payload.folders || []).map((entry) => h("option", { value: entry.id, text: entry.name, selected: item.folderId === entry.id }))]);
  const tags = h("input", { "data-field": "tags", value: (item.tags || []).join(", "), autocomplete: "off" });
  const favorite = h("input", { type: "checkbox", "data-field": "favorite" });
  favorite.checked = Boolean(item.favorite);
  const notes = h("textarea", { "data-field": "notes", text: item.notes || "" });
  const inputs = {};
  const fieldNodes = (FIELDS[item.type] || []).map(([key, label, kind, options]) => {
    let control;
    if (kind === "select") {
      control = h("select", { "data-field": key, "data-testid": `field-${key}` }, options.map((option) => h("option", { value: option, text: option, selected: (item.fields?.[key] || options[0]) === option })));
    } else if (kind === "textarea") {
      control = h("textarea", { "data-field": key, "data-testid": `field-${key}`, spellcheck: "false", text: item.fields?.[key] || "" });
    } else {
      control = h("input", { type: kind === "password" ? "password" : kind === "url" ? "url" : "text", "data-field": key, "data-testid": `field-${key}`, "data-secret-field": kind === "password" ? key : null, value: item.fields?.[key] || "", autocomplete: "off", spellcheck: "false", autocapitalize: "off" });
    }
    inputs[key] = control;
    if (kind === "password") {
      const show = h("button", { class: "btn ghost small", type: "button", text: "Show", on: { click: () => { control.type = control.type === "password" ? "text" : "password"; show.textContent = control.type === "password" ? "Show" : "Hide"; } } });
      const copy = h("button", { class: "btn ghost small", type: "button", text: "Copy", on: { click: () => copySecret(control.value) } });
      const wrap = h("div", {}, [h("div", { class: "secret-row" }, [control, show, copy]), strengthNode(control)]);
      return field(label, wrap);
    }
    return field(label, control);
  });
  type.addEventListener("change", async () => {
    const data = readEditor(form);
    data.type = type.value;
    if (state.selectedId && !draft) {
      updateItem(state.payload, state.selectedId, data);
      await persist();
      renderSidebar();
      renderList();
      renderDetail();
      return;
    }
    state.draft = { ...(state.draft || {}), ...data, type: type.value };
    renderDetail();
  });
  const totpMount = h("div", { "data-testid": "totp-mount" });
  const form = h("form", { "data-devistic-ignore": "true" }, [
    h("div", { class: "detail-head" }, [
      h("button", { class: "btn ghost small back", type: "button", text: "Back", on: { click: () => document.querySelector(".shell")?.setAttribute("data-pane", "list") } }),
      h("h2", { text: draft ? "New item" : item.name }),
    ]),
    h("div", { class: "settings" }, [
      field("Name", name),
      field("Type", type),
      field("Folder", folder),
      field("Tags", tags),
      h("label", { class: "check" }, [favorite, "Favourite"]),
      ...fieldNodes,
      totpMount,
      field("Notes", notes),
      h("div", { class: "actions" }, [
        h("button", { class: "btn primary", type: "submit", "data-testid": "item-save", text: draft ? "Save item" : "Save changes" }),
        draft ? null : h("button", { class: "btn danger", type: "button", text: "Move to trash", on: { click: async () => {
          trashItem(state.payload, item.id);
          state.selectedId = null;
          await persist();
          renderList();
          renderDetail();
          toast("Moved to trash. You can restore it.");
        } } }),
      ]),
      draft ? null : historyBlock(item),
    ]),
  ]);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = readEditor(form);
    if (draft || !state.selectedId) {
      const created = createItem(data);
      state.payload.items.push(created);
      state.selectedId = created.id;
      state.draft = null;
    } else updateItem(state.payload, state.selectedId, data);
    await persist();
    renderSidebar();
    renderList();
    renderDetail();
    toast("Saved in the encrypted vault.");
  });
  queueMicrotask(() => refreshTotp(form, totpMount));
  form.addEventListener("input", () => refreshTotp(form, totpMount));
  return form;
}

function strengthNode(control) {
  const meter = h("div", { class: "meter", "data-score": "0" }, [h("i"), h("i"), h("i"), h("i")]);
  const text = h("div", { class: "muted" });
  const breach = h("button", { class: "btn ghost small", type: "button", text: "Check breaches" });
  const paint = () => {
    const score = passwordStrength(control.value);
    meter.dataset.score = String(score.score);
    const reused = reusedItemNames(state.payload.items, control.value, state.selectedId);
    text.textContent = control.value ? `${score.label}${reused.length ? ` · also used by ${reused.join(", ")}` : ""}` : "";
  };
  control.addEventListener("input", paint);
  breach.addEventListener("click", async () => {
    if (!state.payload.settings.breachCheck) {
      toast("Breach check is off. Enable it in Settings first. Nothing was sent.");
      return;
    }
    if (!control.value) return;
    breach.disabled = true;
    try {
      const result = await hibpRange(control.value);
      text.textContent = result.count ? `Seen ${result.count.toLocaleString("en-US")} times in public breaches.` : "Not found in the Have I Been Pwned range list.";
    } catch (error) {
      text.textContent = explain(error);
    } finally {
      breach.disabled = false;
    }
  });
  paint();
  return h("div", {}, [meter, text, breach]);
}

function refreshTotp(form, mount) {
  clearInterval(state.totpTimer);
  const secret = form.querySelector("[data-field=secret]")?.value || form.querySelector("[data-field=totp]")?.value;
  if (!secret) {
    mount.replaceChildren();
    return;
  }
  const code = h("b", { "data-testid": "totp-code", text: "…" });
  const remain = h("span", { text: "" });
  mount.replaceChildren(h("div", { class: "totp-box" }, [h("div", {}, [h("div", { class: "muted", text: "Current code", style: "color:#93a4b8" }), code]), remain]));
  const tick = async () => {
    const current = form.querySelector("[data-field=secret]")?.value || form.querySelector("[data-field=totp]")?.value;
    const options = {
      algorithm: form.querySelector("[data-field=algorithm]")?.value || "SHA-1",
      digits: Number(form.querySelector("[data-field=digits]")?.value || 6),
      period: Number(form.querySelector("[data-field=period]")?.value || 30),
    };
    try {
      code.textContent = await totpFromBase32(extractTotpSecret(current), options);
      remain.textContent = `${totpRemaining(options.period)}s`;
    } catch {
      code.textContent = "Invalid secret";
      remain.textContent = "";
    }
  };
  tick();
  state.totpTimer = setInterval(tick, 1000);
}

function readEditor(form) {
  const value = (name) => form.querySelector(`[data-field="${name}"]`)?.value ?? "";
  const fields = {};
  for (const input of form.querySelectorAll("[data-field]")) {
    const key = input.dataset.field;
    if (["name", "type", "folder", "tags", "favorite", "notes"].includes(key)) continue;
    fields[key] = input.value;
  }
  return {
    type: value("type") || "login",
    name: value("name"),
    folderId: value("folder") || null,
    tags: value("tags"),
    favorite: Boolean(form.querySelector("[data-field=favorite]")?.checked),
    notes: value("notes"),
    fields,
  };
}

function historyBlock(item) {
  if (!item.history?.length) return null;
  return h("div", { class: "history" }, [
    h("h3", { text: "History" }),
    h("ul", {}, item.history.map((entry, index) => h("li", {}, [
      h("span", { text: `${entry.item?.name || "Previous"} · ${entry.at || entry.item?.updatedAt || ""}` }),
      h("button", { class: "btn ghost small", type: "button", text: "Restore", on: { click: async () => {
        restoreHistory(state.payload, item.id, index);
        await persist();
        renderList();
        renderDetail();
      } } }),
    ]))),
  ]);
}

function openGenerator() {
  const length = h("input", { type: "number", min: "8", max: "128", value: "20", "data-testid": "generator-length" });
  const symbols = h("input", { type: "checkbox" });
  symbols.checked = true;
  const output = h("input", { readonly: true, "data-testid": "generator-output", spellcheck: "false" });
  const dialog = h("dialog", { class: "modal", "data-testid": "generator" });
  const make = () => {
    output.value = generatePassword({ length: Number(length.value), symbols: symbols.checked, avoidAmbiguous: true });
  };
  dialog.append(
    h("h2", { text: "Password generator" }),
    h("p", { class: "help", text: "Generated in this tab with the Web Crypto random source." }),
    field("Length", length),
    h("label", { class: "check" }, [symbols, "Include symbols"]),
    field("Password", output),
    h("div", { class: "actions" }, [
      h("button", { class: "btn ghost", type: "button", text: "Regenerate", on: { click: make } }),
      h("button", { class: "btn ghost", type: "button", text: "Copy", on: { click: () => copySecret(output.value) } }),
      h("button", { class: "btn primary", type: "button", text: "Use in open item", on: { click: () => {
        const target = document.querySelector("[data-secret-field=password], [data-secret-field=token]");
        if (target) {
          target.value = output.value;
          target.dispatchEvent(new Event("input", { bubbles: true }));
        }
        dialog.close();
      } } }),
      h("button", { class: "btn ghost", type: "button", "data-testid": "generator-close", text: "Close", on: { click: () => dialog.close() } }),
    ])
  );
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
  make();
}

async function copySecret(value) {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    toast("Clipboard permission was denied.");
    return;
  }
  const seconds = Number(state.payload?.settings?.clipboardClearSeconds) || 0;
  toast(seconds ? `Copied. It will be cleared in ${seconds}s if it is still there.` : "Copied.");
  if (!seconds) return;
  const token = {};
  state.copyToken = token;
  setTimeout(async () => {
    if (state.copyToken !== token) return;
    try {
      const current = await navigator.clipboard.readText();
      if (current === value) await navigator.clipboard.writeText("");
    } catch {
      try { await navigator.clipboard.writeText(""); } catch { /* Clipboard clear is best-effort. */ }
    }
  }, seconds * 1000);
}

function mountSettings() {
  clearInterval(state.totpTimer);
  const settings = state.payload.settings;
  const root = h("main", { class: "shell", "data-testid": "screen-settings", "data-pane": "settings", style: "grid-template-columns:240px 1fr" });
  const sidebar = h("aside", { class: "sidebar" });
  const page = h("section", { class: "detail settings" });
  root.append(sidebar, page);
  app.replaceChildren(root);
  sidebar.replaceChildren(brand(), h("button", { class: "btn ghost", type: "button", text: "Back to vault", on: { click: () => mountVault() } }), h("button", { class: "btn ghost", type: "button", "data-testid": "lock-button", text: "Lock", on: { click: lock } }));
  page.append(h("h2", { text: "Settings" }), securitySection(settings), syncSection(), importExportSection(), aboutSection());
}

function securitySection(settings) {
  const lockMin = selectNumbers([1, 5, 15, 30, 60, 0], settings.autoLockMinutes, { 0: "Never" });
  const clip = selectNumbers([10, 20, 30, 60, 0], settings.clipboardClearSeconds, { 0: "Never" });
  const theme = h("select", {}, ["system", "light", "dark"].map((value) => h("option", { value, text: value, selected: (settings.theme || "system") === value })));
  const breach = h("input", { type: "checkbox", "data-testid": "breach-check" });
  breach.checked = settings.breachCheck === true;
  const auto = h("input", { type: "checkbox" });
  auto.checked = settings.autoSync === true;
  const current = h("input", { type: "password", autocomplete: "current-password", spellcheck: "false" });
  const next = h("input", { type: "password", autocomplete: "new-password", spellcheck: "false" });
  const again = h("input", { type: "password", autocomplete: "new-password", spellcheck: "false" });
  const message = h("p", { class: "error" });
  return h("section", {}, [
    h("h3", { text: "Security" }),
    field("Auto-lock (minutes)", lockMin),
    field("Clear clipboard after (seconds)", clip),
    field("Theme", theme),
    h("label", { class: "check" }, [breach, "Allow breach checks. Only the first 5 characters of a SHA-1 hash are sent, and only when you press Check breaches."]),
    h("label", { class: "check" }, [auto, "Sync every minute while unlocked, for each connection you have set up."]),
    h("button", { class: "btn primary", type: "button", text: "Save preferences", on: { click: async () => {
      state.payload.settings = {
        ...state.payload.settings,
        autoLockMinutes: Number(lockMin.value),
        clipboardClearSeconds: Number(clip.value),
        theme: theme.value,
        breachCheck: breach.checked,
        autoSync: auto.checked,
        updatedAt: new Date().toISOString(),
      };
      applyTheme(theme.value);
      await persist();
      scheduleAutoSync();
      bumpActivity();
      toast("Preferences saved.");
    } } }),
    h("h3", { text: "Change master password" }),
    h("p", { class: "help", text: "This re-wraps the same data key. Items are not re-encrypted one by one. The recovery key keeps working." }),
    field("Current password", current),
    field("New password", next),
    field("Confirm new password", again),
    message,
    h("button", { class: "btn", type: "button", text: "Change password", on: { click: async () => {
      message.textContent = "";
      if (next.value.length < 10 || next.value !== again.value || isCommonPassword(next.value)) {
        message.textContent = "Use at least 10 characters, avoid a common password, and make the confirmation match.";
        return;
      }
      try {
        const changed = await changePasswordWithCurrent(state.envelope, current.value, next.value);
        state.dek = changed.dek;
        state.envelope = await sealPayload(changed.dek, state.payload, changed.envelope);
        await idbSet("envelope", state.envelope);
        current.value = "";
        next.value = "";
        again.value = "";
        toast("Master password changed.");
      } catch (error) {
        message.textContent = explain(error);
      }
    } } }),
    h("h3", { text: "Recovery key" }),
    h("div", { class: "actions" }, [
      h("button", { class: "btn ghost", type: "button", text: "Create a new recovery key", on: { click: rotateRecovery } }),
      h("button", { class: "btn danger", type: "button", text: "Remove recovery key", on: { click: async () => {
        if (!confirm("Remove the recovery key? The master password will be the only way in.")) return;
        const currentPassword = prompt("Confirm your master password");
        if (!currentPassword) return;
        try {
          await unlockVault(currentPassword, state.envelope);
          state.envelope = await removeRecoveryKey(state.envelope, state.dek);
          await idbSet("envelope", state.envelope);
          toast("Recovery key removed.");
        } catch (error) {
          toast(explain(error));
        }
      } } }),
    ]),
  ]);
}

async function rotateRecovery() {
  const currentPassword = prompt("Confirm your master password to create a new recovery key");
  if (!currentPassword) return;
  try {
    const rotated = await setRecoveryWithPassword(state.envelope, currentPassword);
    state.envelope = await sealPayload(state.dek, state.payload, rotated.envelope);
    state.payload.recoveryPendingAck = true;
    await idbSet("envelope", state.envelope);
    mountRecovery(rotated.recoveryKey);
  } catch (error) {
    toast(explain(error));
  }
}

function selectNumbers(values, current, labels) {
  return h("select", {}, values.map((value) => h("option", { value: String(value), text: labels[value] || String(value), selected: Number(current) === value })));
}

function syncSection() {
  const status = h("p", { class: "help", "data-testid": "sync-status", text: "Sync moves the encrypted file only." });
  const repo = h("input", { "data-testid": "github-repo", value: state.sync?.github?.repo || "", placeholder: "owner/private-repo", autocomplete: "off", spellcheck: "false" });
  const token = h("input", { type: "password", "data-testid": "github-token", placeholder: state.sync?.github?.token ? "A token is saved" : "Fine-grained token", autocomplete: "off", spellcheck: "false" });
  const branch = h("input", { value: state.sync?.github?.branch || "main", spellcheck: "false" });
  const clientId = h("input", { "data-testid": "google-client", value: state.sync?.gdrive?.clientId || "", placeholder: "xxxx.apps.googleusercontent.com", autocomplete: "off", spellcheck: "false" });
  const deviceClient = h("input", { placeholder: "GitHub OAuth app client id", autocomplete: "off", spellcheck: "false" });
  const deviceBox = h("div", { class: "help" });
  const redirect = `${location.origin}/oauth.html`;
  return h("section", {}, [
    h("h3", { text: "Sync" }),
    status,
    h("h3", { text: "Local file, Syncthing, or Dropbox" }),
    h("p", { class: "help", text: "Link a file inside a folder those tools already sync. The file is ciphertext. If two copies diverge, use Merge encrypted file so the older item is kept in history." }),
    h("div", { class: "actions" }, [
      h("button", { class: "btn", type: "button", text: "Link a vault file", on: { click: linkFile } }),
      h("button", { class: "btn ghost", type: "button", text: "Sync linked file", on: { click: () => runSync("file") } }),
      h("button", { class: "btn ghost", type: "button", "data-testid": "download-vault", text: "Download encrypted file", on: { click: () => download(VAULT_FILENAME, JSON.stringify(state.envelope)) } }),
      h("button", { class: "btn ghost", type: "button", text: "Forget linked file", on: { click: async () => { await idbClearHandle(); toast("Forgot the linked file. The vault in this browser is unchanged."); } } }),
    ]),
    h("h3", { text: "Private GitHub repo" }),
    h("p", { class: "help", text: "Create an empty private repo. Make a fine-grained token with Contents: Read and write on that repo only. The token is encrypted in this browser and is not written into the synced vault file." }),
    field("Repository", repo),
    field("Token", token),
    field("Branch", branch),
    h("div", { class: "actions" }, [
      h("button", { class: "btn", type: "button", text: "Save GitHub and sync", on: { click: saveGithub } }),
      h("button", { class: "btn ghost", type: "button", text: "Remove GitHub", on: { click: async () => { await saveSync({ ...state.sync, github: null }); token.value = ""; repo.value = ""; toast("Removed the GitHub token from this browser."); } } }),
    ]),
    h("p", { class: "help", text: "Device login is optional and asks GitHub for the broad repo scope, because device flow cannot request a fine-grained contents permission. A fine-grained token is the tighter choice. Device login needs this local server." }),
    field("OAuth client id", deviceClient),
    h("button", { class: "btn ghost", type: "button", text: "Start device login", on: { click: () => startDevice(deviceClient.value, deviceBox) } }),
    deviceBox,
    h("h3", { text: "Google Drive app data" }),
    h("p", { class: "help", text: `In Google Cloud Console, enable the Drive API, configure the OAuth consent screen, add yourself as a test user, and create a Web application client. Add this exact redirect URI: ${redirect}. Paste the client id, not a secret. The scope is drive.appdata, which is hidden app storage, not your Drive files. Token exchange from a purely static host is blocked by Google; run the local server for that step.` }),
    field("Redirect URI", h("input", { readonly: true, value: redirect })),
    field("Client id", clientId),
    h("div", { class: "actions" }, [
      h("button", { class: "btn", type: "button", "data-testid": "google-connect", text: "Connect Google Drive", on: { click: () => connectGoogle(clientId.value.trim()) } }),
      h("button", { class: "btn ghost", type: "button", text: "Sync Drive", on: { click: () => runSync("gdrive") } }),
      h("button", { class: "btn ghost", type: "button", text: "Disconnect Drive", on: { click: async () => { await saveSync({ ...state.sync, gdrive: null }); toast("Removed the Drive token from this browser."); } } }),
    ]),
    h("div", { class: "actions" }, [h("button", { class: "btn primary", type: "button", "data-testid": "sync-now", text: "Sync everything configured", on: { click: () => runSync("all") } })]),
  ]);

  async function saveGithub() {
    try {
      parseGithubRepo(repo.value);
      const nextToken = token.value || state.sync?.github?.token;
      if (!nextToken) throw new Error("Paste a token.");
      await saveSync({ ...state.sync, github: { repo: repo.value.trim(), token: nextToken, branch: branch.value.trim() || "main" } });
      token.value = "";
      await runSync("github");
    } catch (error) {
      status.textContent = explain(error);
    }
  }
}

async function linkFile() {
  if (!window.showSaveFilePicker) {
    toast("This browser cannot link a file. Download the encrypted file and put it in the synced folder.");
    return;
  }
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: VAULT_FILENAME,
      types: [{ description: "Devistic Vault", accept: { "application/json": [".json"] } }],
    });
    await idbSetHandle(handle);
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(state.envelope));
    await writable.close();
    toast("Linked the encrypted vault file.");
  } catch (error) {
    if (error?.name !== "AbortError") toast(explain(error));
  }
}

async function runSync(which) {
  const status = document.querySelector("[data-testid=sync-status]");
  try {
    const reports = await syncAll(which);
    if (status) status.textContent = reports.join(" ");
    toast(reports.join(" "));
    renderSidebar();
    const list = document.querySelector("[data-region=list]");
    if (list) renderList();
  } catch (error) {
    if (status) status.textContent = explain(error);
    toast(explain(error));
  }
}

async function syncAll(which = "all") {
  const reports = [];
  if (which === "all" || which === "file") {
    const handle = await idbGetHandle();
    if (handle) reports.push(await syncFile(handle));
    else if (which === "file") throw new Error("No vault file is linked.");
  }
  if ((which === "all" || which === "github") && state.sync?.github?.token) reports.push(await syncGithub());
  else if (which === "github") throw new Error("GitHub is not set up.");
  if ((which === "all" || which === "gdrive") && state.sync?.gdrive?.refreshToken) reports.push(await syncDrive());
  else if (which === "gdrive") throw new Error("Google Drive is not connected.");
  if (!reports.length) return ["Nothing is configured to sync."];
  return reports;
}

async function syncFile(handle) {
  if (handle.queryPermission && (await handle.queryPermission({ mode: "readwrite" })) !== "granted") {
    if ((await handle.requestPermission({ mode: "readwrite" })) !== "granted") throw new Error("File permission was not granted.");
  }
  const text = await (await handle.getFile()).text();
  const shouldWrite = text.trim() ? await absorbRemote(JSON.parse(text)) : true;
  if (!shouldWrite) return "Local file already matched.";
  const writable = await handle.createWritable();
  await writable.write(JSON.stringify(state.envelope));
  await writable.close();
  return "Local file synced.";
}

async function syncGithub() {
  const github = state.sync.github;
  let remote = await githubReadVault({ token: github.token, repo: github.repo, branch: github.branch || "main" });
  if (!remote.exists) {
    await githubWriteVault({ token: github.token, repo: github.repo, branch: github.branch || "main", text: JSON.stringify(state.envelope) });
    return "Uploaded a new encrypted file.";
  }
  let upload = await absorbRemote(JSON.parse(remote.text));
  if (!upload) return "GitHub already matched.";
  try {
    await githubWriteVault({ token: github.token, repo: github.repo, branch: github.branch || "main", sha: remote.sha, text: JSON.stringify(state.envelope) });
  } catch (error) {
    if (error.code !== "github-conflict") throw error;
    remote = await githubReadVault({ token: github.token, repo: github.repo, branch: github.branch || "main" });
    upload = await absorbRemote(JSON.parse(remote.text));
    if (upload) await githubWriteVault({ token: github.token, repo: github.repo, branch: github.branch || "main", sha: remote.sha, text: JSON.stringify(state.envelope) });
  }
  return "GitHub synced.";
}

async function syncDrive() {
  const accessToken = await driveAccess();
  const found = await gdriveFind({ accessToken });
  let upload = true;
  if (found.file) upload = await absorbRemote(JSON.parse(await gdriveRead({ accessToken, fileId: found.file.id })));
  if (upload) await gdriveWrite({ accessToken, fileId: found.file?.id || null, text: JSON.stringify(state.envelope) });
  const extra = found.extra ? " More than one vault file was in app data; the newest was used." : "";
  return upload ? `Drive synced.${extra}` : `Drive already matched.${extra}`;
}

async function absorbRemote(remoteEnv) {
  if (remoteEnv?.id !== state.envelope.id) {
    const error = new Error("different-vault");
    error.code = "different-vault";
    throw error;
  }
  let remotePayload;
  try {
    remotePayload = await openPayload(state.dek, remoteEnv);
  } catch (error) {
    if (error.code === "decrypt-failed") {
      const wrapped = new Error("remote-undecryptable");
      wrapped.code = "remote-undecryptable";
      throw wrapped;
    }
    throw error;
  }
  const merged = mergePayloads(state.payload, remotePayload);
  const secrets = pickEnvelopeSecrets(state.envelope, remoteEnv);
  const mergedCanon = canonicalPayload(merged.payload);
  const localChanged = mergedCanon !== canonicalPayload(state.payload)
    || JSON.stringify(secrets.kdf) !== JSON.stringify(state.envelope.kdf)
    || JSON.stringify(secrets.wrappedDek) !== JSON.stringify(state.envelope.wrappedDek);
  const remoteDiffers = mergedCanon !== canonicalPayload(remotePayload)
    || JSON.stringify(secrets.kdf) !== JSON.stringify(remoteEnv.kdf)
    || JSON.stringify(secrets.wrappedDek) !== JSON.stringify(remoteEnv.wrappedDek);
  if (localChanged) {
    state.payload = merged.payload;
    state.envelope = await sealPayload(state.dek, state.payload, secrets);
    await idbSet("envelope", state.envelope);
    if (merged.archived) toast(`Kept ${merged.archived} older item version(s) in history.`);
  }
  return remoteDiffers;
}

async function driveAccess() {
  const drive = state.sync.gdrive;
  if (drive.accessToken && drive.expiresAt > Date.now() + 30_000) return drive.accessToken;
  const data = await googleToken({ grant_type: "refresh_token", refresh_token: drive.refreshToken, client_id: drive.clientId });
  drive.accessToken = data.access_token;
  drive.expiresAt = Date.now() + (Number(data.expires_in) || 3600) * 1000;
  if (data.refresh_token) drive.refreshToken = data.refresh_token;
  await saveSync(state.sync);
  return drive.accessToken;
}

async function connectGoogle(clientId) {
  if (!clientId) {
    toast("Paste the OAuth client id first.");
    return;
  }
  const verifier = randomVerifier();
  const stateToken = randomVerifier();
  const challenge = await codeChallenge(verifier);
  const redirectUri = `${location.origin}/oauth.html`;
  state.pendingOauth = { verifier, state: stateToken, clientId, redirectUri };
  const url = googleAuthUrl({ clientId, redirectUri, state: stateToken, challenge });
  const popup = window.open(url, "devistic-oauth", "width=480,height=720");
  if (!popup) toast("The browser blocked the sign-in window.");
}

async function onOauthMessage(event) {
  if (event.origin !== location.origin) return;
  if (event.data?.source !== "devistic-vault-oauth" || !state.pendingOauth) return;
  if (event.data.state !== state.pendingOauth.state) return;
  const pending = state.pendingOauth;
  state.pendingOauth = null;
  if (event.data.error || !event.data.code) {
    toast(event.data.error || "Google did not return a code.");
    return;
  }
  try {
    const data = await googleToken({
      grant_type: "authorization_code",
      code: event.data.code,
      client_id: pending.clientId,
      redirect_uri: pending.redirectUri,
      code_verifier: pending.verifier,
    });
    await saveSync({
      ...state.sync,
      gdrive: {
        clientId: pending.clientId,
        refreshToken: data.refresh_token || state.sync?.gdrive?.refreshToken || "",
        accessToken: data.access_token,
        expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      },
    });
    if (!state.sync.gdrive.refreshToken) toast("Google did not return a refresh token. Remove the app's Drive access and connect again.");
    else {
      toast("Drive connected.");
      await runSync("gdrive");
    }
  } catch (error) {
    toast(explain(error));
  }
}

async function googleToken(body) {
  try {
    const response = await fetch("/_devistic/google/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Devistic-Vault": "1" },
      body: JSON.stringify(body),
    });
    if (response.status !== 404) {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error_description || data.error || "Google token request failed.");
      return data;
    }
  } catch (error) {
    if (error.message && !/failed to fetch/i.test(error.message)) throw error;
  }
  try {
    return await postForm("https://oauth2.googleapis.com/token", {
      grant_type: body.grant_type,
      code: body.code || "",
      client_id: body.client_id,
      redirect_uri: body.redirect_uri || "",
      code_verifier: body.code_verifier || "",
      refresh_token: body.refresh_token || "",
    });
  } catch {
    throw new Error("Google blocked the token exchange in this page. Run node server/local-server.mjs and connect again.");
  }
}

async function startDevice(clientId, box) {
  if (!clientId.trim()) {
    box.textContent = "Paste a GitHub OAuth app client id. Prefer a fine-grained token instead.";
    return;
  }
  const response = await fetch("/_devistic/github/device", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Devistic-Vault": "1" },
    body: JSON.stringify({ action: "start", client_id: clientId.trim() }),
  });
  if (response.status === 404) {
    box.textContent = "Device login needs the local server. A fine-grained token works from any host.";
    return;
  }
  const data = await response.json();
  if (!response.ok || data.error) {
    box.textContent = data.error_description || "GitHub refused the device login.";
    return;
  }
  state.device = data;
  box.replaceChildren(
    h("p", { text: `Enter ${data.user_code} at ${data.verification_uri}` }),
    h("button", { class: "btn small", type: "button", text: "I entered the code", on: { click: () => pollDevice(clientId.trim(), box) } })
  );
}

async function pollDevice(clientId, box) {
  const response = await fetch("/_devistic/github/device", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Devistic-Vault": "1" },
    body: JSON.stringify({ action: "poll", client_id: clientId, device_code: state.device?.device_code }),
  });
  const data = await response.json();
  if (data.access_token) {
    await saveSync({ ...state.sync, github: { ...(state.sync.github || {}), repo: state.sync.github?.repo || "", token: data.access_token, branch: state.sync.github?.branch || "main" } });
    state.device = null;
    box.textContent = "Device login succeeded. The token is encrypted in this browser. Set the repository name and sync. This token can see all your private repos.";
    return;
  }
  box.append(h("p", { text: data.error_description || data.error || "Still waiting for approval." }));
}

function importExportSection() {
  const file = h("input", { type: "file", accept: ".json,.csv,application/json,text/csv" });
  const merge = h("input", { type: "file", accept: "application/json,.json", "data-testid": "merge-file" });
  const phrase = h("input", { "data-testid": "export-phrase", autocomplete: "off", spellcheck: "false", placeholder: "Type EXPORT" });
  const confirmButton = h("button", { class: "btn danger", type: "button", "data-testid": "export-confirm", text: "Download plaintext CSV", disabled: true });
  phrase.addEventListener("input", () => { confirmButton.disabled = phrase.value !== "EXPORT"; });
  confirmButton.addEventListener("click", () => {
    if (phrase.value !== "EXPORT") return;
    download("devistic-vault-plaintext.csv", exportCsv(state.payload), "text/csv");
    phrase.value = "";
    confirmButton.disabled = true;
    toast("Plaintext CSV downloaded. Delete it when you are done.");
  });
  file.addEventListener("change", async () => {
    const picked = file.files?.[0];
    if (!picked) return;
    try {
      const text = await picked.text();
      if (text.includes('"format": "devistic-vault"') || text.includes('"format":"devistic-vault"')) {
        await absorbRemote(JSON.parse(text));
        toast("Merged the encrypted vault.");
      } else {
        const result = importText(text);
        const names = new Map((state.payload.folders || []).map((folder) => [folder.name, folder.id]));
        for (const folder of result.folders) {
          if (!names.has(folder.name)) names.set(folder.name, createFolder(state.payload, folder.name).id);
        }
        const idMap = new Map(result.folders.map((folder) => [folder.id, names.get(folder.name)]));
        let added = 0;
        for (const item of result.items) {
          item.folderId = idMap.get(item.folderId) || null;
          const duplicate = state.payload.items.some((existing) => !existing.deletedAt && existing.type === item.type && existing.name === item.name && existing.fields?.username === item.fields?.username && (existing.fields?.url || "") === (item.fields?.url || ""));
          if (duplicate) continue;
          state.payload.items.push(item);
          added += 1;
        }
        await persist();
        toast(`Imported ${added} item(s). ${result.warnings.join(" ")}`);
      }
      mountSettings();
    } catch (error) {
      toast(explain(error));
    } finally {
      file.value = "";
    }
  });
  merge.addEventListener("change", async () => {
    const picked = merge.files?.[0];
    if (!picked) return;
    try {
      await absorbRemote(JSON.parse(await picked.text()));
      toast("Merged the encrypted file.");
      mountSettings();
    } catch (error) {
      toast(explain(error));
    } finally {
      merge.value = "";
    }
  });
  return h("section", {}, [
    h("h3", { text: "Import and export" }),
    h("p", { class: "help", text: "Import reads a Bitwarden unencrypted JSON export, a Chrome or Firefox CSV, or a KeePass CSV. Payment cards are skipped. Encrypted vault files are merged instead of imported as plaintext." }),
    field("Import a file", file),
    field("Merge an encrypted vault file", merge),
    h("div", { class: "warn" }, [
      h("strong", { text: "Plaintext CSV is not encrypted." }),
      h("p", { text: "It contains passwords and tokens in the clear. Anyone who gets the file can read them. Type EXPORT to download it, then delete the file." }),
      phrase,
      confirmButton,
    ]),
  ]);
}

function aboutSection() {
  const warning = state.envelope ? kdfWarning(state.envelope) : "";
  return h("section", {}, [
    h("h3", { text: "About this vault" }),
    h("p", { class: "help", text: `${publicKdfDescription()}. Vault id ${state.envelope?.id || ""}. This app has no telemetry and has not been independently audited.` }),
    warning ? h("p", { class: "banner", text: warning }) : null,
    h("p", { class: "help", text: `New vaults refuse fewer than ${PBKDF2_ITERATIONS.toLocaleString("en-US")} PBKDF2 iterations.` }),
  ]);
}

document.addEventListener("pointerdown", bumpActivity, true);
document.addEventListener("keydown", (event) => {
  bumpActivity();
  if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
    event.preventDefault();
    document.querySelector("[data-testid=search]")?.focus();
  }
}, true);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  const theme = state.payload?.settings?.theme || localStorage.getItem("devistic-theme") || "system";
  if (theme === "system") applyTheme("system");
});
window.addEventListener("message", onOauthMessage);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

const params = new URLSearchParams(location.search);
if (params.has("code") || params.has("error")) history.replaceState({}, "", location.pathname);
mountUnlock();
