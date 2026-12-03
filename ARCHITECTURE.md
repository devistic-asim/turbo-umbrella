# Architecture

Devistic Contacts is a static page. The browser is the application. Node is used only to serve files on your own machine and to run tests. There is no build step and no server-side store.

## Pieces

```mermaid
flowchart LR
  subgraph browser [Browser]
    HTML[index.html]
    UI[assets/app.js]
    DB[assets/db.js]
    SW[sw.js]
    IDB[(IndexedDB)]
  end
  subgraph pure [Pure modules]
    Model[lib/model.mjs]
    Phone[lib/phone.mjs]
    Search[lib/search.mjs]
    Reminders[lib/reminders.mjs]
    Dedupe[lib/dedupe.mjs]
    VCard[lib/vcard.mjs]
    CSV[lib/csv.mjs]
    Backup[lib/backup.mjs]
    GitHubMod[lib/github.mjs]
  end
  HTML --> UI
  UI --> DB
  UI --> pure
  DB --> IDB
  SW --> HTML
  UI -->|optional push or pull| GH[api.github.com]
  UI -->|optional chosen file| Disk[Local JSON file]
```

`lib/*.mjs` does not touch the DOM or the network. `assets/app.js` renders the page, reads IndexedDB, and calls `fetch` only for GitHub. `server/local-server.mjs` sends files and refuses every host that is not `127.0.0.1` or `localhost`.

## What happens when you save

```mermaid
sequenceDiagram
  participant User
  participant App as app.js
  participant Model as model.mjs
  participant IDB as IndexedDB
  User->>App: Save
  App->>Model: normalizeContact
  Model->>Model: keep raw phone, derive E.164
  App->>IDB: put contact
  App->>IDB: put compressed JPEG, if any
  App->>User: list and detail refresh
```

Deleting a contact removes its row and its photo, and writes a tombstone `{ id, deletedAt }` so a later merge does not bring it back.

## Sync

```mermaid
flowchart TD
  Local[Contacts and tombstones in IndexedDB]
  Backup[JSON backup]
  Enc{Passphrase set?}
  Plain[devistic-contacts]
  Secret[devistic-contacts-encrypted]
  File[Download or chosen file]
  Remote[GitHub contents file]
  Local --> Backup --> Enc
  Enc -->|no| Plain --> File
  Enc -->|yes| Secret --> File
  Plain --> Remote
  Secret --> Remote
  File -->|merge or replace| Local
  Remote -->|merge or replace| Local
```

Merge compares `updatedAt` per contact id. The newer record wins. A tombstone removes a contact when `deletedAt` is at least as new as that contact's `updatedAt`. Replace drops the local book and loads the file, still honouring tombstones inside that file.

GitHub uses `PUT /repos/{owner}/{repo}/contents/{path}` with the token in the `Authorization` header. The path is checked so it cannot contain `..`. A backup over 900,000 bytes is refused before the request.

## Storage

IndexedDB database `devistic-contacts`, version 1.

| Store | Key | Value |
| --- | --- | --- |
| `contacts` | `id` | Contact object below. No photo bytes. |
| `photos` | contact id | JPEG `Blob` |
| `tombstones` | contact id | `{ id, deletedAt }` |
| `settings` | `github` | `{ token, owner, repo, branch, path }` |
| `handles` | `backup` | File System Access handle, when the browser allows it |

The theme choice is the only value in `localStorage` (`devistic-contacts-theme`), so the first paint can match it before IndexedDB opens.

