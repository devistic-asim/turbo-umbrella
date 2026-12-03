import { h, renderAccount, send } from "./account.js";

const root = document.querySelector("#root");

async function draw() {
  const status = await send({ type: "get-status" });
  const pending = await send({ type: "get-pending" });
  root.replaceChildren(h("h1", { text: "Review before saving" }), h("p", { class: "muted", text: "Nothing is written until you press Save." }));
  if (!status?.hasVault || status.locked) {
    const account = h("div");
    root.append(h("p", { class: "banner", text: status?.hasVault ? "Unlock to edit this login. The fields stay here and are not saved yet." : "Create a vault to save this login." }), account);
    await renderAccount(account, { showList: false, onReady: () => draw() });
    return;
  }
  if (!pending?.ok) {
    root.append(h("p", { class: "error", text: pending?.error || "Nothing is waiting." }));
    return;
  }
  const capture = pending.capture;
  const name = h("input", { "data-testid": "review-name", value: capture.name || "" });
  const url = h("input", { "data-testid": "review-url", value: capture.url || "" });
  const username = h("input", { "data-testid": "review-username", value: capture.username || "", autocomplete: "off" });
  const password = h("input", { type: "password", "data-testid": "review-password", value: capture.password || "", autocomplete: "off", spellcheck: "false" });
  const notes = h("textarea", { "data-testid": "review-notes" });
  const error = h("p", { class: "error", "data-testid": "form-error" });
  const extra = capture.extraPassword && capture.extraPassword !== capture.password
    ? h("p", { class: "banner", text: "Two different passwords were on the form. The field below uses the new one. You can replace it before saving." })
    : null;
  root.append(h("section", {}, [
    extra,
    h("label", {}, ["Name", name]),
    h("label", {}, ["Website", url]),
    h("label", {}, ["Username", username]),
    h("label", {}, ["Password", password, h("button", { type: "button", text: "Show", on: { click: () => { password.type = password.type === "password" ? "text" : "password"; } } })]),
    h("label", {}, ["Notes", notes]),
    error,
    h("button", { class: "primary", type: "button", "data-testid": "review-save", text: "Save", on: { click: save } }),
    h("button", { type: "button", text: "Cancel", on: { click: async () => { await send({ type: "clear-pending" }); location.href = "popup.html"; } } }),
  ]));

  async function save() {
    error.textContent = "";
    const result = await send({
      type: "save-login",
      item: { name: name.value, url: url.value, username: username.value, password: password.value, notes: notes.value },
    });
    if (!result?.ok) {
      error.textContent = result?.error === "decrypt-failed" ? "The vault is locked." : (result?.error || "Save failed.");
      if (result?.error === "Unlock the vault first.") draw();
      return;
    }
    root.replaceChildren(
      h("h1", { text: "Saved to the vault" }),
      h("p", { "data-testid": "save-success", text: `${result.name} is encrypted in this browser.` }),
      h("button", { class: "primary", type: "button", "data-testid": "lock-button", text: "Lock", on: { click: async () => { await send({ type: "lock" }); location.href = "popup.html"; } } }),
      h("button", { type: "button", text: "Open the vault", on: { click: () => { location.href = "popup.html"; } } })
    );
  }
}

draw();
