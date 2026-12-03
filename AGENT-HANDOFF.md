# Agent handoff

Devistic Contacts lives on the branch `contacts` in `devistic-asim/turbo-umbrella`. `main` is an index of other branches. Do not commit to `main`. Do not change GitHub Pages settings. Do not push to `jobs-finder`, `agent-setup`, `browser-bridge-plan`, or `gemini-operator`.

## Run

```bash
node server/local-server.mjs
```

http://127.0.0.1:4173/ only. `run-windows.bat` and `run-mac.command` open that URL. Node 18 or newer. No install step.

## Test

```bash
node --test
node tests/ui-smoke.mjs
```

`node --test` does not need a browser. The UI script needs `google-chrome` on `PATH`, uses port 4187 and Chrome remote debugging port 9333, and writes screenshots under `/opt/cursor/artifacts/` when that directory exists. It loads fictional examples only. The portrait it uploads is `tests/fixtures/example-avatar.png`.

Pure logic is in `lib/` and must stay free of DOM and `fetch`. The page imports those modules from `assets/app.js`. If you change a module, the service worker's network-first fetch will pick it up on the next online load. Bump `CACHE` in `sw.js` when you want old installed copies to drop precached files that are no longer referenced.

## Where to change things

| Change | File |
| --- | --- |
| Phone rules, WhatsApp, `tel:` | `lib/phone.mjs` |
| Contact shape | `lib/model.mjs` |
| Due dates and cadence | `lib/reminders.mjs`, `lib/dates.mjs` |
| Search | `lib/search.mjs` |
| Duplicates and merge | `lib/dedupe.mjs` |
| vCard | `lib/vcard.mjs` |
| CSV column names and date guesses | `lib/csv.mjs` |
| Backup, encryption iterations | `lib/backup.mjs` (`DEFAULT_ITERATIONS`) |
| GitHub URL and size cap | `lib/github.mjs` |
| Screen, dialogs, IndexedDB calls | `assets/app.js`, `assets/db.js` |
| Colours and layout | `assets/styles.css`. Tokens are in `:root`. |
| Theme before paint | `assets/theme-boot.js` |
| Loopback server and CSP header | `server/local-server.mjs` |
| Example people | `lib/examples.mjs`. Keep them fictional. |

## Data rules that are easy to break

- Never replace `phones[].raw` with the E.164 string. Derive `e164` beside it.
- Do not fetch a remote `PHOTO` URL from a vCard.
- Do not put the GitHub token in a query string, a backup file, or a log line.
- Do not store the passphrase. It encrypts a file the user asked to encrypt. The token in IndexedDB is a known gap: say so if you add a feature that touches it.
- Deletes must write a tombstone or the next merge will restore the contact.
- JSON `format` is `devistic-contacts` or `devistic-contacts-encrypted`. Bump `version` only when old files would be misread.
- Keep the CSP as `script-src 'self'`. Do not add a CDN font or script.

## Limits to preserve in the docs

- One address per contact.
- GitHub push stops above 900,000 bytes.
- National numbers without `+` or `00` are treated as Pakistan.
- Ambiguous CSV dates: Outlook files are month/day/year, everything else is day/month/year, ISO wins.
- 29 February is observed on 28 February in a non-leap year.
- Daily cadence is always due this week.
- Chosen-file sync needs the File System Access API. Download and import work without it.
- Merging two devices uses the newer `updatedAt` for the whole contact.

## Screenshots

Headless checks already cover light desktop, dark desktop, and a 390×844 light list, using the example book. If you change the layout, run `node tests/ui-smoke.mjs` again. Do not put real people's data in fixtures or captures.
