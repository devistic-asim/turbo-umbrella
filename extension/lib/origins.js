export function originOf(href) {
  try {
    return new URL(href).origin;
  } catch {
    return "";
  }
}

/** Drop userinfo, query, and hash so one-time codes are not stored. */
export function safePageUrl(href) {
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  url.username = "";
  url.password = "";
  return url.toString();
}

export function sameOrigin(itemUrl, pageOrigin) {
  if (!pageOrigin || pageOrigin === "null") return false;
  return originOf(itemUrl) === pageOrigin;
}
