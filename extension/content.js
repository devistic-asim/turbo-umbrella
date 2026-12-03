(() => {
  const root = document.documentElement;
  if (!root || root.dataset.devisticVault === "app" || document.__devisticVaultArmed) return;
  const forms = globalThis.DevisticForm;
  if (!forms) return;
  document.__devisticVaultArmed = true;

  let host = null;
  let staged = null;
  let busy = false;

  document.addEventListener("submit", (event) => {
    if (event.target instanceof HTMLFormElement) consider(event.target, null);
  }, true);

  document.addEventListener("click", (event) => {
    const button = event.target?.closest?.("button, input[type='submit'], [role='button']");
    if (!button) return;
    consider(button.closest("form"), button);
  }, true);

  document.addEventListener("DOMContentLoaded", () => {
    maybeOfferFill();
  });

  async function status() {
    try {
      return await chrome.runtime.sendMessage({ type: "get-status" });
    } catch {
      return null;
    }
  }

  async function consider(form, button) {
    if (!(form instanceof HTMLFormElement) || busy || host) return;
    busy = true;
    try {
      const info = await status();
      if (!info?.offerToSave) return;
      if ((info.excludedOrigins || []).includes(location.origin)) return;
      if (form.closest("[data-devistic-ignore]")) return;
      if (button) {
        const label = `${button.innerText || ""} ${button.value || ""} ${button.getAttribute("aria-label") || ""}`;
        const type = button.getAttribute("type") || button.type || "";
        if (type !== "submit" && !forms.buttonLooksLikeAuth(label)) return;
      }
      if (!form.querySelector("input[type='password']")) return;
      const metas = [...form.querySelectorAll("input, textarea")].map(metaOf);
      if (forms.formIsPayment(metas)) return;
      staged = form;
      showPrompt();
    } catch {
      /* A closed page or a sleeping worker should not break the site. */
    } finally {
      if (!host) busy = false;
    }
  }

  function metaOf(input) {
    let label = "";
    if (input.labels?.[0]) label = input.labels[0].innerText || "";
    return {
      type: input.getAttribute("type") || "",
      name: input.getAttribute("name") || "",
      id: input.id || "",
      autocomplete: input.getAttribute("autocomplete") || "",
      placeholder: input.getAttribute("placeholder") || "",
      ariaLabel: input.getAttribute("aria-label") || "",
      label,
    };
  }

  function readCapture(form) {
    const fields = [...form.querySelectorAll("input, textarea")].map((input) => ({ meta: metaOf(input), value: input.value || "" }));
    const picked = forms.pickCredentials(fields);
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    url.username = "";
    url.password = "";
    return {
      blocked: Boolean(picked.blocked),
      name: (document.title || location.hostname || "Login").trim().slice(0, 120),
      url: url.toString(),
      username: picked.username || "",
      password: picked.password || "",
      extraPassword: picked.extraPassword || "",
    };
  }

  function showPrompt() {
    host = document.createElement("div");
    host.dataset.devisticPrompt = "true";
    host.style.all = "initial";
    host.style.position = "fixed";
    host.style.zIndex = "2147483647";
    host.style.right = "16px";
    host.style.bottom = "16px";
    const shadow = host.attachShadow({ mode: "open" });
    const card = document.createElement("section");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Save to vault");
    Object.assign(card.style, {
      display: "block",
      width: "280px",
      padding: "14px",
      borderRadius: "14px",
      background: "#1E293B",
      color: "#F5F9FC",
      fontFamily: "Segoe UI, sans-serif",
      boxShadow: "0 12px 40px rgba(0,0,0,.35)",
    });
    const title = document.createElement("p");
    title.textContent = "Save to vault?";
    title.style.margin = "0 0 8px";
    title.style.fontWeight = "700";
    card.append(title, promptButton("Review", "review", "#20B683"), promptButton("Not now", "later", "#F5F9FC"), promptButton("Never for this site", "never", "#FFEB5B"));
    shadow.append(card);
    (document.documentElement || document.body).append(host);
    card.querySelector("[data-action=review]").addEventListener("click", onReview);
    card.querySelector("[data-action=later]").addEventListener("click", dismiss);
    card.querySelector("[data-action=never]").addEventListener("click", onNever);
  }

  function promptButton(text, action, background) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = action;
    button.textContent = text;
    Object.assign(button.style, {
      margin: "6px 6px 0 0",
      border: "0",
      borderRadius: "8px",
      padding: "8px 10px",
      fontWeight: "700",
      background,
      color: "#1E293B",
    });
    return button;
  }

  async function onReview() {
    const form = staged;
    dismiss();
    if (!(form instanceof HTMLFormElement)) return;
    const capture = readCapture(form);
    if (capture.blocked) return;
    try {
      await chrome.runtime.sendMessage({ type: "open-review", capture });
    } catch { /* The page navigated or the extension reloaded. */ }
  }

  async function onNever() {
    dismiss();
    try {
      await chrome.runtime.sendMessage({ type: "never-site" });
    } catch { /* ignore */ }
  }

  function dismiss() {
    host?.remove();
    host = null;
    staged = null;
    busy = false;
  }

  async function maybeOfferFill() {
    const info = await status();
    if (!info?.autofill || info.locked) return;
    const password = document.querySelector("input[type='password']");
    if (!password) return;
    const form = password.form || password.closest("form");
    if (form && forms.formIsPayment([...form.querySelectorAll("input, textarea")].map(metaOf))) return;
    let response;
    try {
      response = await chrome.runtime.sendMessage({ type: "fill-matches" });
    } catch {
      return;
    }
    if (!response?.matches?.length) return;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = response.matches.length === 1 ? "Fill from vault" : "Choose vault login";
    Object.assign(button.style, {
      position: "absolute",
      zIndex: "2147483646",
      background: "#20B683",
      color: "#1E293B",
      border: "0",
      borderRadius: "8px",
      padding: "4px 8px",
      fontWeight: "700",
    });
    const rect = password.getBoundingClientRect();
    button.style.top = `${window.scrollY + rect.bottom + 4}px`;
    button.style.left = `${window.scrollX + rect.left}px`;
    button.addEventListener("click", async () => {
      const match = response.matches.length === 1 ? response.matches[0] : response.matches[Number(prompt(`Choose 1-${response.matches.length}:\n${response.matches.map((item, index) => `${index + 1}. ${item.name}`).join("\n")}`)) - 1];
      if (!match) return;
      const secret = await chrome.runtime.sendMessage({ type: "fill-secret", id: match.id });
      if (!secret?.ok) return;
      const user = form?.querySelector("input[type='email'], input[name*='user' i], input[autocomplete='username']");
      if (user && secret.username) {
        user.value = secret.username;
        user.dispatchEvent(new Event("input", { bubbles: true }));
      }
      password.value = secret.password || "";
      password.dispatchEvent(new Event("input", { bubbles: true }));
    });
    document.documentElement.append(button);
  }
})();
