# Security

This note is a threat model for people running Devistic Bookmarks. It is not an audit, a penetration test, or a promise that the code is free of bugs. Nobody should read it as a certification.

## What the app is trying to protect

The bookmark list, the GitHub token, the Google refresh token, and the encryption passphrase should stay on devices and accounts the user controls. A webpage the user merely visits should not be able to read the library or append bookmarks through the local server.

## What an attacker can already do

Anyone who can run JavaScript in the app's origin can read IndexedDB. That includes the library, the GitHub token, and the Drive refresh token. If "remember the passphrase in this tab" is on, they can read `sessionStorage` as well. The passphrase otherwise lives only in memory for the tab.

The practical way to get that JavaScript in is a bug that turns bookmark text into HTML, a malicious copy of these files, or an extension the user installed. Bookmark names and descriptions are written with `textContent`. The content security policy allows scripts only from the app's own files. There is no analytics script and no CDN script. That reduces the chance of an accidental third-party script. It does not remove the risk of a bug in this code.

The local server has no login. Any program on the same computer can read `data/inbox.json` and `data/library.json` and can post a bookmark. That is how the extension works. It is also why the server refuses to bind to anything except `127.0.0.1` and why it rejects a Host header that is not localhost. A public website is not given CORS permission to call the API. This does not stop other local programs, and it is not a complete defence against DNS rebinding if a browser bug ignored the Host check.

`data/inbox.json` is plaintext even when sync encryption is on. It is a queue on this machine, not the synced file.

## Sync and encryption

Encryption is optional and applies to the synced file, not to IndexedDB. The construction is PBKDF2-SHA-256 with 600,000 iterations and AES-256-GCM with a random 16-byte salt and 12-byte IV. A wrong passphrase fails closed: local bookmarks are not replaced. Files that claim fewer than 600,000 iterations, or more than 2,000,000 (which could stall the tab), are refused.

Limits that matter:

- A short passphrase can still be guessed. 600,000 rounds make each guess slower. They do not make a weak passphrase strong.
- The passphrase cannot be recovered. There is no backup question.
- If you encrypt a file that was previously uploaded in the clear, the host can keep the old readable copy. GitHub commit history is the obvious case. The app says so when it replaces a readable file.
- A client secret typed into the Drive section is stored in IndexedDB and sent only to Google's token endpoint. It is still present in the browser. Prefer a Desktop OAuth client that does not use a secret.
- The Google refresh token and the GitHub token are bearer secrets. A fine-grained GitHub token limited to one private repository's contents is the intended setup. A classic `repo` token is broader than this app needs.
- Drive scope is `https://www.googleapis.com/auth/drive.appdata` only. The app does not ask to read the rest of Drive. A user should still check Google's consent screen.
- OAuth `state` is checked against `sessionStorage`, and PKCE S256 is used. The redirect URI must match the registered one exactly, including the trailing slash.

Last-writer-wins uses `updatedAt`. A device with a wrong clock can win a merge it should have lost. The other copy is kept under Kept copies rather than deleted, including when one side deleted the bookmark and the other edited it. Discarding a kept copy is explicit. Restoring one writes a new `updatedAt` so it wins the next sync, and the copy it replaced is kept in turn.

Conflict records travel inside the library file, including when that file is encrypted. They do not travel in the extension inbox.

## Network calls the browser makes

- Favicons: `https://the-site/favicon.ico` as an image, with no referrer. That site sees a request from the user's browser. It does not receive the rest of the library. This can be turned off.
- Link check and title prefetch: a CORS `fetch` of the bookmark URL. Many sites will fail this. The failure is shown as unknown or as "the name was not filled in". The app does not send those URLs to a Devistic server, and the local server does not fetch them. A proxy would have been an open relay.
- GitHub and Google: only after the user saves a token or completes OAuth, and only to those providers' APIs.
- The extension's only remote hosts are loopback.

`javascript:`, `data:`, and URLs with a username or password are rejected so a bookmark cannot be a script and so a password is not stored in the library.

CSV cells that start with `=`, `+`, `-`, or `@` are prefixed on export so a spreadsheet is less likely to treat them as formulas, and the prefix is removed on import.

The share page is a file the user chose to download. It is readable by whoever they give it to. It puts link data in a JSON script block with `<` escaped so a description cannot break out of that block. It is not encrypted.

## Service worker

The service worker caches the app shell (HTML, CSS, JS, icons). It does not cache `/api/` and it does not store the library. A cached shell can be stale for one load if an update fails; the worker is network-first and falls back to cache when offline.

## Reporting

There is no bug-bounty program. If you find a problem, treat the tokens in IndexedDB as compromised: revoke the GitHub token, disconnect the Drive client, and change the passphrase on a fresh export.
