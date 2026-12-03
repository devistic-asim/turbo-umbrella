# Roadmap

These are not promises. They are the next pieces that would make the current design stronger without adding a server.

- Argon2id as an optional KDF, using a small WebAssembly build that is vendored with its license and a checksum. Keep PBKDF2 as the way to open today's files. Do not claim the WebAssembly is audited unless it actually was.
- A way to re-encrypt under a new data key, not only re-wrap it, for people who want the recovery key and the old password both useless after a rotation.
- Remembering the File System Access handle across restarts is already attempted. A clearer permission prompt, and a note when the browser drops the handle, would help.
- Extension and web app sync through the same GitHub repo or Drive file from inside the extension, not only through encrypted export and import. The file format already matches.
- Autofill that can offer more than one account without `window.prompt`, still behind a click and an exact origin.
- A Firefox run of the extension in CI, and a Safari web-app note if File System Access stays missing.
- Passkeys or a hardware key as a second wrap of the data key. That still has to work with no server.
- Attachments are out of scope until the file format has a size limit and a streaming encrypt path. Cards and identity numbers stay out on purpose.

Things this project should not grow: a hosted account, a shared organization vault, telemetry, or a required Electron/Tauri shell.