## Contact record

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "namePrefix": "",
  "givenName": "Aisha",
  "additionalName": "",
  "familyName": "Khan",
  "nameSuffix": "",
  "displayName": "Aisha Khan",
  "organization": "Devistic",
  "role": "Product lead",
  "phones": [
    {
      "label": "mobile",
      "raw": "0300 5550101",
      "e164": "+923005550101",
      "digits": "03005550101",
      "extension": ""
    }
  ],
  "emails": [{ "label": "work", "value": "aisha.khan@example.com" }],
  "address": {
    "street": "12 Example Street",
    "city": "Karachi",
    "region": "Sindh",
    "postalCode": "75500",
    "country": "Pakistan"
  },
  "birthday": "2026-12-05",
  "notes": "",
  "tags": ["Work"],
  "favourite": true,
  "hasPhoto": false,
  "cadence": "weekly",
  "lastContactedAt": "2026-11-23",
  "createdAt": "2026-12-03T00:00:00.000Z",
  "createdOn": "2026-10-04",
  "updatedAt": "2026-12-03T00:00:00.000Z"
}
```

`birthday` is `YYYY-MM-DD` or `--MM-DD` when the year is unknown. `cadence` is `""`, `daily`, `weekly`, or `monthly`. `lastContactedAt` and `createdOn` are local calendar dates. `raw` is what was typed. `e164` is empty when the number cannot be placed safely.

Phone labels are `mobile`, `home`, `work`, `other`, or `fax`. Email labels are `home`, `work`, or `other`.

## Backup file

Plain:

```json
{
  "format": "devistic-contacts",
  "version": 1,
  "exportedAt": "2026-12-03T00:00:00.000Z",
  "contacts": [],
  "tombstones": []
}
```

A contact in the file may include `photo: { "mime": "image/jpeg", "dataUrl": "data:image/jpeg;base64,..." }`. That property is not stored on the IndexedDB contact. The bytes go in the `photos` store.

Encrypted envelope:

```json
{
  "format": "devistic-contacts-encrypted",
  "version": 1,
  "kdf": "PBKDF2",
  "hash": "SHA-256",
  "iterations": 310000,
  "alg": "AES-GCM",
  "salt": "base64",
  "iv": "base64",
  "ciphertext": "base64"
}
```

The ciphertext is the UTF-8 JSON of the plain backup. Salt is 16 bytes. IV is 12 bytes. The key is 256 bits.

## vCard

Export is `VERSION:3.0` with CRLF and lines folded at 75 octets. `N`, `FN`, `ORG`, `TITLE`, grouped `TEL`, `EMAIL`, `ADR`, `BDAY`, `NOTE`, and `CATEGORIES` carry the standard fields. The typed phone, extension, favourite, cadence, and last-contacted date use `X-DEVISTIC-RAW`, `X-DEVISTIC-EXT`, `X-DEVISTIC-FAVOURITE`, `X-DEVISTIC-CADENCE`, and `X-DEVISTIC-LAST-CONTACT`. Other apps ignore those. `UID` is `urn:uuid:` plus the contact id. A photo is inline base64 (`ENCODING=b`), never a remote URL.

Import also accepts vCard 2.1 and 4.0 for those same fields, unfolds folded lines, honours backslash escapes, and decodes quoted-printable. A `PHOTO` that is an `http` or `https` URL is skipped.

## CSV

Export uses Google-style headers (`Given Name`, `E-mail 1 - Value`, `Phone 1 - Value`, `Organization 1 - Name`, `Group Membership`, and so on) plus `Favourite`, `Cadence`, and `Last Contacted` so a file from this app round-trips. Phone cells contain the typed text.

Import detects Outlook when headers such as `First Name` and `Mobile Phone` outnumber Google headers. Outlook dates are read as month/day/year. Other ambiguous dates are read as day/month/year. `YYYY-MM-DD` is always taken as written. A day greater than 12 overrides that guess.

## Reminders

Dates are `YYYY-MM-DD` compared in UTC so a test does not depend on the host timezone. The screen passes today's local date.

- Weekly adds 7 days. Daily adds 1. Monthly adds one calendar month and clamps the day.
- The anchor is `lastContactedAt`, then `createdOn`, then the date portion of `createdAt`.
- Due this week: birthday `daysUntil` from 0 through 7, or follow-up `daysUntil` of 7 or less (negative means overdue).

## Duplicates

A phone matches on E.164 when present, otherwise on 8 or more digits. Email is trimmed and lowercased. Name plus company requires a multi-word name, so two people named Ali at one company are not grouped. Union-find links a chain (A shares a phone with B, B shares an email with C).

## Service worker

`sw.js` precaches the shell and the `lib` modules. Each later GET from this origin tries the network, stores a fresh copy, and uses the cache when the network fails. `api.github.com` is a different origin and is not cached.

## Threats worth knowing

- Anyone who can open this browser profile can read the contacts and the GitHub token. The token is not encrypted at rest.
- A passphrase protects a backup file, not the live IndexedDB.
- The local server binds to loopback and rejects a `Host` header that is not localhost, which limits a page on another origin from using this process as a file reader.
- Paths are resolved under the app root. `..` and `.git` are rejected.
