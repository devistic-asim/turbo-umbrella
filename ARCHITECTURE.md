# Architecture

Devistic Bookmarks is a static site plus a loopback server and a Manifest V3 extension. The library the user edits is IndexedDB in the app's origin. Other copies meet it through a JSON file the user controls.

```mermaid
flowchart LR
  subgraph origin [App origin]
    UI[index.html and js/app.js]
    IDB[(IndexedDB devistic-bookmarks)]
    UI --> IDB
  end
  EXT[extension popup] -->|POST /api/inbox| SRV[127.0.0.1 server]
  SRV -->|inbox.json| UI
  UI -->|optional AES-256-GCM| FILE[JSON file]
  UI --> GH[api.github.com contents]
  UI --> DRIVE[Drive appDataFolder]
  FILE --> UI
  GH --> UI
  DRIVE --> UI
```

## Files

| Path | Role |
| --- | --- |
| `index.html`, `css/app.css`, `js/app.js` | The page and the UI. |
| `js/model.js` | Records, search, duplicate merge, last-writer-wins. No DOM. |
| `js/parsers.js` | Netscape HTML, CSV, JSON, share page, page-meta extraction. |
| `js/crypto.js` | PBKDF2 and AES-GCM for the synced file. |
| `js/db.js` | IndexedDB key-value store. |
| `js/sync.js` | GitHub contents API and Google Drive PKCE. |
| `js/health.js` | CORS-aware link check and title prefetch. |
| `js/avatar.js` | Letter avatar and favicon URL. |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA shell cache and icons. |
| `server/local-server.mjs` | Static files and the inbox / library API on 127.0.0.1. |
| `extension/` | Save-this-page popup. |
| `tests/` | Node tests for parsers, merge, crypto, and the server. |

`js/model.js`, `js/parsers.js`, and `js/crypto.js` are imported by the tests and by the page. They do not touch `window` or `document`.

## Library document

Synced and exported JSON:

```json
{
  "format": "devistic-bookmarks",
  "version": 1,
  "items": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "Example",
      "url": "https://example.com/guides",
      "description": "Why it was saved",
      "tags": ["guides"],
      "folder": "Reading",
      "favourite": false,
      "createdAt": "2024-01-01T00:00:00.000Z",
      "updatedAt": "2024-02-01T00:00:00.000Z",
      "deletedAt": null
    }
  ],
  "conflicts": [
    {
      "id": "c-...",
      "itemId": "11111111-1111-4111-8111-111111111111",
      "reason": "older-write",
      "snapshot": {},
      "winnerUpdatedAt": "2024-02-01T00:00:00.000Z",
      "recordedAt": "2024-02-02T00:00:00.000Z",
      "discardedAt": null
    }
  ]
}
```

`deletedAt` set means Trash. The row stays so another device learns the delete. `conflicts[].snapshot` is a full bookmark that lost a merge. `discardedAt` hides it without deleting the record, so a later sync does not bring it back by accident.

A newer `version` than this app understands is refused. Local data is not modified.

Encrypted file (the whole library JSON is the plaintext):

```json
{
  "format": "devistic-bookmarks-encrypted",
  "version": 1,
  "kdf": "PBKDF2-SHA-256",
  "cipher": "AES-256-GCM",
  "iterations": 600000,
  "salt": "base64",
  "iv": "base64",
  "ciphertext": "base64"
}
```

Salt is 16 bytes and the IV is 12 bytes. Iteration counts below 600,000 or above 2,000,000 are rejected. The passphrase is not in the file.

URLs are stored with a lower-case host and no userinfo. Duplicate detection also ignores a trailing slash and query-parameter order. The hash is part of the identity. Only `http:` and `https:` are accepted.

Folders written as `Reading / Nested` in Netscape HTML are one folder string with ` / ` between levels.

## Sync flow

```mermaid
sequenceDiagram
  participant App
  participant Store as File, GitHub, or Drive
  App->>Store: Read current bytes and revision
  alt missing file
    App->>App: Keep the local library
  else encrypted envelope
    App->>App: Decrypt, or stop if the passphrase is missing
  end
  App->>App: Merge each id by updatedAt
  Note over App: The older different copy is appended to conflicts
  alt encryption enabled
    App->>App: Encrypt the merged library
  end
  App->>Store: Write, sending the revision when the host has one
  alt revision mismatch
    App->>Store: Read again, merge, write once more
  end
```

GitHub's revision is the contents API `sha`. Drive's is the file `etag`, sent back as `If-Match`. A local file uses `lastModified`. The local server file has no revision token; two browsers saving it at the same moment can race, and the inbox path is the one the extension uses instead.

The extension never writes the library file. It appends to `data/inbox.json`. The app imports that queue into IndexedDB (merge on URL), then acknowledges the ids. If encryption is on, the inbox is still plaintext on this computer; only the synced library file is encrypted, and only after the app merges.

IndexedDB database `devistic-bookmarks`, store `kv`:

- `library` — the document above
- `settings` — GitHub coordinates and token, Drive client id, refresh token, and flags. Not the passphrase.
- `file-handle` — a File System Access handle, when the browser allows storing one

UI writes are serialized so an inbox poll cannot overwrite an edit that landed during the fetch.

## Local server

`server/local-server.mjs` serves this directory. It does not serve dotfiles, `data/`, or `node_modules/`. API:

| Method | Path | Body |
| --- | --- | --- |
| GET | `/api/health` | `{ "ok": true }` |
| GET | `/api/inbox` | `{ "items": [] }` |
| POST | `/api/inbox` | `{ "item": { ... } }` |
| POST | `/api/inbox/ack` | `{ "ids": [] }` |
| GET | `/api/library` | The library or encrypted envelope |
| PUT | `/api/library` | The same, as JSON |

CORS allows `http://127.0.0.1`, `http://localhost`, and `chrome-extension://` ids only. The Host header must be `127.0.0.1` or `localhost`. The listen address is hardcoded to `127.0.0.1`.

## Extension

The popup is a normal extension page. On open it reads the active tab (`activeTab`) and injects a function that returns the meta description (`scripting`). Save `POST`s to `/api/inbox`. Failure appends to `chrome.storage.local` `outbox`. `background.js` flushes the outbox on browser startup.

The bookmarklet does not use the extension. It opens `#/add?url&name&description` on the app origin, and the app fills the form without saving until the user confirms.
