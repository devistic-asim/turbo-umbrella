/** Letter avatars and same-origin-of-the-link favicon URLs. No third-party icon service. */

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function letterAvatar(label) {
  const raw = String(label || "?").trim();
  const letter = [...raw][0] || "?";
  const safe = escapeXml(letter.toUpperCase());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1E293B"/><text x="32" y="42" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="32" font-weight="700" fill="#FFEB5B">${safe}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function faviconUrl(pageUrl) {
  try {
    const url = new URL(pageUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return `${url.origin}/favicon.ico`;
  } catch {
    return "";
  }
}
