# Requirements

This is the checklist for Devistic Contacts on the `contacts` branch. Each row is something the app is expected to do, and where that behaviour lives.

| Requirement | How it is met |
| --- | --- |
| MIT, free to use | `LICENSE` |
| Static site, no build step | `index.html`, `assets/`, `lib/`. No bundler and no `package.json`. |
| No CDN and no third-party scripts | Pages load only files from this folder. The CSP `script-src 'self'` is in `index.html` and in `server/local-server.mjs`. |
| No tracking | No analytics. `noindex`. GitHub is contacted only when you push or pull. |
| Contact fields: name, phones, emails, company, role, address, birthday, notes, tags, favourite, photo or letter | `lib/model.mjs` and the editor in `assets/app.js`. |
| Several phones and emails | Repeating rows. vCard and CSV read and write each one. |
| Photo stored locally and compressed | Canvas JPEG, longest edge 512, quality 0.72. Blob in IndexedDB `photos`. Letter avatar when there is no photo. |
| Fast search on name, phone, email, and tag | `lib/search.mjs`. Company, role, address, and notes are included too. A digit query matches the phone even if spaces differ. |
| Groups and filters | Tags are groups. Sidebar filters: all, favourites, due this week, birthdays (30 days), one group, duplicates. A group can be renamed or removed. |
| Duplicate detection and merge | `lib/dedupe.mjs`. Phone, email, and same multi-word name plus company are grouped. Same name alone is "similar" until you merge it. Merge keeps the contact you chose when a single field is filled on both, and unions phones, emails, and tags. |
| Birthday reminders | `lib/reminders.mjs`. Next occurrence, including 29 February observed on 28 February in other years. A birthday is due this week when it falls in the next 7 days, including today. |
| Stay-in-touch cadence | Daily, weekly, or monthly per contact. Monthly clamps the day (31 January becomes 28 or 29 February). "Mark contacted" sets the anchor to today. |
| Due this week | Overdue follow-ups, follow-ups due within 7 days, and birthdays within 7 days. A daily cadence is always on this list after the contact exists. |
| Tap to call, email, WhatsApp | `tel:`, `mailto:`, and `https://wa.me/` from `lib/phone.mjs`. Landlines labeled home or work do not get WhatsApp. Pakistani mobiles (`+923`) do. |
| vCard 3.0 import and export, many contacts, escapes | `lib/vcard.mjs`. Folding, `\,` `\;` `\n`, repeated `TEL` and `EMAIL`, quoted-printable notes. Export is always 3.0. |
| CSV import and export, Google and Outlook columns | `lib/csv.mjs`. |
| JSON backup | `lib/backup.mjs`. Format `devistic-contacts` version 1. |
| Print-friendly list | `#print-sheet` and the print stylesheet. Prints the list you are filtering, or the whole book from the duplicates view. |
| Light, dark, and system theme with Devistic colours | `assets/theme-boot.js`, `assets/styles.css`. Choice is stored in `localStorage` under `devistic-contacts-theme`. |
| Offline installable PWA | `manifest.webmanifest`, `sw.js`, icons. Network first, cache fallback. |
| IndexedDB storage | `assets/db.js`. Database `devistic-contacts`. |
| Optional file sync | Download and import. Chromium can also keep a chosen file (`showSaveFilePicker`). |
| Optional private GitHub repo sync | `lib/github.mjs` and the Sync dialog. Token stays in IndexedDB. |
| Optional passphrase encryption | PBKDF2-SHA-256, 310,000 iterations, AES-256-GCM. The iteration count is stored in the file. |
| Keep the typed phone number | `raw` is stored and edited. `e164` is derived. CSV writes `raw`. vCard writes E.164 plus `X-DEVISTIC-RAW` when they differ. |
| Pakistan `+92` | See `lib/phone.mjs` and the phone section of `README.md`. |
| Run with `node server/local-server.mjs` on 127.0.0.1 | `server/local-server.mjs`. Default port 4173. |
| `run-windows.bat` and `run-mac.command` | At the branch root. |
| Unit tests for vCard, CSV, dedupe, and due logic | `tests/vcard.test.mjs`, `tests/csv.test.mjs`, `tests/dedupe.test.mjs`, `tests/reminders.test.mjs`. Run with `node --test`. |
| Headless UI check and light, dark, and mobile screenshots | `tests/ui-smoke.mjs`. Uses fictional examples only. |
| Docs at the branch root | `README.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `LICENSE`, `AGENT-HANDOFF.md`. |
| Do not change GitHub Pages settings | No Pages API calls. Hosting steps are documented for a fork or a local run. |
| Do not edit `main` or other branches | All of this is on `contacts` only. |

## Out of scope on purpose

These were not required and are not built:

- An account on a Devistic server.
- Reading the phone's address book directly (export a vCard from the phone and import it).
- More than one postal address per contact.
- Background notifications when a reminder comes due. The due list is visible when you open the app.
- Merging two GitHub copies field by field when both changed. Sync uses the newer `updatedAt` for the whole contact.
