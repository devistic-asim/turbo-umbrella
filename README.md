# Devistic Expenses

A private expense and income tracker that runs in the browser. There is no account, no analytics, no build step, and no third-party script. Money is stored as integer minor units (paisa, cents) so totals do not drift.

The page is in English and Roman Urdu. PKR is the rate pivot. USD, EUR, GBP, AED, SAR, INR, JPY, CNY, and currencies you add are converted with rates you type yourself. Nothing is fetched for prices.

## Run it on this computer

Node.js 20 or newer is enough. From this folder:

```bash
node server/local-server.mjs
```

The server listens on `127.0.0.1` only and opens `http://127.0.0.1:4173/`. If that port is taken:

```bash
node server/local-server.mjs 4174
```

Set `NO_OPEN=1` to skip opening a browser. Double-click `run-windows.bat` on Windows, or `run-mac.command` on macOS. The Mac file needs to be executable (`chmod +x run-mac.command`) the first time if the browser blocks it.

The ledger stays in IndexedDB in that browser profile. Use the same browser each time.

## Add an entry

Type the amount and press Enter. The date is today, the category and payment stay on your last choice, and the currency is your display currency until you change it. Income and expense are the two buttons above the amount. A note and a receipt photo are optional. The photo is resized in the browser and stored only on this device.

## What the page shows

Day, week, month, and year each have income, expense, and what is left. The month chart groups spending by week so the bars stay readable. The day chart shows the last 14 days. Weeks start on Monday unless you switch them to Sunday.

Categories have a color and an icon. You can add your own, archive one that is already used, or delete one that is not. Recurring rules (rent, subscriptions) create a row for each date through today. Editing a rule does not rewrite rows already created. Deleting one generated row skips that date so it does not come back.

A monthly budget per category warns at 80% and again when spending passes the limit. Search covers the open period, or all dates if you tick that box. Edit and delete can be undone from the toast or the Undo button (and Ctrl+Z or Cmd+Z when you are not typing in a field).

## Backup

- **CSV** is UTF-8 with a byte-order mark and CRLF line endings so Excel and Chrome open it. Amounts are exact in `amount_minor`. Cells that start with `=`, `+`, `-`, or `@` are prefixed so a spreadsheet does not treat them as formulas. CSV does not include receipt photos.
- **JSON** is the full ledger. Receipt photos are included when that box is checked. The GitHub token is left out unless you explicitly include it.
- **A file you choose** uses the File System Access API in Chromium. Other browsers should use Download and Import.
- **Your own GitHub repo** is optional. The token stays in this browser and is sent only to `api.github.com`. Use a fine-grained token that can read and write one private repository. Push and pull are manual. Receipt photos are left out of that file unless you opt in, because the contents API is a poor place for large images.
- **Passphrase encryption** uses AES-GCM and PBKDF2 (SHA-256, 150,000 iterations) in WebCrypto. If you lose the passphrase, the file cannot be opened. There is no recovery.

Sample exchange rates ship with the page so converted totals are not blank. They are not live prices. Edit them under Currencies before you rely on a converted total. Rates are always "how many PKR equal 1 unit", even if the display currency is USD or something else.

## Install and offline

The page is a progressive web app. After one successful load, the shell works offline. The ledger was never on a server. Add it to the home screen or install it from the browser menu. Updates apply the next time the browser can reach the files.

## Hosting

Do not change this repository's GitHub Pages settings. `main` is only an index of other branches, and another branch may already be published.

To put this tracker on the web, fork the repository and point **that fork's** Pages source at the `expenses` branch, folder `/ (root)`. Or keep using the local server above. There is a `.nojekyll` file so Pages would serve the `assets` folder as files rather than Jekyll.

## Checks

```bash
node --test scripts/test-core.mjs scripts/test-server.mjs scripts/test-static.mjs
```

That covers money math, rate conversion, week and month boundaries, recurrence (including 31 January and 29 February), CSV round-trip, encrypted backups, and the loopback server. The browser test is separate and needs Chrome plus `puppeteer-core`, which is not part of the app:

```bash
npm install --no-save puppeteer-core
node scripts/ui-test.mjs
```

## Privacy

No tracking cookies, no analytics, no CDN, no font host. The only network call the page can make is the GitHub request you start yourself. A content security policy blocks other origins.
