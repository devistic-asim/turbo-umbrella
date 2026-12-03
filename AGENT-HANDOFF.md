# Agent handoff

This branch is the Devistic Expenses tracker. `main` is only an index of other branches. Do not commit to `main`, do not merge this into `main`, and do not change the repository's GitHub Pages settings. Another branch may already be the Pages source.

## Run

```bash
node server/local-server.mjs
```

Loopback only: `http://127.0.0.1:4173/`. Launchers: `run-windows.bat`, `run-mac.command`.

## Test

```bash
node --test scripts/test-core.mjs scripts/test-server.mjs scripts/test-static.mjs
```

Browser check, not required to boot the app:

```bash
npm install --no-save puppeteer-core
node scripts/ui-test.mjs
```

That script needs Google Chrome at `/usr/bin/google-chrome` or you must change `executablePath`. It writes light, dark, and mobile screenshots under `/opt/cursor/artifacts` when that directory exists. `node_modules` from that install must not be committed.

## Map

| File | Role |
| --- | --- |
| `index.html` | Page shell and forms |
| `assets/core.js` | Money, dates, recurrence, CSV, merge, crypto, GitHub URL checks. Shared with Node |
| `assets/app.js` | UI, charts, undo, import |
| `assets/db.js` | IndexedDB |
| `assets/sync.js` | Download, File System Access, GitHub contents API |
| `assets/styles.css` | Devistic tokens, light and dark |
| `assets/theme-init.js` | Theme before first paint |
| `sw.js` | Offline shell. Bump `CACHE` when shipped assets change |
| `server/local-server.mjs` | Static server. `startServer` is imported by tests and does not open a browser |
| `scripts/test-core.mjs` | Unit tests |
| `scripts/make-icons.mjs` | Regenerates the PNGs. The PNGs are already committed |

`assets/core.js` is a classic script that also sets `module.exports`. Do not add `"type": "module"` to `package.json` without splitting that file. The package has no dependencies.

## Invariants

- Amounts are safe integers of minor units. Do not store money as a JavaScript float.
- Rates are integers: PKR major units times `1000000` per 1 major unit of the other currency. The pivot stays PKR.
- Do not call a network API except the GitHub contents API the user starts. Do not add a CDN.
- The GitHub token must not be written into a backup unless the include-token box is on. Tests cover the default strip.
- Generated recurrence uses `ruleId|occurrenceDate`. Skipping a date must survive the next page load.
- The server must keep binding `127.0.0.1` only.
- User-entered notes go through `textContent` or an escaped CSV field. Do not assign note text with `innerHTML`.

## Limits to remember

- Sample rates are placeholders.
- Per-row currency conversion is rounded half up, away from zero for the bigint helper.
- GitHub push is last-write for that file. Photos are omitted unless opted in, and a payload over about 4 MB is refused.
- File System Access handles exist in Chromium. Elsewhere the user downloads and imports.
- A lost passphrase cannot be recovered.
- The service worker is network-first and falls back to the cache. The first visit needs the server or host.
- Month charts are weekly buckets. The totals are still the calendar month.
- Category colors come from the brand set. Expense red (`#B42318` / `#F0A8A0`) is an extra functional color because the brand palette has no red that passes as text.

## Data

See `ARCHITECTURE.md` for the version 1 JSON document and the CSV header. Bump `version` in `core.js` (`VERSION`) if a stored shape changes, and write a migration in `assets/db.js` (`DB` version) rather than wiping the user ledger.
