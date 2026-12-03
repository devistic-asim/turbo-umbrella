# Requirements

Pictures is for one person who wants to log pictures, keep them, and use them (including as Base64) without sending them anywhere unless they say so. The interface is English, with Roman Urdu beside it.

## Product

1. The tool is free, MIT-licensed, and static. It has no build step, no package dependencies, no CDN, no third-party scripts, and no tracking.
2. Pictures stay on the device. Copy, download, folder sync, and GitHub sync are the only ways bytes leave the browser, and each one is a button the person presses.
3. Storage is IndexedDB. The picture itself is a Blob, not a Base64 string. Base64 is created when a snippet is copied, when a JSON backup is written, or when a GitHub blob is uploaded.
4. Many pictures can be added by drag-and-drop, paste, a file picker, or a camera capture.
5. Before saving, the person can resize (max edge), set quality, choose WebP, JPEG, PNG, or original, and toggle metadata stripping. The review shows the size before and after.
6. Stripping removes JPEG APP1 (EXIF and XMP) and COM comments, PNG `eXIf` / `tEXt` / `iTXt` / `zTXt`, and WebP EXIF / XMP. Color profiles stay. A canvas re-encode always drops metadata, and the review says so. GIF, BMP, and AVIF are kept as-is when "original" is selected because this app does not rewrite those containers.
7. The gallery shows name, notes, tags, album, a date, size, and a favourite star. Search matches name, notes, tags, and album name.
8. The timeline groups the same pictures by day, week (Monday start), or month, using the log date, which can be edited.
9. Albums can be added, renamed, and removed. Removing an album does not delete its pictures.
10. The Use panel copies a data URI, raw Base64, an HTML image tag, a Markdown image, and a CSS `background-image` snippet, and it downloads the file. Names in HTML are escaped.
11. If the Base64 text would be at least 1,500,000 characters, the panel warns before the copy. The copy is still allowed.
12. The decoder accepts a data URI or raw Base64 (standard or URL-safe, whitespace ignored), previews it, warns if it is large, and can save the decoded bytes without recompressing. Non-pictures are refused.
13. ZIP export of the current view is a store-only archive (no compression library) with `manifest.json` and the image files. JSON export is a backup with Base64 and can be imported by merge or replace.
14. Folder sync uses the File System Access API, writes `devistic-pictures/` in a folder the person picks, and can load that folder back. Browsers without the API are told to use ZIP instead.
15. GitHub sync sends the library only to `https://api.github.com`, to an owner/repo/branch the person types, with a token stored in IndexedDB on this device. An empty library is not synced, so a remote library is not wiped by accident. Files live under `pics/`. Other files in the repo stay. A missing branch on a non-empty repo is reported; an empty repo can receive the first commit.
16. A passphrase, if typed, encrypts each synced file with AES-256-GCM before it is written to the folder or GitHub. The passphrase is not stored. The token is not put in the URL or in a file.
17. Theme follows light, dark, or the system, using Devistic colors: Navy `#1E293B`, Slate `#637285`, Light `#F5F9FC`, Green `#20B683`, Cyan `#3BC1E6`, Yellow `#FFEB5B`.
18. The page is an installable offline PWA: web manifest plus a service worker that caches the app shell, not the pictures.
19. Local run is `node server/local-server.mjs`, bound to `127.0.0.1` only, plus `run-windows.bat` and `run-mac.command`.
20. Accepted picture types are PNG, JPEG, WebP, GIF, BMP, and AVIF, recognized by file signature. SVG is refused.

## Out of scope

- Accounts, multi-user sharing, and automatic background upload.
- Editing pixels beyond resize and re-encode (no crop, draw, or filters).
- Changing this repository's GitHub Pages settings. Hosting is a local run, or a fork the person configures themselves.
- ZIP64, deflate compression, or archives over 4 GB.
