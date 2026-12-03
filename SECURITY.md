# Security

Devistic Vault is a zero-knowledge design in the only sense that matters here: this project has no server, and the master password is not sent anywhere. Encryption and decryption happen in the browser or the extension, with WebCrypto. That is a design goal, not a promise that your data is safe against every attacker.

This software has **not** been independently audited. Do not describe it as audited, certified, or "military grade".

## What the cryptography is

- A random 256-bit data key (DEK) encrypts the vault payload with AES-256-GCM. Each save uses a new 96-bit nonce. The authentication tag is 128 bits. A wrong password or a changed byte fails decryption. The app does not tell those two cases apart.
- The master password wraps the DEK. The key-derivation function is **PBKDF2-HMAC-SHA256 with 600,000 iterations**, which is the OWASP 2023 minimum for that algorithm. The salt is 16 random bytes and is stored next to the ciphertext.
- An optional recovery key is 32 random bytes (256 bits) shown once. It is used directly as an AES-256 key to wrap the same DEK. It is not written down by the app and it is not derived from the password. If you skip it, or you lose both it and the master password, the vault cannot be opened. There is no back door.
- Changing the master password re-wraps the DEK. It does not invent a new DEK, so the recovery key still works until you replace or remove it.
- Sync tokens (GitHub, Google refresh token) are encrypted with the DEK and stored in IndexedDB or `chrome.storage.local`. They are not placed inside the vault file that gets uploaded.

### Why not Argon2id

Argon2id is a better password hash because it costs memory as well as time. This version does not vendor an Argon2 WebAssembly build. One WebCrypto implementation then runs in the page, the extension service worker, and the Node tests. PBKDF2 is not memory-hard. A patient attacker with GPUs can test weak master passwords faster than they could against Argon2id. A long, unique master password matters more here than it would with a memory-hard function. Argon2id is listed in the roadmap; it should be added only as a small build you can pin and verify, not as a CDN script.

SHA-1 appears in two places that are not the vault cipher: TOTP test vectors and the Have I Been Pwned range API, which requires SHA-1. Vault encryption does not use SHA-1.

## What is protected

- The vault file is ciphertext. Someone who copies `vault.devistic.json` from disk, GitHub, Drive app data, Dropbox, or Syncthing cannot read item names, usernames, or secrets without the master password or the recovery key.
- A modified ciphertext, nonce, or wrapped key fails to open.
- Item sync is last-writer-wins by `updatedAt`. The losing copy is kept in that item's history (up to 30 versions) instead of being deleted quietly.
- Two different vaults (different vault id) are not merged. A remote file that does not decrypt with the current data key is not overwritten.
- The local server listens on `127.0.0.1` only. Its Google and GitHub device-flow proxies refuse requests whose `Origin` is not loopback HTTP, and they require a custom header so a random web page cannot use them as a simple form post.
- The extension does not write a login until you open Review and press Save. "Offer to save logins" and autofill are off until you turn them on. Autofill requires a click and an exact origin match (`https://a.example` does not fill `https://b.example` or `http://a.example`).
- Payment-looking fields (card number, CVC, `cc-*` autocomplete) are not captured. A normal login field with `autocomplete="off"` still can be, because many real login forms use that.
- Search does not match secret values.
- Plaintext CSV export stays disabled until you type `EXPORT`.
- The Have I Been Pwned check is off by default. When you turn it on and press the button, only the first five hex characters of the SHA-1 hash are sent.

## What is not protected

- Malware, a malicious browser extension, a modified copy of this app, or a person who can use the unlocked computer can read the vault while it is unlocked and can record the master password as you type it.
- A weak or reused master password can be guessed. PBKDF2 only slows that down.
- Phishing. Nothing here proves that the page you typed the master password into is the real app. Check the address or run it yourself.
- The unlocked tab holds the data key in memory. A crash dump or a debugger can take it. Locking drops it from the page. The extension service worker also drops it when the worker stops, which can be sooner than the auto-lock timer.
- Clipboard managers may keep a secret after this app tries to clear it. Clearing is best-effort and only replaces the clipboard if it still contains the value we wrote.
- The extension's content script is allowed to run on sites you visit. With the offer turned off it does not read field values. After you click Review it reads the username and password fields in that form. It cannot see a form that already navigated away. This build does not send those values anywhere except into the extension's review page.
- A site can submit and navigate before you click Review. The prompt is inside the page, so it goes away with the page. Nothing is saved in that case. The extension does not block the login.
- Query strings and hashes are stripped from the saved URL so one-time codes are less likely to be stored. A secret placed in the path would still be stored if it is part of the address.
- GitHub, Google, Dropbox, or Syncthing can see that a file exists, how large it is, and when it changed. They should not see the contents.
- The optional breach check tells a third party that some password in the same 5-character hash bucket was checked. It does not send the password. Leave it off if you do not want that.
- Browser storage is not a second password. Anyone who can read your profile and also has the master password can open the copy in IndexedDB.
- This app does not defend against a stolen recovery key. The recovery key plus the vault file is enough to open it.

## Reporting a problem

Please do not open a public issue that includes a working exploit, a vault file, or a password. Use a private GitHub security advisory on your fork or on this repository if advisories are enabled. If they are not, open a public issue that describes the impact without the steps or the payload, and wait for a maintainer to offer a private follow-up.

There is no bug bounty and no support contract.
