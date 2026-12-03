import { h, renderAccount, send } from "./account.js";

const root = document.querySelector("#root");
const account = h("div");
const prefs = h("section");
root.append(
  h("h1", { text: "Devistic Vault" }),
  h("p", { class: "muted", text: "The vault in this extension is encrypted on this device. Move it with an encrypted export, or use the web app's sync with the same file format." }),
  account,
  prefs
);
renderAccount(account, { showList: true });
drawPrefs();

async function drawPrefs() {
  const status = await send({ type: "get-status" });
  const offer = h("input", { type: "checkbox", "data-testid": "offer-save" });
  offer.checked = status.offerToSave === true;
  const autofill = h("input", { type: "checkbox", "data-testid": "autofill" });
  autofill.checked = status.autofill === true;
  offer.addEventListener("change", () => send({ type: "set-settings", settings: { offerToSave: offer.checked } }));
  autofill.addEventListener("change", () => send({ type: "set-settings", settings: { autofill: autofill.checked } }));
  const excluded = h("div");
  for (const origin of status.excludedOrigins || []) {
    excluded.append(h("div", { class: "item" }, [
      h("span", { text: origin }),
      h("button", { type: "button", text: "Allow again", on: { click: async () => { await send({ type: "remove-excluded", origin }); drawPrefs(); } } }),
    ]));
  }
  prefs.replaceChildren(
    h("h2", { text: "When to offer" }),
    h("label", { class: "check" }, [offer, "Offer to save logins. Off by default. Nothing is saved until you review it and press Save."]),
    h("label", { class: "check" }, [autofill, "Offer autofill. Off by default. Filling needs a click and an exact origin match."]),
    h("h2", { text: "Never for these sites" }),
    excluded.childNodes.length ? excluded : h("p", { class: "muted", text: "None." }),
    h("p", { class: "muted", text: "The extension can see pages you visit so it can notice a login form after you turn the offer on. With the offer off, it does not read usernames or passwords." })
  );
}

