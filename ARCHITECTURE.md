# Architecture

The browser holds the library. The local server only serves files. Nothing in the page calls the network until a person presses a GitHub sync button, and that call goes only to `https://api.github.com`.

```mermaid
flowchart LR
  person[Person]
  page[Pictures page]
  idb[(IndexedDB Blobs)]
  disk[Chosen folder]
  repo[Their GitHub repo]
  person --> page
  page --> idb
  page -->|copy or download| person
  page -->|only if they press sync| disk
  page -->|only if they press sync| repo
```

```mermaid
flowchart TD
  add[Drop paste picker or camera]
  prep[prepareImage]
  review[Size review]
  save[IndexedDB images store]
  use[Use panel snippets]
  backup[JSON backup or ZIP]
  sync[Folder or GitHub]
  add --> prep --> review --> save
  save --> use
  save --> backup
  save --> sync
```

## Modules

| File | Runs in | Job |
| --- | --- | --- |
| `js/app.js` | Browser | Screens, events, no `innerHTML` |
| `js/db.js` | Browser | IndexedDB |
| `js/prepare-image.js` | Browser | Decode, resize, canvas encode, or keep original bytes |
| `js/metadata.js` | Both | JPEG, PNG, and WebP metadata strip |
| `js/base64.js`, `js/data-uri.js` | Both | Base64, data URIs, HTML/Markdown/CSS snippets |
| `js/backup.js`, `js/zip.js`, `js/crc32.js` | Both | JSON backup and store-only ZIP |
| `js/library.js` | Both | Folder and GitHub manifest |
| `js/crypto-box.js` | Both | AES-GCM passphrase box |
| `js/folder-sync.js`, `js/github-sync.js` | Browser | The two sync targets |
| `js/i18n.js`, `js/theme.js`, `js/format.js` | Browser, and pure helpers in tests | Language, theme, ids, dates, sniffing |
| `sw.js` | Browser | App-shell cache `pictures-shell-v1` |
| `server/local-server.mjs` | Node | Static files on `127.0.0.1` |

Pure modules are imported by the unit tests. The browser modules are not.

## IndexedDB

Database name `devistic-pictures`, version 1.

`images` (key `id`): `name`, `notes`, `tags`, `albumId`, `favourite`, `createdAt`, `updatedAt`, `width`, `height`, `mime`, `originalBytes`, `storedBytes`, `exifStripped`, `blob`.

`albums` (key `id`): `name`, `createdAt`.

`settings` (key `key`): `githubToken`, `githubTarget` `{owner, repo, branch}`, and the folder handle when the browser can store it. Theme, language, and the compress sliders are in `localStorage` so the first paint does not wait on IndexedDB. They are not pictures and not the token.

Ids look like `img_` or `alb_` plus 32 hex characters.

## JSON backup

```json
{
  "format": "devistic-pictures-backup",
  "version": 1,
  "exportedAt": "2026-12-03T00:00:00.000Z",
  "albums": [{ "id": "alb_example", "name": "Trip", "createdAt": 1 }],
  "images": [{
    "id": "img_example",
    "name": "Door",
    "notes": "",
    "tags": ["home"],
    "albumId": "alb_example",
    "favourite": false,
    "createdAt": 2,
    "updatedAt": 2,
    "width": 800,
    "height": 600,
    "mime": "image/webp",
    "originalBytes": 120000,
    "exifStripped": true,
    "dataBase64": "<raw base64, not a data URI>"
  }]
}
```

Import checks the format and version, decodes Base64, and sniffs the bytes. A file that is not a PNG, JPEG, WebP, GIF, BMP, or AVIF is rejected. Merge writes by id. Replace clears pictures and albums first and leaves settings alone.

## ZIP

Method 0 (store). UTF-8 names (general-purpose bit 11). CRC-32 in the local header. No data descriptor. No ZIP64: a file or archive over 4 GB, or more than 65535 entries, is rejected. Names cannot be absolute or contain `..`.

```text
manifest.json
images/<id>.<ext>
```

`manifest.json` uses `"format": "devistic-pictures-zip"` and the same picture fields as the backup, with `file` instead of `dataBase64`.

## Folder and GitHub library

```text
devistic-pictures/ABOUT.txt
devistic-pictures/manifest.json
devistic-pictures/images/<id>.<ext>
```

GitHub uses the same files under `pics/` in the branch the person names. The manifest format is `"devistic-pictures-library"`, version 1. Image `file` values must match `images/<safe name>` with no `..`.

GitHub writes one commit through the Git Data API: blobs, a tree based on the current tree, a commit, then a fast-forward of the branch. Paths under `pics/` that are no longer in the library are removed. Paths outside `pics/` are untouched. An empty repository can take the first commit. A missing branch on a repository that already has commits is an error, not a new orphan branch.

## Encryption

Optional, for folder and GitHub. Each file except `ABOUT.txt` is wrapped as:

| Offset | Bytes | Meaning |
| --- | --- | --- |
| 0 | 4 | ASCII `DPIC` |
| 4 | 1 | Version `1` |
| 5 | 16 | Salt |
| 21 | 12 | AES-GCM IV |
| 33 | rest | Ciphertext and tag |

The key is PBKDF2-HMAC-SHA256, 200,000 iterations, 32 bytes, from the passphrase and that file's salt. A wrong passphrase fails the AES-GCM tag check. Encrypted manifests are `manifest.json.enc` and picture names end in `.enc`. The passphrase is kept in the password field for that visit only.

## Server

`resolveSafe` decodes the URL, rejects `.` and `..` segments and any segment that starts with a dot, then checks the resolved path is still under the app root. Dotfiles such as `.git/config` are not served. The process binds `127.0.0.1` and exits if `HOST` asks for something else. Responses send a Content-Security-Policy that matches the meta tag in `index.html`, plus `frame-ancestors 'none'`.

## Theme

Light uses the Light background, Navy text, and Slate secondary text. Dark uses a darker page background with Navy surfaces and Light text. Secondary text on dark is a mix of Light and Slate so it stays readable. Green is the action color with Navy text. Yellow is the warning and favourite color, also with Navy text. Cyan is the focus ring and the top rule.
