# Agent handoff

Work on the `pics` branch only. Do not commit to `main`, and do not push any other branch. `main` is the umbrella index for this repository. Pictures replaces that index on this branch on purpose.

Do not change GitHub Pages settings. Document local run and forks instead of pointing Pages at `pics`.

## Invariants

- No build step and no runtime dependencies. `package.json` only marks the package as a module and lists the test scripts.
- No CDN, no remote font, no analytics, no `innerHTML`.
- Picture bytes stay in IndexedDB until the person copies, downloads, or presses a sync button.
- The only allowed network host in the page, the service worker, and the stylesheet is `https://api.github.com`.
- The local server binds `127.0.0.1` and refuses to serve dotfiles.
- A GitHub token is never written into the repo, a URL, or a log line.
- Do not sync an empty library.
- Keep both `STRINGS.en` and `STRINGS.ur` in `js/i18n.js` on the same keys.

## Commands

```bash
node server/local-server.mjs
node --test test/*.test.mjs
node test/ui/run-ui.mjs
node test/make-icons.mjs
```

`test/ui/run-ui.mjs` needs Google Chrome. It generates PNG fixtures itself, drives the page headless, and writes screenshots under the agent artifacts folder when every check passes. Do not commit sample photographs.

`test/make-icons.mjs` redraws `icons/favicon.png`, `icons/icon-192.png`, and `icons/icon-512.png`. The service worker list in `sw.js` must name every file the page loads. Bump `pictures-shell-v1` if the shell changes and old caches would hide the update.

## Where to change things

- Screens and events: `js/app.js`, `index.html`, `css/app.css`.
- Save and compress: `js/prepare-image.js` and `js/metadata.js`.
- Snippets and the large-payload threshold: `js/base64.js` (`LARGE_BASE64_CHARS`) and `js/data-uri.js`.
- Backup and ZIP: `js/backup.js`, `js/zip.js`.
- Sync layout: `js/library.js`, `js/folder-sync.js`, `js/github-sync.js`, `js/crypto-box.js`.
- Copy and behavior rules: `REQUIREMENTS.md`. Data layouts: `ARCHITECTURE.md`.

## Checks before pushing

Run the unit tests. `unzip` must be on the path because the ZIP test calls `unzip -t`. Run the UI script if the page changed. Confirm `git status` is on `pics` and that `main` was not updated.
