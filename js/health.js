/** Best-effort link checks and title prefetch. CORS failures stay "unknown". */

import { extractPageMeta } from "./parsers.js";

const DEFAULT_TIMEOUT = 8000;

async function request(url, method, signal) {
  return fetch(url, { method, mode: "cors", redirect: "follow", signal });
}

export async function checkLink(url, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT;
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    let response;
    try {
      response = await request(url, "HEAD", signal);
    } catch (error) {
      if (error && error.name === "TimeoutError") {
        return { status: "unknown", detail: "Timed out. The link was not marked as broken." };
      }
      if (error && error.name === "AbortError") {
        return { status: "unknown", detail: "Timed out. The link was not marked as broken." };
      }
      response = null;
    }
    if (!response || response.status === 405 || response.status === 501) {
      try {
        response = await request(url, "GET", signal);
      } catch (error) {
        if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
          return { status: "unknown", detail: "Timed out. The link was not marked as broken." };
        }
        return {
          status: "unknown",
          detail: "This browser could not check the link (usually CORS). It is not marked as broken.",
        };
      }
    }
    if (response.status >= 200 && response.status < 400) {
      return { status: "ok", detail: `HTTP ${response.status}` };
    }
    if (response.status >= 400) return { status: "broken", detail: `HTTP ${response.status}` };
    return { status: "unknown", detail: "The browser got a reply it could not classify." };
  } catch (error) {
    if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      return { status: "unknown", detail: "Timed out. The link was not marked as broken." };
    }
    return {
      status: "unknown",
      detail: "This browser could not check the link (usually CORS). It is not marked as broken.",
    };
  }
}

export async function readPageMeta(url) {
  const signal = AbortSignal.timeout(DEFAULT_TIMEOUT);
  try {
    const response = await fetch(url, { method: "GET", mode: "cors", redirect: "follow", signal });
    if (!response.ok) {
      return { ok: false, reason: `The page replied HTTP ${response.status}, so the name was not filled in.` };
    }
    const type = response.headers.get("content-type") || "";
    if (type && !/html|xml|text\/plain/i.test(type)) {
      return { ok: false, reason: "The page did not return HTML, so the name was not filled in." };
    }
    const buffer = await response.arrayBuffer();
    const slice = buffer.byteLength > 200_000 ? buffer.slice(0, 200_000) : buffer;
    const meta = extractPageMeta(new TextDecoder().decode(slice));
    if (!meta.title && !meta.description) {
      return { ok: false, reason: "The page had no title or description this browser could read." };
    }
    return { ok: true, title: meta.title, description: meta.description };
  } catch {
    return {
      ok: false,
      reason: "This browser could not read that page (usually CORS). The name was not filled in.",
    };
  }
}
