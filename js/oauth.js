const params = new URLSearchParams(location.search);
const payload = {
  source: "devistic-vault-oauth",
  code: params.get("code"),
  state: params.get("state"),
  error: params.get("error"),
};
if (window.opener && payload.state) {
  window.opener.postMessage(payload, location.origin);
  window.close();
}
document.querySelector("[data-oauth-status]").textContent = payload.error
  ? "Google did not grant access. You can close this window."
  : payload.code
    ? "Returning to Devistic Vault…"
    : "Missing sign-in response. You can close this window.";
