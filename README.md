# Devistic Vault

Devistic Vault is a free, MIT-licensed credentials manager. It stores logins, server connections, API tokens, secure notes, and TOTP secrets. The vault is encrypted on your device before it is saved. There is no account with us, no server of ours, and no analytics.

You can use it as a web app, install it as an offline PWA, run it on Windows, macOS, or Linux with Node, and load a Manifest V3 browser extension that asks before it saves a login.

This branch is the app. The repository's default branch is only an index of other work and is not modified by this branch.

## Features

- AES-256-GCM vault file. The master password wraps a random data key with PBKDF2-SHA256, 600,000 iterations. Details and limits are in [SECURITY.md](SECURITY.md).
- Optional recovery key, shown once, that wraps the same data key.
- IndexedDB cache of the ciphertext, plus sync of that ciphertext through a local file (File System Access API, or download and upload), a private GitHub repo, or Google Drive app data.
- Conflict handling keeps the newer item and stores the older one in item history.
- Folders, tags, search, favourites, a password generator, TOTP codes, a strength meter, and a reuse check.
- Optional Have I Been Pwned check. Only the first five characters of a SHA-1 hash are sent, and only after you opt in and press the button.
- Auto-lock, best-effort clipboard clearing, trash and restore, and history restore.
- Import from Bitwarden JSON (unencrypted export), Chrome CSV, Firefox CSV, and KeePass CSV. Card rows are skipped. Export the encrypted file, or a plaintext CSV after typing `EXPORT`.
- Light, dark, and system themes using the Devistic colours.
- Extension prompt: **Save to vault?** with Review, Not now, and Never for this site. Nothing is stored until you edit the review screen and press Save. The offer is off by default.

## Screenshots

The shots below are from the automated browser and extension tests on a disposable vault.

![Create vault](docs/screenshots/01-create.png)

![Recovery key shown once](docs/screenshots/02-recovery.png)

![Vault with a login and a TOTP item](docs/screenshots/03-vault.png)

![Extension prompt after a local test login](docs/screenshots/07-save-prompt.png)

![Review screen before save](docs/screenshots/08-review.png)

## Quick start

You need a current Chromium or Firefox for the web app, and Node.js 20 or newer for the local server and the tests. The extension was exercised in Chrome. Firefox is wired for Manifest V3 but was not run here.

### Web, from this folder

```bash
node server/local-server.mjs
```

Open `http://127.0.0.1:8787/`. The server accepts connections on `127.0.0.1` only. Create a vault, save the recovery key, then add items.

Double-click `run-windows.bat` on Windows, or `run-mac.command` on macOS. On Linux use the same `node` command.

The app is a static site plus a service worker. After the first load from this server it can open offline. `file://` will not work, because the modules and the service worker need HTTP.

### Browser extension

1. Open `chrome://extensions` (Edge and Brave use the same page; Firefox: `about:debugging` → Load Temporary Add-on and pick `extension/manifest.json`).
2. Turn on Developer mode and choose **Load unpacked**. Select the `extension/` folder.
3. Open the extension's options. Create a vault and save the recovery key. **Offer to save logins** stays off until you enable it. Autofill stays off until you enable it.
4. On a normal login form, submit it. If the offer is on and the site is not excluded, the page shows **Save to vault?** Choose **Review**, edit the fields, and press **Save**. **Not now** discards the prompt. **Never for this site** adds the origin to the exclude list.

The extension keeps its own encrypted vault in `chrome.storage.local`. It does not share IndexedDB with the web app. Move a vault between them by downloading the encrypted file from one and merging it in the other. Both sides use the same file format.

### Sync

Open Settings after unlocking.

**Local file, Syncthing, or Dropbox.** Link a file, or download `vault.devistic.json` and put that file in a folder those tools already sync. The file is ciphertext. If two copies diverge, use **Merge an encrypted vault file**. The older item body is kept in history.

**GitHub.** Create an empty private repository. Create a fine-grained personal access token whose only repository is that one, with Contents set to Read and write. Paste `owner/repo` and the token. The token is encrypted in this browser and is not written into the uploaded vault file. Device login is also implemented, but it asks for GitHub's broad `repo` scope and it needs this local server because `github.com` blocks browser CORS. Prefer the fine-grained token.

**Google Drive.** Create an OAuth client of type Web application in Google Cloud Console, enable the Drive API, and add yourself as a test user. The app shows the exact redirect URI (`http://127.0.0.1:8787/oauth.html` when you use the local server). Paste the client id, not a client secret. The requested scope is `https://www.googleapis.com/auth/drive.appdata`, which is hidden app storage, not your Drive files. Google’s token endpoint does not allow a browser page to exchange the code directly, so the exchange goes through the local server. A purely static host cannot finish Drive sign-in.

### Hosting it yourself

Do not expect a hosted demo from this repository. GitHub Pages serves one branch per repo, and this branch does not change that setting.

To host a copy, fork the repo, push this `vault` branch, and in the fork set Pages to the `vault` branch and the root directory. There is no build step. You will not get Google Drive sign-in or GitHub device login on Pages, because those need the loopback proxy. A fine-grained GitHub token, download and upload, and the encrypted vault itself still work. Anyone who opens the site gets an empty vault in their own browser. There is no shared account.

### Optional desktop shell

You do not need Tauri or Electron. The Node server is enough for a local window: open the URL in the browser, or use your browser's "install app" action for the PWA.

If you later wrap it:

- Point the wrapper at `http://127.0.0.1:8787/` or at the `index.html` files with a custom protocol that still allows ES modules.
- Keep the window's origin stable so IndexedDB survives.
- Do not add a remote update server that can replace `shared/crypto.js` without you noticing.
- Tauri's webview and Electron's `protocol.handle` both work. Neither is included in this repo.

## Tests

```bash
node --test --test-timeout 180000
```

That runs the crypto round trip (including a real 600,000-iteration unlock), wrong-password and tamper checks, import parsers, TOTP vectors, merge behaviour, and a loopback check of the local server.

Two extra scripts drive Chrome. They are not part of `node --test` because they start a browser:

```bash
node scripts/smoke-browser.mjs
node scripts/smoke-extension.mjs
```

The second one loads the unpacked extension through Chrome's DevTools `Extensions.loadUnpacked` API. Current branded Chrome ignores `--load-extension`.

## Project map

| Path | What it is |
| --- | --- |
| `index.html`, `js/`, `css/`, `sw.js` | The web app |
| `shared/` | Crypto, vault model, import, export, sync clients |
| `extension/` | Manifest V3 extension. `extension/lib/` is a copy of the shared modules it needs |
| `server/local-server.mjs` | Loopback static server and OAuth proxy |
| `test/` | Unit tests and browser smokes |
| `test-pages/login.html` | Local login, check-in, and payment forms for the extension |

`node scripts/sync-lib.mjs` refreshes `extension/lib/` from `shared/`. The unit tests fail if the copies drift.

## More

- [REQUIREMENTS.md](REQUIREMENTS.md)
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [SECURITY.md](SECURITY.md)
- [ROADMAP.md](ROADMAP.md)
- [AGENT-HANDOFF.md](AGENT-HANDOFF.md)
- [LICENSE](LICENSE)
