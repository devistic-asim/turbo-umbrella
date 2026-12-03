# Architecture

Roz is a static site. The browser is the application. `server/local-server.mjs` only sends files.

```mermaid
flowchart TB
  subgraph page [Page]
    boot[boot.js]
    ui[app.js]
  end
  boot --> ui
  ui --> parse[parse.js]
  ui --> model[model.js]
  ui --> i18n[i18n.js]
  ui --> store[store.js]
  model --> rules[recurrence.js]
  model --> streaks[streaks.js]
  rules --> dates[dates.js]
  store --> idb[(IndexedDB roz / kv)]
  ui --> box[crypto-box.js]
  ui --> gh[github.js]
  box --> disk[JSON file on disk]
  gh --> api[api.github.com]
  ui --> sw[sw.js]
  sw --> cache[(Cache roz-shell-v1)]
```

## Modules

| File | Role |
| --- | --- |
| `index.html` | Shell, CSP, manifest link. No inline script. |
| `assets/boot.js` | Sets `data-theme` from localStorage before paint. |
| `assets/app.js` | Render, keyboard, drag, settings, sync, notifications. |
| `assets/parse.js` | Quick-add grammar. |
| `assets/model.js` | Document, views, completion, reorder, import. |
| `assets/recurrence.js` | Next occurrence, previous occurrence, human description. |
| `assets/dates.js` | `YYYY-MM-DD` arithmetic in UTC calendar fields. |
| `assets/streaks.js` | Streaks and "should we notify now". |
| `assets/store.js` | IndexedDB key-value store. |
| `assets/crypto-box.js` | PBKDF2 and AES-GCM. |
| `assets/github.js` | One file via the contents API. |
| `assets/i18n.js` | English and Roman Urdu strings, date labels. |
| `assets/text.js` | HTML escape. |
| `sw.js` | Network-first cache of the shell. |
| `server/local-server.mjs` | Loopback static server. |

`dates.js`, `recurrence.js`, `parse.js`, `model.js`, `streaks.js`, `crypto-box.js`, and `github.js` do not touch the DOM, so Node tests import them directly.

## How a date is chosen

An occurrence is a calendar date, not a timestamp. `addDays` builds a UTC date from year, month, and day. That path does not use the local timezone, so the US fall-back (where midnight plus 24 hours can still be the same civil date) cannot repeat or skip a day. "Today" is the only place that reads the device timezone, through `Date#getFullYear`, `getMonth`, and `getDate`.

The series anchor is the first day the rule may fire. For quick add, the anchor is today, or the date named in the sentence. Days before the anchor are ignored, so "every month on the 1st" added on 3 December does not appear as an overdue 1 December.

Monthly and yearly rules keep the requested day number. A short month either clamps to the last real day or is skipped. The next month uses the original day number again, so a 31st does not become a permanent 28th. A 5th weekday that the month does not contain is skipped. "Last weekday" always exists.

Weekly rules use Sunday-start weeks. "Every 2 weeks on Mon, Wed" fires both days in the anchor week, then skips the next week.

`count` and `until` are applied by walking occurrences from the anchor, so a limit is not reset when you ask for a later date.

## Views and streaks

`buildRows(doc, view, today, filters)` is pure. Tests pass a fixed today.

- Today: one-offs that are overdue or due today, undated one-offs, and the earliest open repeating occurrence if it falls in the last 14 days or on today.
- Upcoming: open occurrences from tomorrow through 30 days.
- Daily: `daily` and `everyN`. Weekly: `weekly`. Monthly: `monthly` and `yearly`.
- Done: finished one-offs, plus repeating occurrences completed in the last 90 days.

Checking a row writes `completed[date]` for a series, or `completedAt` for a one-off.

The streak walks backward with `previousOccurrence`. If today is an occurrence and it is not done, the walk starts at the previous one.

## Data format

Saved document, and the plaintext export:

