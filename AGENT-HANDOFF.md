# Agent handoff

Devistic Vault lives on the `vault` branch. Do not commit to `main`. `main` is an index of other branches and another agent updates it.

## Run

```bash
node server/local-server.mjs          # http://127.0.0.1:8787/
node --test --test-timeout 180000     # unit tests, no browser
node scripts/smoke-browser.mjs       # creates a disposable vault in headless Chrome
node scripts/smoke-extension.mjs      # loads extension/ via Extensions.loadUnpacked
node scripts/sync-lib.mjs             # copy shared modules into extension/lib
```

`extension/lib/` must match `shared/`. The unit test `test/lib-sync.test.mjs` copies and compares. Edit `shared/`, then run the script.

## Where to change things

- `shared/crypto.js` — envelope, PBKDF2, AES-GCM, recovery key, merge of wraps. The default iteration count is `PBKDF2_ITERATIONS`.
- `shared/vault.js` — items, history, last-writer-wins merge.
- `shared/import.js` and `shared/export.js` — parsers. Do not import card numbers.
- `js/app.js` — the web UI. It talks to `shared/` and IndexedDB. Sync orchestration is in this file.
- `server/local-server.mjs` — loopback bind and the token proxies. Keep the origin check.
- `extension/content.js` — form detection and the prompt. Read field values only in the Review handler.
- `extension/background.js` — the only place the extension holds the data key.
- `extension/review.js` — edit then Save. Cancel must not write.

## Invariants

- Do not add a backend, an account, analytics, or a third-party script.
- Do not upload plaintext. Sync tokens stay in the encrypted side store, not in the vault file.
- Do not overwrite a remote vault when the id differs or the payload does not decrypt.
- Offer-to-save and autofill stay off unless the stored value is boolean `true`.
- Autofill must compare origins exactly and must not return a password until a user gesture.
- Tests may use a low PBKDF2 count only with `allowWeakKdf: true`. The app must not.
- The recovery key is shown once. Do not store it.

## Known limits

- PBKDF2 is not memory-hard. See SECURITY.md.
- Google Drive sign-in needs the local server. GitHub device login does too, and its scope is broad. The fine-grained token path is the one that works from a static host.
- The extension vault and the web vault are separate until the person merges the encrypted file.
- If a site navigates away before Review, the prompt is gone and nothing is saved.
- The extension service worker forgets the unlocked key when it stops.
- Firefox and Safari were not part of the automated run.
- Branded Chrome no longer honors `--load-extension`. The smoke test uses `Extensions.loadUnpacked` over DevTools.

## Screenshots

`docs/screenshots/` is produced by the two smoke scripts. Re-run them after a UI change so the README does not show a stale screen.
