export function h(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "on") {
      for (const [event, fn] of Object.entries(value)) node.addEventListener(event, fn);
    } else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of [].concat(children)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function send(message) {
  return chrome.runtime.sendMessage(message);
}

export async function renderAccount(container, { showList = false, onReady = null } = {}) {
  container.dataset.account = "true";
  container.dataset.showList = showList ? "true" : "false";
  container._onReady = onReady;
  const status = await send({ type: "get-status" });
  container.replaceChildren();
  if (!status?.hasVault) {
    container.append(createForm());
    return;
  }
  if (status.locked) {
    container.append(unlockForm());
    return;
  }
  const block = h("section");
  block.append(h("p", { text: "Vault unlocked." }), h("button", { class: "danger", type: "button", "data-testid": "lock-button", text: "Lock", on: { click: async () => { await send({ type: "lock" }); renderAccount(container, { showList }); } } }));
  if (showList) {
    const listed = await send({ type: "list-items" });
    if (listed?.items?.length) {
      for (const item of listed.items) {
        block.append(h("div", { class: "item", "data-testid": "vault-item", "data-name": item.name }, [
          h("strong", { text: item.name }),
          h("div", { class: "muted", text: item.username || item.url || item.type }),
        ]));
      }
    } else block.append(h("p", { class: "muted", text: "No items yet." }));
  }
  container.append(block);
}

function createForm() {
  const password = h("input", { type: "password", "data-testid": "setup-password", autocomplete: "new-password", spellcheck: "false" });
  const confirm = h("input", { type: "password", "data-testid": "setup-confirm", autocomplete: "new-password", spellcheck: "false" });
  const error = h("p", { class: "error", "data-testid": "form-error" });
  const button = h("button", { class: "primary", type: "button", "data-testid": "setup-create", text: "Create vault" });
  button.addEventListener("click", async () => {
    error.textContent = "";
    if (password.value.length < 10) {
      error.textContent = "Use at least 10 characters.";
      return;
    }
    if (password.value !== confirm.value) {
      error.textContent = "The passwords do not match.";
      return;
    }
    button.disabled = true;
    button.textContent = "Deriving key…";
    const result = await send({ type: "create-vault", password: password.value });
    password.value = "";
    confirm.value = "";
    if (!result?.ok) {
      error.textContent = result?.error || "Could not create the vault.";
      button.disabled = false;
      button.textContent = "Create vault";
      return;
    }
    showRecovery(button.closest("section").parentElement, result.recoveryKey);
  });
  return h("section", {}, [
    h("h2", { text: "Create a vault" }),
    h("p", { class: "muted", text: "PBKDF2-SHA256, 600,000 iterations, then AES-256-GCM. The recovery key is shown once." }),
    h("label", {}, ["Master password", password]),
    h("label", {}, ["Confirm", confirm]),
    error,
    button,
  ]);
}

function showRecovery(container, recoveryKey) {
  const ack = h("input", { type: "checkbox", "data-testid": "recovery-ack" });
  const error = h("p", { class: "error" });
  container.replaceChildren(h("section", {}, [
    h("h2", { text: "Save the recovery key" }),
    h("p", { class: "recovery", "data-testid": "recovery-key", text: recoveryKey || "" }),
    h("label", { class: "check" }, [ack, "I saved this recovery key outside the vault."]),
    error,
    h("button", { class: "primary", type: "button", "data-testid": "recovery-continue", text: "Continue", on: { click: async () => {
      if (!ack.checked) {
        error.textContent = "Confirm that you saved the key.";
        return;
      }
      await send({ type: "ack-recovery" });
      const host = container.closest?.("[data-account]") || container;
      if (host._onReady) host._onReady();
      else renderAccount(host, { showList: host.dataset.showList === "true" });
    } } }),
  ]));
}

function unlockForm() {
  const password = h("input", { type: "password", "data-testid": "unlock-password", autocomplete: "current-password", spellcheck: "false" });
  const error = h("p", { class: "error", "data-testid": "form-error" });
  const button = h("button", { class: "primary", type: "button", "data-testid": "unlock-submit", text: "Unlock" });
  button.addEventListener("click", async () => {
    button.disabled = true;
    const result = await send({ type: "unlock", password: password.value });
    password.value = "";
    if (!result?.ok) {
      error.textContent = result?.error === "decrypt-failed" ? "Wrong master password, or the vault is damaged." : (result?.error || "Unlock failed.");
      button.disabled = false;
      return;
    }
    const host = button.closest("[data-account]");
    if (host?._onReady) host._onReady();
    else if (host) renderAccount(host, { showList: host.dataset.showList === "true" });
  });
  return h("section", {}, [h("h2", { text: "Unlock" }), h("label", {}, ["Master password", password]), error, button]);
}
