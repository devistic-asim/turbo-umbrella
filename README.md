# Devistic Bookmarks

Yeh ek muft, open-source (MIT) URL saver hai: har link ke sath naam aur tafseel, browser mein aur Windows, Mac, aur Linux par. Sync tabhi hota hai jab aap khud chahein.

Devistic Bookmarks saves links with a name, a description, tags, and a folder. The list lives in this browser (IndexedDB). Nothing is sent to Devistic. You can export it, sync a file you own, and install a small Chrome extension that hands the current page to the local app.

The app is static. There is no build step and no third-party script.

## Run it on this computer

You need Node.js 20 or newer. The server listens on `127.0.0.1` only.

```bash
node server/local-server.mjs
```

Then open http://127.0.0.1:8787

- Windows: double-click `run-windows.bat`
- Mac: double-click `run-mac.command` (if macOS blocks it, run `chmod +x run-mac.command` in Terminal and open it from there)
- Linux: `./run-linux.sh` or the `node` command above

Set `PORT` if 8787 is taken. The extension's default address is port 8787, so change that field in the popup to match.

Opening `index.html` as a `file://` page is not supported. Modules, the service worker, and the extension inbox need a website or this local server.

## Host it yourself

Do not change GitHub Pages on the upstream `devistic-asim/turbo-umbrella` repository. Pages can use only one branch, and this branch is not that setting.

On a fork or any repo you control:

1. Push the `bookmarks` branch.
2. Settings → Pages → Deploy from a branch.
3. Choose branch `bookmarks` and folder `/` (root). Save.
4. Open `https://YOUR-USER.github.io/YOUR-REPO/`.

`.nojekyll` is included so GitHub Pages does not run Jekyll over the files. Any other static host works the same way: publish this directory as-is. The app uses relative URLs, so it can live in a subpath.

The browser extension does not post bookmarks to GitHub Pages. It posts them to the local server. On a hosted copy, use the bookmarklet (Import / export) or add links in the page. GitHub and Google Drive sync still run in the browser on a hosted copy.

## What you can do

- Add, edit, and delete a bookmark with a name, URL, description, tags, folder, and favourite flag. Created and updated times are stored.
- Search, filter by folder, tag, or favourite, and sort.
- If you save a URL that is already in the list, you can merge the two or keep both. Merge keeps the notes and tags, and puts a copy of what was folded in under Kept copies.
- Select several bookmarks and delete or move them.
- Site icons are loaded from each site's `/favicon.ico` in the browser. If that fails, a letter avatar is shown. You can turn icons off in Sync.
- Check visible links. A reply the browser can read is marked OK or broken. If the browser is blocked (usually CORS), the link is marked **unknown**, not broken.
- Paste a URL to pre-fill the title and description when the page allows the browser to read it. Otherwise the fields stay blank and the status line says why.
- Drag the bookmarklet to the bookmarks bar. It opens Add with the page title and meta description.
- Keyboard shortcuts are listed under Shortcuts. `N` new, `/` search, `S` sync, `I` import, `?` help.
- Light, dark, and system theme, using the Devistic colours (navy `#1E293B`, slate `#637285`, light background `#F5F9FC`, green `#20B683`, cyan `#3BC1E6`, yellow `#FFEB5B`).
- Installable as a PWA. After the first load, the shell works offline. Your bookmarks are in IndexedDB and do not need the network.

## Import and export

- Netscape bookmarks HTML (the file Chrome and Firefox export), JSON, and CSV.
- JSON keeps ids, trash (deletes), and kept copies, then merges.
- HTML and CSV add new links and merge when the URL is already saved.
- Download a read-only HTML page of one folder. It only displays links.

## Sync

All of these are optional.

- A JSON file, via the File System Access API in Chromium, or download and upload anywhere.
- The local server's `data/library.json` when you are on `127.0.0.1` (Sync → Sync local server file).
- A file in a GitHub repository you own. Use a fine-grained personal access token that can read and write contents of that one repo. Prefer a private repo. The token stays in this browser and is sent only to `api.github.com`.
- Google Drive app data (not your main Drive). You supply an OAuth client id. The app uses PKCE. A Desktop (public) client does not need a secret. Register the redirect URI shown in the Sync dialog exactly. A client secret can be stored if Google requires one; a secret typed into a page is not confidential.
- Optional encryption of the synced file: AES-256-GCM, key from your passphrase with PBKDF2-SHA-256 and 600,000 rounds. The passphrase is not saved in the file and cannot be recovered. "Remember in this tab" uses `sessionStorage` only.

Merging is per bookmark. The newer `updatedAt` wins. The older copy is kept under Kept copies so it is not thrown away. If the remote file changed during the write, the app reads it again, merges, and writes once more. Turning encryption on replaces a readable remote file with an encrypted one; the host may still keep the old readable copy in history (GitHub commits, for example).

## Browser extension

The extension is in `extension/`. It is Manifest V3.

1. Start the local server.
2. Open `chrome://extensions`.
3. Turn on Developer mode.
4. Load unpacked and choose the `extension` folder.
5. Open a normal http or https page, open the popup, edit the name and description, and press Save.

The popup reads the page title and the meta description. Save posts the link to the local inbox. The open app files it within a few seconds. If the server is not running, the link stays in extension storage until the server is back and the popup or the browser starts again.

Permissions, and nothing else:

| Permission | Why |
| --- | --- |
| `activeTab` | Read the current tab's URL and title when you open the popup. |
| `scripting` | Read the meta description on that tab. |
| `storage` | Remember the local app address and links waiting for the app. |
| `http://127.0.0.1/*` and `http://localhost/*` | Hand the link to the app on this computer. |

## Tests

```bash
node --test tests/*.test.mjs
```

That covers the HTML, JSON, and CSV parsers, duplicate detection and merge, last-writer-wins (the older copy is kept), the encryption round-trip, and the local server. There are no runtime dependencies.

A browser smoke check (needs Chrome) is `node scripts/smoke.mjs` after `npm install --prefix /tmp/pw puppeteer-core` if puppeteer is not already available. See `AGENT-HANDOFF.md`.

## More detail

- [REQUIREMENTS.md](REQUIREMENTS.md) — what it must do, and what it needs
- [ARCHITECTURE.md](ARCHITECTURE.md) — how the pieces connect, and the file format
- [SECURITY.md](SECURITY.md) — the threat model, without an audit claim
- [ROADMAP.md](ROADMAP.md) — what is not built yet
- [AGENT-HANDOFF.md](AGENT-HANDOFF.md) — notes for the next person changing this branch

## License

MIT. See [LICENSE](LICENSE).
