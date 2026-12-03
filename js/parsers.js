/**
 * Netscape bookmarks HTML, JSON, CSV, and the read-only share page.
 * Parsers do not touch the network or the DOM.
 */

import { FORMAT, FORMAT_VERSION, cleanDescription, createItem, nowIso } from "./model.js";

export function decodeEntities(value) {
  return String(value || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body) => {
    const lower = body.toLowerCase();
    if (lower === "amp") return "&";
    if (lower === "lt") return "<";
    if (lower === "gt") return ">";
    if (lower === "quot") return "\"";
    if (lower === "apos") return "'";
    if (lower === "nbsp") return " ";
    if (lower.startsWith("#x")) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (lower.startsWith("#")) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return match;
  });
}

export function stripTags(value) {
  return decodeEntities(String(value || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function parseAttrs(raw) {
  const attrs = {};
  const pattern = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let match;
  while ((match = pattern.exec(raw))) {
    const key = match[1].toLowerCase();
    attrs[key] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attrs;
}

function findCloseTag(lower, from, name) {
  const end = lower.indexOf(`</${name}`, from);
  return end === -1 ? lower.length : end;
}

function unixToIso(value) {
  if (!value) return undefined;
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return new Date(seconds * 1000).toISOString();
}

function isoToUnix(value) {
  const time = Date.parse(value || "");
  if (Number.isNaN(time)) return "0";
  return String(Math.floor(time / 1000));
}

export function parseNetscape(html) {
  const src = String(html || "").replace(/^\uFEFF/, "");
  const lower = src.toLowerCase();
  const items = [];
  const skipped = [];
  const folders = [];
  let pendingFolder = null;
  let lastItem = null;
  let i = 0;
  while (i < src.length) {
    if (lower.startsWith("<!--", i)) {
      const end = lower.indexOf("-->", i + 4);
      i = end === -1 ? src.length : end + 3;
      continue;
    }
    if (src[i] !== "<") {
      i += 1;
      continue;
    }
    const close = src.indexOf(">", i + 1);
    if (close === -1) break;
    const rawTag = src.slice(i + 1, close).trim();
    const isClose = rawTag.startsWith("/");
    const tagName = rawTag.replace(/^\//, "").split(/\s+/)[0].toLowerCase();
    i = close + 1;
    if (tagName === "dl" && !isClose) {
      if (pendingFolder) {
        folders.push(pendingFolder);
        pendingFolder = null;
      }
      continue;
    }
    if (tagName === "dl" && isClose) {
      folders.pop();
      pendingFolder = null;
      lastItem = null;
      continue;
    }
    if (tagName === "h3" && !isClose) {
      const end = findCloseTag(lower, i, "h3");
      pendingFolder = stripTags(src.slice(i, end)) || "Folder";
      i = end;
      lastItem = null;
      continue;
    }
    if (tagName === "a" && !isClose) {
      const attrs = parseAttrs(rawTag);
      const end = findCloseTag(lower, i, "a");
      const name = stripTags(src.slice(i, end));
      i = end;
      const href = attrs.href || "";
      try {
        const item = createItem({
          name,
          url: href,
          description: "",
          tags: attrs.tags || "",
          folder: folders.join(" / "),
          favourite: attrs["data-favourite"] === "true" || attrs.favourite === "true",
          createdAt: unixToIso(attrs.add_date),
          updatedAt: unixToIso(attrs.last_modified) || unixToIso(attrs.add_date),
        });
        items.push(item);
        lastItem = item;
      } catch {
        skipped.push(href || name);
        lastItem = null;
      }
      continue;
    }
    if (tagName === "dd" && !isClose && lastItem) {
      let end = src.length;
      const markers = ["<dt", "</dl", "<dd", "<h3"];
      for (const marker of markers) {
        const at = lower.indexOf(marker, i);
        if (at !== -1 && at < end) end = at;
      }
      lastItem.description = cleanDescription(decodeEntities(src.slice(i, end).replace(/<[^>]*>/g, "")));
      i = end;
    }
  }
  return { items, skipped };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function folderNode() {
  return { dirs: new Map(), items: [] };
}

function placeInTree(root, item) {
  const parts = item.folder ? item.folder.split(/\s+\/\s+/).filter(Boolean) : [];
  let node = root;
  for (const part of parts) {
    if (!node.dirs.has(part)) node.dirs.set(part, folderNode());
    node = node.dirs.get(part);
  }
  node.items.push(item);
}

function renderTree(node, indent) {
  const pad = "    ".repeat(indent);
  let html = "";
  for (const item of node.items) {
    const tags = item.tags && item.tags.length ? ` TAGS="${escapeHtml(item.tags.join(","))}"` : "";
    const star = item.favourite ? ` DATA-FAVOURITE="true"` : "";
    html += `${pad}<DT><A HREF="${escapeHtml(item.url)}" ADD_DATE="${isoToUnix(item.createdAt)}" LAST_MODIFIED="${isoToUnix(item.updatedAt)}"${tags}${star}>${escapeHtml(item.name)}</A>\n`;
    if (item.description) html += `${pad}<DD>${escapeHtml(item.description)}\n`;
  }
  for (const [name, child] of node.dirs) {
    html += `${pad}<DT><H3>${escapeHtml(name)}</H3>\n${pad}<DL><p>\n`;
    html += renderTree(child, indent + 1);
    html += `${pad}</DL><p>\n`;
  }
  return html;
}

export function toNetscape(items) {
  const root = folderNode();
  for (const item of items) {
    if (!item.deletedAt) placeInTree(root, item);
  }
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
${renderTree(root, 1)}</DL><p>
`;
}

function csvEscape(value) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, "\"\"")}"`;
  return text;
}

function undoFormulaGuard(value) {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

export function toCsv(items) {
  const header = ["name", "url", "description", "tags", "folder", "favourite", "createdAt", "updatedAt"];
  const lines = [header.join(",")];
  for (const item of items) {
    if (item.deletedAt) continue;
    lines.push([
      item.name,
      item.url,
      item.description,
      (item.tags || []).join(";"),
      item.folder || "",
      item.favourite ? "true" : "false",
      item.createdAt,
      item.updatedAt,
    ].map(csvEscape).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function parseCsv(text) {
  const source = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === "\"") {
        if (source[i + 1] === "\"") {
          field += "\"";
          i += 1;
        } else quoted = false;
      } else field += char;
      continue;
    }
    if (char === "\"") {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  if (!rows.length) return { items: [], skipped: [] };
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const indexOf = (...names) => {
    for (const name of names) {
      const index = header.indexOf(name);
      if (index !== -1) return index;
    }
    return -1;
  };
  const columns = {
    name: indexOf("name", "title"),
    url: indexOf("url", "href", "link"),
    description: indexOf("description", "desc", "notes"),
    tags: indexOf("tags", "tag"),
    folder: indexOf("folder", "collection"),
    favourite: indexOf("favourite", "favorite"),
    createdAt: indexOf("createdat", "created"),
    updatedAt: indexOf("updatedat", "updated"),
  };
  if (columns.url === -1) {
    throw new Error("The CSV needs a url column.");
  }
  const items = [];
  const skipped = [];
  for (const cols of rows.slice(1)) {
    if (cols.every((cell) => !String(cell).trim())) continue;
    const cell = (index) => (index >= 0 ? undoFormulaGuard(cols[index] ?? "") : "");
    const favourite = /^(1|true|yes|y)$/i.test(cell(columns.favourite).trim());
    try {
      items.push(createItem({
        name: cell(columns.name),
        url: cell(columns.url),
        description: cell(columns.description),
        tags: cell(columns.tags),
        folder: cell(columns.folder),
        favourite,
        createdAt: cell(columns.createdAt) || undefined,
        updatedAt: cell(columns.updatedAt) || undefined,
      }));
    } catch {
      skipped.push(cell(columns.url));
    }
  }
  return { items, skipped };
}

export function toJson(library) {
  return JSON.stringify({
    format: FORMAT,
    version: FORMAT_VERSION,
    exportedAt: nowIso(),
    items: library.items || [],
    conflicts: library.conflicts || [],
  }, null, 2);
}

export function parseJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file is not valid JSON.");
  }
  if (Array.isArray(data)) return { items: data, conflicts: [], raw: { items: data, conflicts: [] } };
  return { raw: data };
}

function escapeJsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function toSharePage(items, title) {
  const safe = [];
  for (const item of items) {
    if (item.deletedAt) continue;
    try {
      const url = new URL(item.url);
      if (url.protocol !== "http:" && url.protocol !== "https:") continue;
      safe.push({
        name: item.name,
        url: url.href,
        description: item.description,
        tags: item.tags || [],
        folder: item.folder || "",
        favourite: Boolean(item.favourite),
      });
    } catch {
      /* skip unsafe links in a page that will be opened as a document */
    }
  }
  const heading = stripTags(title || "Bookmarks") || "Bookmarks";
  const payload = escapeJsonForScript(safe);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(heading)}</title>
  <style>
    :root { color-scheme: light; }
    body { margin: 0; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; background: #F5F9FC; color: #1E293B; }
    header { background: #1E293B; color: #fff; border-bottom: 4px solid #FFEB5B; padding: 1rem 1.25rem; }
    main { width: min(800px, calc(100% - 2rem)); margin: 1.25rem auto 3rem; }
    article { background: #fff; border: 1px solid #d5e2ea; border-radius: 12px; padding: 0.9rem 1rem; margin: 0.75rem 0; }
    a { color: #1E293B; font-weight: 700; }
    p { margin: 0.35rem 0; }
    .url, .meta { color: #637285; word-break: break-word; }
    .note { color: #637285; }
  </style>
</head>
<body>
  <header><strong>${escapeHtml(heading)}</strong><div>Read-only list from Devistic Bookmarks</div></header>
  <main>
    <p class="note">This page only displays links. It does not edit your library.</p>
    <div id="list"></div>
  </main>
  <script type="application/json" id="data">${payload}</script>
  <script>
    (function () {
      var data = JSON.parse(document.getElementById("data").textContent);
      var list = document.getElementById("list");
      data.forEach(function (item) {
        var article = document.createElement("article");
        var link = document.createElement("a");
        link.href = item.url;
        link.rel = "noopener noreferrer";
        link.target = "_blank";
        link.textContent = item.name || item.url;
        article.appendChild(link);
        var url = document.createElement("p");
        url.className = "url";
        url.textContent = item.url;
        article.appendChild(url);
        if (item.description) {
          var desc = document.createElement("p");
          desc.textContent = item.description;
          article.appendChild(desc);
        }
        var meta = document.createElement("p");
        meta.className = "meta";
        meta.textContent = [item.folder].concat(item.tags || []).filter(Boolean).join(" · ");
        article.appendChild(meta);
        list.appendChild(article);
      });
      if (!data.length) list.textContent = "This collection is empty.";
    })();
  </script>
</body>
</html>
`;
}

export function extractPageMeta(html) {
  const source = String(html || "");
  const titleMatch = source.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : "";
  let description = "";
  const metaPattern = /<meta\b([^>]*)>/gi;
  let match;
  while ((match = metaPattern.exec(source))) {
    const attrs = parseAttrs(match[1]);
    const key = (attrs.name || attrs.property || "").toLowerCase();
    if (key === "description" || key === "og:description") {
      description = cleanDescription(decodeEntities(attrs.content || ""));
      if (key === "description" && description) break;
    }
  }
  return { title: title.slice(0, 300), description };
}
