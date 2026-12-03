# Architecture

```mermaid
flowchart LR
  subgraph browser [Browser]
    UI[Web app UI]
    SW[Service worker cache]
    IDB[(IndexedDB ciphertext)]
    UI --> Crypto[shared/crypto.js]
    Crypto --> IDB
    UI --> SW
  end
  subgraph ext [Extension]
    CS[Content script]
    BG[Service worker]
    REV[Review page]
    CS -->|Review click| BG
    REV --> BG
    BG --> Store[(chrome.storage.local ciphertext)]
  end
  UI --> File[Local vault file]
  UI --> GH[GitHub contents API]
  UI --> Drive[Drive appDataFolder]
  Local[127.0.0.1 server] --> UI
  Local -->|token proxy only| Google[Google token endpoint]
```

The web app and the extension do not share storage. They share the file format in `shared/`, and the extension carries a copy in `extension/lib/` so Chrome can load it from inside the extension directory.

## Vault file

`vault.devistic.json` is UTF-8 JSON. A short example with fake values:

```json
{
  "id": "vault-uuid",
  "format": "devistic-vault",
  "version": 1,
  "kdf": {
    "name": "PBKDF2-SHA256",
    "hash": "SHA-256",
    "iterations": 600000,
    "salt": "base64"
  },
  "cipher": { "name": "AES-256-GCM", "tagLength": 128 },
  "wrappedDek": {
    "password": { "iv": "base64", "ct": "base64", "updatedAt": "2026-01-01T00:00:00.000Z" },
    "recovery": { "iv": "base64", "ct": "base64", "updatedAt": "2026-01-01T00:00:00.000Z" }
  },
  "payload": { "iv": "base64", "ct": "base64" }
}
```

`wrappedDek.recovery` may be `null`, or `{ "removed": true, "updatedAt": "..." }` after the person deletes it. The newer timestamp wins when two files are merged, including a removal.

The decrypted payload is:

```json
{
  "items": [],
  "folders": [],
  "settings": {
    "autoLockMinutes": 5,
    "clipboardClearSeconds": 30,
    "theme": "system",
    "breachCheck": false,
    "autoSync": false,
    "updatedAt": "..."
  },
  "recoveryPendingAck": false,
  "updatedAt": "..."
}
```

An item has `id`, `type`, `name`, `folderId`, `tags`, `favorite`, `fields`, `notes`, `createdAt`, `updatedAt`, `deletedAt`, and `history`. History entries store the previous body without their own nested history. Deleted items stay as tombstones so a sync does not resurrect them unless a newer edit exists.

## Crypto flow

1. Create a random 32-byte DEK and a 16-byte salt.
2. Derive a key-encryption key with PBKDF2-HMAC-SHA256, 600,000 iterations, and wrap the DEK with AES-256-GCM.
3. If a recovery key was requested, generate 32 random bytes, show them once as grouped Base32, and wrap the same DEK with that key directly.
4. Encrypt `JSON.stringify(payload)` with the DEK. Store the nonce with the ciphertext.
5. Unlock derives the same key-encryption key and unwraps the DEK. The in-memory AES key is not extractable. Password change and recovery rotation unwrap the DEK with the current password and wrap it again, so the raw DEK is only in a short-lived byte array.
6. A failed GCM tag throws `decrypt-failed`. The UI uses one message for a wrong password and a damaged file.

Tests may pass `allowWeakKdf` with a lower iteration count. `createVault` rejects a low count unless that flag is set. New vaults and password changes in the app use 600,000.

## Sync flow

1. Decrypt the local payload and the remote payload with the same DEK. If the remote vault id differs, stop. If the remote payload does not decrypt, stop. Do not upload over either of those files.
2. Merge items and folders by id. The greater `updatedAt` wins. If the bodies differ, the loser is appended to history.
3. Password-wrap and recovery-wrap timestamps are compared separately. The newer wrap is kept, so a password change on another device is not undone by an older laptop.
4. Write the local ciphertext if the merge changed it. Upload only if the merged payload or the chosen wraps differ from the remote file. Identical files are not rewritten on every sync.
5. A GitHub `409`/`422` triggers one re-read and a second merge.

GitHub uses the contents API and a fine-grained token in the `Authorization` header. Drive uses `spaces=appDataFolder` and multipart upload for a new file. The OAuth authorization code returns to `oauth.html`, which `postMessage`s it to the opener and closes. The code verifier stays in the opener's memory. The loopback server exchanges the code and returns the JSON. It does not store it.

## Extension flow

1. Options and the popup talk to the service worker. The worker holds the DEK in a variable. `chrome.storage.local` holds the ciphertext and the settings. Offer and autofill default to false.
2. The content script is declared for all HTTP(S) pages and is also injected again from `tabs.onUpdated` when a page finishes loading. It ignores the vault app (`data-devistic-vault="app"`).
3. On submit, or on a login-like button, it asks the worker for settings. If the offer is off, or the origin is excluded, it returns without reading inputs. If the form looks like a payment form, it returns without reading values.
4. Otherwise it shows the in-page prompt. **Not now** and **Never for this site** do not read the fields. **Review** reads them and sends them to the worker, which checks the sender's origin, stores them in `chrome.storage.session`, and opens the review page.
5. The review page unlocks if needed, shows the fields for editing, and writes an item only when Save is pressed.
6. Autofill asks the worker, by the sender origin, whether any login matches. Passwords are returned only for a later click, and only when the item URL has that exact origin.

## Local server

`server/local-server.mjs` serves the repo as static files and blocks dot paths, including `.git`. `POST /_devistic/google/token` and `POST /_devistic/github/device` proxy those two token flows. They require `Origin` to be loopback HTTP and the header `X-Devistic-Vault: 1`.
