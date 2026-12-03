# Requirements

## Functional

1. A person can create a vault with a master password of at least 10 characters. Common passwords are rejected. A weak-but-allowed password needs an extra confirmation.
2. The app can show a recovery key once, and can open the vault later with that key or with the master password.
3. The person can lock the vault. Locking removes the data key and the decrypted items from the page. The ciphertext stays in IndexedDB.
4. The person can create, edit, favourite, search, trash, restore, and permanently destroy items of type Login, Server (SSH, database, RDP, FTP, SFTP), API key, Secure note, and TOTP.
5. Items can sit in folders and carry tags.
6. A password generator uses the Web Crypto random source. The strength meter and the reuse check run locally.
7. A TOTP item, or a login with a TOTP secret, shows the current code and the seconds left in the period.
8. The person can turn on a breach check. Until they do, and until they press the button, nothing is sent to Have I Been Pwned.
9. Auto-lock and clipboard clearing are settings. Clipboard clearing is best-effort.
10. Every edit stores the previous item body in history, capped at 30 entries, and a person can restore one.
11. Import accepts Bitwarden unencrypted JSON, Chrome CSV, Firefox CSV, and KeePass or KeePassXC CSV. Card and identity records are skipped. An encrypted Bitwarden export is refused.
12. Export can download the encrypted vault file, or a plaintext CSV after the person types `EXPORT`.
13. Sync can use a linked local file, a downloaded file, a private GitHub repo, or Google Drive app data. Plaintext is not uploaded. Conflicts keep the newer item and archive the older one. A different vault id, or a file that does not decrypt, is not overwritten.
14. The theme follows light, dark, or the system, using navy `#1E293B`, slate `#637285`, light background `#F5F9FC`, green `#20B683`, cyan `#3BC1E6`, and yellow `#FFEB5B`.
15. The web app is installable as a PWA and opens offline after the first successful load.
16. `node server/local-server.mjs`, `run-windows.bat`, and `run-mac.command` start the app on loopback.
17. The extension's "Offer to save logins" setting is off by default. When it is on, a login, sign-up, or check-in form can show **Save to vault?** with Review, Not now, and Never for this site. Field values are read when Review is clicked, not before. Save on the review screen is what writes the item. The vault can be locked at that moment; the person unlocks, then edits, then saves.
18. Autofill is off by default, requires a click, and fills only when the item URL's origin equals the page origin.
19. The extension does not capture card fields or payment fields marked `autocomplete=off` together with a card-like name. It does not treat every `autocomplete=off` field as payment.

## Non-functional

- No server of ours, no account, no telemetry, no analytics, no third-party script or font CDN. The code in this repo is the app.
- Client-side WebCrypto only, as described in [SECURITY.md](SECURITY.md).
- The local server binds `127.0.0.1` and does not log token request bodies.
- Secrets are not written to the console on purpose.
- The UI uses `textContent` for vault data rather than HTML strings.
- A content-security policy on the app allows scripts only from the same origin.

## Versions

| Piece | Tested with | Notes |
| --- | --- | --- |
| Node.js | 22.x | The server and the tests need Node 20 or newer for the built-in test runner, `fetch`, and WebCrypto. |
| Chrome | 157 | Web app smoke and extension smoke. |
| Firefox | not run here | The web app should work. The extension manifest sets `strict_min_version` 128 and a Gecko id. File System Access is not in Firefox; use download and upload. |
| Windows, macOS, Linux | the server is plain Node | `run-windows.bat` and `run-mac.command` only check for `node` and start the server. |

## Dependencies

None are installed for the app, the server, or the tests. `package.json` has no `dependencies`. Do not add a CDN script to get around that. If a library is required later, vendor it and keep its license in the repo.

## Extension permissions

| Permission | Why |
| --- | --- |
| `storage` | The encrypted vault and the non-secret settings (offer on/off, autofill on/off, excluded origins, auto-lock minutes). |
| `alarms` | Auto-lock while the service worker is alive. |
| `scripting` | Re-inject the form detector after a page finishes loading. A manifest content script alone can attach to a provisional document and then miss the real one. |
| Host access to all sites | The detector has to be able to run on the site where the person logs in. With the offer and autofill off, it does not read usernames or passwords. Turning the offer on is what allows a later Review click to read that form. |

The extension does not ask for `tabs` history, clipboard read, or a content script on the vault app itself. The web app sets `data-devistic-vault="app"` and the content script returns immediately there.
