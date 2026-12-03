# Devistic Contacts

A private address book that runs in the browser. It is free, MIT licensed, and has no build step, no CDN, and no tracking. Contacts stay in this browser unless you export them or sync them yourself.

Open it from this branch. `main` is only the umbrella index and does not contain this app.

## Run it on this computer

Node.js 18 or newer is required. Nothing else is installed.

```bash
node server/local-server.mjs
```

Then open http://127.0.0.1:4173/ . The server listens on `127.0.0.1` only.

- Windows: double-click `run-windows.bat`.
- Mac: double-click `run-mac.command`.

The page is also a static site. Any static host can serve this folder. Do not open `index.html` as a `file://` URL: modules, IndexedDB, and the service worker need HTTP.

## What you can do

- Keep a contact's name, several phones and emails, company, role, one address, birthday, notes, tags, a favourite mark, and a photo.
- Photos are resized in the browser to a JPEG at most 512 pixels on the long edge. A contact with no photo gets a letter avatar.
- Search name, phone, email, tag, company, role, address, and notes. Digits match a phone even when the spacing differs.
- Filter favourites, a group, birthdays in the next 30 days, and everything due this week.
- Find duplicates from a shared phone, a shared email, or the same multi-word name at the same company. Same name alone is listed as similar and is not merged until you confirm.
- Set a daily, weekly, or monthly stay-in-touch cadence. Due this week includes overdue follow-ups, follow-ups in the next 7 days, and birthdays in the next 7 days. A daily cadence stays on that list.
- Call, email, or open WhatsApp from the contact. WhatsApp is offered when the number has a country code and is not a labeled landline, except Pakistani mobiles (`+923…`), which always get a WhatsApp link.
- Import and export vCard 3.0 (many contacts in one file), CSV that maps Google Contacts and Outlook columns, and a JSON backup.
- Print the list you are looking at.
- Switch light, dark, or system theme. Colours are the Devistic set: Navy `#1E293B`, Slate `#637285`, Light background `#F5F9FC`, Green `#20B683`, Cyan `#3BC1E6`, Yellow `#FFEB5B`.
- Install it as an offline PWA. The service worker caches the app shell and falls back to that cache when the network is down. Contacts themselves are in IndexedDB, not in the cache.

**Load examples** adds fictional people (`example.com`, `555` numbers) so you can try the screen. It does not add real contacts.

## Phone numbers

The text you type is kept on the contact and written back out in CSV. A separate E.164 value is added only when the number is unambiguous.

Pakistan is assumed for national numbers:

- `0300 5550101`, `3005550101`, `923005550101`, `+92 300 5550101`, and `0092…` become `+923005550101`.
- A trunk `0` landline such as `021-5550142` becomes `+92215550142`.
- A leading `+` is treated as already international, so `+1 202 555 0148` stays `+1`.
- `ext 12` or `x12` is kept as an extension. The typed line is not replaced.
- Words, or a number that is too short to place, are stored as typed and are not given a country code.

## Files, encryption, and GitHub

JSON backup is the full book, including photos as data inside the file and tombstones for deletes.

A passphrase encrypts that file with PBKDF2-SHA-256 (310,000 iterations) and AES-256-GCM. The passphrase is not saved. The wrong passphrase will not open the file. Without a passphrase the JSON is plain text.

In Chromium you can choose a file and read or write it later. Other browsers can download the JSON and import it again.

GitHub sync writes one file in a repository you name, using the Contents API. Use a private repo and a token that can only see that repo. The token is stored in IndexedDB on this device and is not encrypted. It is sent only to `api.github.com`, and it is never put in the URL. Push refuses a backup larger than 900,000 bytes, which is the practical contents-API size. Pull can merge by contact id (newer `updatedAt` wins) or replace this device.

## Tests

```bash
node --test
node tests/ui-smoke.mjs
```

`node --test` covers vCard parse and serialize (escapes, folded lines, repeated phones and emails), Google and Outlook CSV mapping, duplicate grouping and merge, and reminder due dates. The UI script needs Chrome and checks the page headlessly. It uses only the fictional examples.

## Hosting

This work does not change GitHub Pages settings on `devistic-asim/turbo-umbrella`.

To publish a copy yourself:

1. Fork the repository, or clone it.
2. Serve the `contacts` branch from a static host you control, or run `node server/local-server.mjs`.
3. If you use GitHub Pages on your fork, you choose the branch. Set Pages to deploy from `contacts` and `/ (root)`. This repository's Pages settings were left untouched.

A project site for a fork is `https://<your-user>.github.io/turbo-umbrella/` only after you turn Pages on for that fork. There is no analytics snippet to remove.

## Privacy

There is no account, no cookie banner, and no third-party script. The only network call the app makes by itself is optional and starts when you push or pull GitHub. Call, email, and WhatsApp links open only when you use them. Remote photos inside a vCard are ignored so a file cannot make the page fetch them.

## License

MIT. See `LICENSE`.
