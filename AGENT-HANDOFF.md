# Agent handoff

Roz lives on the branch `todo`. `main` is only an index of branches. Do not commit to `main` from this work. The parent agent updates the index. Do not change this repository's GitHub Pages settings. A repository can publish one branch, and this app documents how to host a fork instead.

## What this is

A static, MIT-licensed to-do page for daily, weekly, and monthly tasks. No build, no npm install, no CDN, no tracker. Data stays in IndexedDB unless the person exports it or pushes to a repository they name.

## Layout

- `index.html`, `manifest.webmanifest`, `sw.js`, `icons/` — the site.
- `assets/dates.js`, `assets/recurrence.js` — calendar math. Change these only with tests.
- `assets/parse.js` — quick add. Add a phrase by adding a test in `tests/parse.test.mjs` first.
- `assets/model.js`, `assets/streaks.js` — document, views, streaks.
- `assets/app.js`, `assets/styles.css`, `assets/i18n.js` — interface.
- `assets/store.js`, `assets/crypto-box.js`, `assets/github.js` — storage and sync.
- `server/local-server.mjs` — `127.0.0.1` only.
- `run-windows.bat`, `run-mac.command` — launchers. Keep the batch file CRLF.
- `tests/*.test.mjs` — `node --test`. `tests/ui-run.mjs` — headless Chrome.
- `REQUIREMENTS.md`, `ARCHITECTURE.md` — the contract and the file format.

## Run and test

Node 18 or newer serves the app. Node 22 or newer runs the tests, because the UI runner uses the global `WebSocket`.

```bash
node server/local-server.mjs
node --test tests/*.test.mjs
node tests/ui-run.mjs
```

`ui-run.mjs` writes `roz_light_desktop.png`, `roz_dark_desktop.png`, and `roz_light_mobile.png` under `$ROZ_SHOTS` or `/tmp/roz-shots`. It fails if the console reports an error, if the Devistic background colors are wrong, or if the sample tasks do not land in Today and Upcoming.

Recurrence tests that must keep passing:

- 31 January through June, clamp and skip, with March still on the 31st.
- 29 February 2028 through 2032, clamp and skip.
- Daily dates across 8 March 2026 and 1 November 2026.
- The same expectations under `TZ=America/New_York`, `Pacific/Auckland`, and `UTC` (`tests/dst-local.mjs`).
- Every 2 weeks on Monday and Wednesday does not fire in the off week.
- The 5th Monday is skipped when the month does not have one.

## Rules that are easy to break

- Do not add a day by adding 86400000 ms. Use `addDaysKey`.
- Do not move the monthly day number onto the clamped day. February's 28th must not become the new anchor day.
- Escape any task string that reaches HTML. `assets/text.js` does this. The UI test rejects an `<img>` parsed out of a title.
- Do not put the GitHub token in the export, the URL, or a log line. It lives under the IndexedDB key `token`.
- Do not store the passphrase. `crypto-box.js` holds it only for the call.
- The server host is the exported constant `HOST`. Tests assert it is `127.0.0.1`.
- Keep script and style URLs relative and same-origin. `tests/static.test.mjs` fails if an asset references any origin other than `https://api.github.com`.
- Green, cyan, and yellow are button and mark fills with navy text. Slate `#637285` is too faint on navy; the stylesheet uses a lighter slate there on purpose.

## Limits, on purpose

- Notifications do not fire when the tab and the installed app are both closed.
- A missed repeating occurrence older than 14 days is not shown as a backlog. The streak still breaks.
- Upcoming can list the same daily task once per day for 30 days. The sidebar counts distinct tasks.
- Firefox and Safari do not link a local file. Download and import still work.
- GitHub's contents API is a single file, not a sync protocol. A 409 means pull, then push.
- A time that falls in the skipped daylight-saving hour is interpreted by the browser (usually moved forward). The repeated hour notifies once.
- Roman Urdu in the parser is the phrase list in `parse.js`, not a general translator.
- Undo restores tasks, not the theme or the token. It is memory-only and capped at 50 steps.

## Shipping

Push to the branch `todo`. Do not open a pull request into `main`. Merging this tree onto `main` would replace the branch index.