```json
{
  "format": "roz-todo",
  "version": 1,
  "updatedAt": "2026-12-03T12:00:00.000Z",
  "exportedAt": "2026-12-03T12:00:00.000Z",
  "settings": {
    "theme": "system",
    "lang": "en",
    "notifyLeadMinutes": 10,
    "notificationsEnabled": false
  },
  "tasks": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "title": "Pay rent",
      "notes": "",
      "priority": 0,
      "tags": [],
      "project": "",
      "due": null,
      "time": null,
      "anchor": "2026-12-03",
      "recurrence": {
        "kind": "monthly",
        "interval": 1,
        "policy": "clamp",
        "byWeekday": [],
        "mode": "day",
        "byMonthDay": 1,
        "nth": null,
        "weekday": null,
        "byMonth": null,
        "dates": [],
        "until": null,
        "count": null
      },
      "completedAt": null,
      "completed": {},
      "subtasks": [],
      "order": 1024,
      "createdAt": "2026-12-03T12:00:00.000Z",
      "updatedAt": "2026-12-03T12:00:00.000Z"
    }
  ]
}
```

`exportedAt` is added on export and ignored on import. `due` is used for one-off tasks. Repeating tasks use `anchor` plus `recurrence`, and `due` is null. `completed` maps a date key to an ISO time. `priority` is 0 none, 1 low, 2 medium, 3 high. Lower `order` is higher on the list. New tasks are inserted at the top.

`kind` is `daily`, `everyN`, `weekly`, `monthly`, `yearly`, or `custom`.

- `weekly.byWeekday`: 0 Sunday through 6 Saturday.
- `monthly.mode`: `day` with `byMonthDay` 1–31, or `nth` with `nth` 1–5 or -1 (last) and `weekday`.
- `policy`: `clamp` or `skip`, for a day number the month does not have.
- `yearly`: `byMonth` 1–12 and `byMonthDay`.
- `custom.dates`: sorted `YYYY-MM-DD` values.
- `interval`: 1 for daily. For the other kinds, how many days, weeks, months, or years between cycles.
- `until` and `count`: optional end. `count` includes the anchor occurrence.

Import accepts version 1 only. Ids must match `[A-Za-z0-9-]{8,80}` or they are replaced. Text is clipped. Unknown future versions are refused so a newer file is not silently dropped.

Encrypted file:

```json
{
  "format": "roz-todo-enc",
  "version": 1,
  "kdf": "PBKDF2-SHA-256",
  "iterations": 200000,
  "salt": "base64",
  "iv": "base64",
  "ciphertext": "base64"
}
```

The ciphertext is AES-GCM over the UTF-8 JSON document. A wrong passphrase or a damaged file fails closed. Tests use 1000 iterations; the app default is 200000.

## Storage keys

IndexedDB database `roz`, store `kv`:

| Key | Value |
| --- | --- |
| `doc` | The document without `exportedAt` |
| `token` | GitHub token string |
| `github` | `{ owner, repo, branch, path, encrypt }` and no token |
| `fileHandle` | A File System Access handle, when the browser can store one |

`localStorage` keys `roz.theme`, `roz.lang`, and `roz.notified` (notification dedupe ids). The passphrase is never written. Undo history is in memory only, capped at 50 task snapshots.

## Sync

Push serializes `publicDoc`, encrypts if the checkbox is on, and `PUT`s the contents API. The existing blob SHA is sent so a change on the server returns 409 instead of a silent overwrite. Pull reads the file, decrypts when the envelope says so, and replaces the local document. That step is armed by a second click.

The linked file uses the same bytes. `showSaveFilePicker` is called from the click handler. If the API is missing, Settings still downloads and imports.

## Server

`createServer(root)` accepts GET and HEAD. `safeResolve` rejects `..`, backslashes, null bytes, and paths that escape the root after `realpath`. The listen address is the constant `127.0.0.1`.

## Service worker

`roz-shell-v1` precaches the shell, then uses the network and falls back to the cache. GitHub is a different origin, so sync responses are not cached. A failed install does not block the page.

## Theme

`html[data-theme="light"|"dark"]` switches CSS variables. `boot.js` runs as a classic script so the attribute exists before CSS applies. The navy, paper, green, cyan, and yellow variables are the Devistic tokens. Muted text on navy is lightened, as recorded in `REQUIREMENTS.md`, because the slate token fails contrast on that background.
