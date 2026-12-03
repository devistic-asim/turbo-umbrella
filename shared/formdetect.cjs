/**
 * Login-form heuristics shared by the extension content script and tests.
 * Classic script: content scripts load it before content.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.DevisticForm = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const PAYMENT = /(cc-number|cc-name|cc-exp|cc-csc|cc-type|card.?number|credit.?card|\bcvv\b|\bcvc\b|\bpan\b|payment)/i;
  const USER = /(user.?name|e-?mail|login|identifier|^account$|account.?name)/i;
  const AUTH_BUTTON = /(log\s*in|sign\s*in|sign\s*up|register|check[\s-]*in|continue|submit)/i;

  function blob(meta) {
    return [meta.name, meta.id, meta.placeholder, meta.ariaLabel, meta.label, meta.autocomplete]
      .filter(Boolean)
      .join(" ");
  }

  function classifyInput(meta) {
    const type = String(meta.type || "").toLowerCase();
    const autocomplete = String(meta.autocomplete || "").toLowerCase();
    const text = blob(meta);
    if (["hidden", "submit", "button", "checkbox", "radio", "file", "image"].includes(type)) return "ignore";
    if (autocomplete.startsWith("cc-") || PAYMENT.test(autocomplete) || PAYMENT.test(text)) return "payment";
    if (autocomplete === "off" && PAYMENT.test(text)) return "payment";
    if (type === "password" || autocomplete.includes("password")) return "password";
    if (autocomplete === "username" || autocomplete === "email" || type === "email") return "username";
    if (type === "text" || type === "" || type === "tel") {
      if (USER.test(text) && !/passw|pwd/i.test(text)) return "username";
    }
    return "ignore";
  }

  function formIsPayment(metas) {
    return metas.some((meta) => classifyInput(meta) === "payment");
  }

  function pickCredentials(fields) {
    const metas = fields.map((field) => field.meta || field);
    if (formIsPayment(metas)) return { blocked: true, reason: "payment" };
    const passwords = fields.filter((field) => classifyInput(field.meta || field) === "password" && field.value);
    const usernames = fields.filter((field) => classifyInput(field.meta || field) === "username" && field.value);
    if (!passwords.length) return { blocked: true, reason: "no-password" };
    const newer = passwords.find((field) => String((field.meta || field).autocomplete || "").toLowerCase().includes("new"));
    const current = passwords.find((field) => String((field.meta || field).autocomplete || "").toLowerCase().includes("current"));
    let password = passwords[passwords.length - 1].value;
    let extraPassword = "";
    if (newer && current && newer.value !== current.value) {
      password = newer.value;
      extraPassword = current.value;
    } else if (passwords.length > 1 && passwords[0].value !== passwords[passwords.length - 1].value) {
      password = passwords[passwords.length - 1].value;
      extraPassword = passwords[0].value;
    }
    const usernameField =
      usernames.find((field) => String((field.meta || field).autocomplete || "").toLowerCase() === "username") ||
      usernames.find((field) => (field.meta || field).type === "email") ||
      usernames[0];
    return {
      blocked: false,
      username: usernameField ? usernameField.value : "",
      password,
      extraPassword,
    };
  }

  function buttonLooksLikeAuth(text) {
    return AUTH_BUTTON.test(String(text || "").trim());
  }

  return { classifyInput, formIsPayment, pickCredentials, buttonLooksLikeAuth };
});
