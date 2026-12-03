# Pictures

Pictures is a small, free, MIT-licensed tool for keeping pictures on your own device and turning one into Base64, HTML, Markdown, or CSS when you ask.

Tasveerain isi device par rehti hain. Base64 sirf tab banta hai jab aap copy karte ho. Sync tabhi hota hai jab aap khud button dabate ho.

The page is static. There is no build step, no account, no tracker, and no third-party script. Pictures are stored as image files (Blobs) in IndexedDB, which is smaller than saving Base64 all the time.

## Run it on this computer

Node.js 20 or newer is enough.

- Windows: double-click `run-windows.bat`
- Mac: double-click `run-mac.command` (if macOS blocks it, run `chmod +x run-mac.command` once)
- Any system: `node server/local-server.mjs`

The server listens only on `127.0.0.1`, port `8787`. Open http://127.0.0.1:8787. Set `PORT` if you need another port. Setting `HOST` to anything except `127.0.0.1` or `localhost` makes the server exit.

## What you can do

- Drop, paste, or pick many pictures. On a phone, Camera opens the camera.
- Review before and after size, then save. Quality, max edge, WebP/JPEG/PNG/original, and a metadata strip are on the drop area.
- Name, notes, tags, albums, search, favourites, and a date log grouped by day, week, or month.
- Use panel: copy a data URI, raw Base64, an HTML `<img>`, Markdown, or a CSS `background-image`, or download the file.
- A large Base64 payload (1.5 million characters or more) is warned about before you copy it.
- Decoder: paste Base64 or a data URI, preview it, and save the decoded file as-is.
- Download a ZIP of the current view, or a JSON backup that can be imported (merge or replace).
- Optional folder sync in Chromium (File System Access), or sync to your own GitHub repository. A passphrase encrypts the files first. The token and passphrase handling is described in `ARCHITECTURE.md`.
- Light, dark, and system theme. English and Roman Urdu.
- Installable offline from the browser once the page has loaded (service worker).

## Tests

```bash
node --test test/*.test.mjs
node test/ui/run-ui.mjs
```

Unit tests cover Base64 round trip, data-URI parsing, the ZIP writer (`unzip -t`), and JSON backup round trip. The UI script drives headless Chrome with generated pictures only and writes screenshots when it passes.

## Hosting

This repository's GitHub Pages settings are not changed by this branch. `main` stays the umbrella index. Pictures lives on the `pics` branch.

Run it locally with the commands above. To put it on the web yourself, fork the repository and point the fork's Pages site at the `pics` branch (or copy these files to any static host). Use a relative path; the page does not assume it is served from the domain root. Folder sync needs Chromium. GitHub sync calls `https://api.github.com` from the browser only after you press the button.

## Layout

| Path | Role |
| --- | --- |
| `index.html`, `css/app.css`, `js/` | The page |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline install |
| `server/local-server.mjs` | Loopback static server |
| `test/` | Unit tests, icon drawing, headless UI |
| `REQUIREMENTS.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `AGENT-HANDOFF.md` | Spec, design, limits, next steps |

## License

MIT. See `LICENSE`.
