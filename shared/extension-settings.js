/** Non-secret extension preferences. Offer-to-save and autofill stay off. */
export const DEFAULT_EXTENSION_SETTINGS = Object.freeze({
  offerToSave: false,
  autofill: false,
  excludedOrigins: Object.freeze([]),
  autoLockMinutes: 5,
  clipboardClearSeconds: 20,
});

export function normalizeExtensionSettings(value) {
  const source = value || {};
  const excluded = Array.isArray(source.excludedOrigins) ? source.excludedOrigins : [];
  return {
    offerToSave: source.offerToSave === true,
    autofill: source.autofill === true,
    excludedOrigins: [...new Set(excluded.map((origin) => String(origin)).filter(Boolean))],
    autoLockMinutes: normalizeMinutes(source.autoLockMinutes),
    clipboardClearSeconds: normalizeClipboard(source.clipboardClearSeconds),
  };
}

function normalizeMinutes(value) {
  const allowed = [0, 1, 5, 15, 30, 60];
  const number = Number(value);
  return allowed.includes(number) ? number : DEFAULT_EXTENSION_SETTINGS.autoLockMinutes;
}

function normalizeClipboard(value) {
  const allowed = [0, 10, 20, 30, 60];
  const number = Number(value);
  return allowed.includes(number) ? number : DEFAULT_EXTENSION_SETTINGS.clipboardClearSeconds;
}
