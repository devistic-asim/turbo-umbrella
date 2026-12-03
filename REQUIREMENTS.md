# Requirements

This is the checklist for the expense tracker on the `expenses` branch. The default branch `main` is an index of other work and is not part of this tool.

| Need | Where it is met |
| --- | --- |
| Free, MIT, static, no build step | `LICENSE`, plain HTML/CSS/JS, no bundler |
| No CDN, no third-party scripts, no tracking | `scripts/test-static.mjs`, Content-Security-Policy in `index.html` |
| Daily, weekly, monthly, and yearly totals | Period switch in `index.html`, `periodRange` and `summarize` in `assets/core.js` |
| Quick add: amount, category, note, today, payment | `#quick-form`. Enter submits. Date defaults to today |
| Income and expense | Kind control on the quick add and on each row |
| Categories with icon, color, and custom ones | Seed list in `defaultCategories`. Categories panel adds, archives, and deletes |
| Recurring rent and subscriptions, generated automatically | Rules panel. `occurrenceDates` and `materializeRules`. Runs on load and when the window is focused |
| Simple charts: breakdown, trend, budget vs actual | SVG and HTML bars in `assets/app.js`. No chart library |
| Monthly budget per category, with warnings | Budgets panel. Warning at 80%, over at 100% (`budgetLevel`) |
| Multi-currency, PKR first, manual rates, no network | `CURRENCIES`, rate pivot PKR, Currencies panel |
| Search and filters | Note, category, amount, kind, payment, and an all-dates switch |
| Edit and delete with undo | Row actions, toast, header Undo, Ctrl/Cmd+Z |
| Simple layout, no bill-splitting | One page. Split bills are out of scope |
| CSV and JSON import/export, Chrome-friendly CSV | Backup panel. UTF-8 BOM, CRLF, formula neutralization |
| Optional receipt photo, compressed, local | Canvas resize to 1280px JPEG, stored in IndexedDB |
| Light, dark, and system theme with Devistic colors | `assets/theme-init.js`, `assets/styles.css`. Navy `#1E293B`, slate `#637285`, light background `#F5F9FC`, green `#20B683`, cyan `#3BC1E6`, yellow `#FFEB5B` |
| English and Roman Urdu | Language switch. `lang="ur-Latn"` in Roman mode |
| Offline installable PWA | `manifest.webmanifest`, `sw.js`, icons |
| IndexedDB | `assets/db.js`, database `devistic-expenses` |
| Optional file sync and optional private GitHub repo | `assets/sync.js`. Token stays local. Optional AES-GCM passphrase |
| Integer minor units | `parseMoney`, `convertMinor`, `divRound` |
| Local server on 127.0.0.1 only, plus Windows and Mac launchers | `server/local-server.mjs`, `run-windows.bat`, `run-mac.command` |
| Unit tests for money, recurrence, period boundaries, CSV | `scripts/test-core.mjs` |
| Headless UI check and light, dark, and mobile screenshots | `scripts/ui-test.mjs` |
| Docs at the branch root | This file, `README.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `LICENSE`, `AGENT-HANDOFF.md` |
| Do not change GitHub Pages settings | Not automated. Hosting is documented as a fork or a local run |

## Out of scope on purpose

Bill splitting, live exchange rates, bank SMS parsing, reminders, and multi-user accounts are not in this version. See `ROADMAP.md`.
