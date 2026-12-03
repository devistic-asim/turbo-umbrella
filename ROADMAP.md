# Roadmap

The page already logs, stores, searches, and reuses pictures on one device. The items below are the edges that are real today, and the next pieces that would make the tool broader without giving up the local-first rule.

## Limits that are intentional

- No build, no dependencies, no account, no tracker.
- Base64 is a view of a picture, not the stored form.
- Sync never runs by itself. An empty library is not pushed.
- GitHub Pages for this repository is left alone. Publish from a fork or run locally.
- The ZIP writer stores files instead of deflating them, and it stops at the classic 4 GB / 65535-entry limits.

## Limits of this version

- Folder sync needs a Chromium browser and a user gesture. Firefox and Safari can still export a ZIP or JSON backup.
- GitHub sync is one repository and one branch at a time. It can be slow or rate-limited on a large library, and a single blob still has to fit GitHub's limits. Very large pictures are better as a ZIP or a folder.
- The token sits in IndexedDB. The page's Content-Security-Policy allows only this origin's scripts, but any script the person later adds to this origin could read it. A fine-grained token scoped to one repository is the right token.
- Re-encoding cannot keep EXIF. Keeping EXIF means choosing Original, leaving max edge at Original, and turning the strip off.
- GIF, BMP, and AVIF metadata is not rewritten. A resize of those types becomes WebP, JPEG, or PNG.
- Animated pictures keep every frame only when the original file is stored. A re-encode keeps the frame the browser draws.
- HEIC and SVG are not accepted. A browser that cannot decode a file shows an error for that file and continues with the rest.
- There is no crop, rotate, or markup.
- Search is a single substring over name, notes, tags, and album. There are no saved searches.
- The service worker caches the app shell. Pictures stay in IndexedDB, so a new browser profile is an empty library until a backup or sync is loaded.
- Week groups start on Monday. Dates are shown in a Gregorian English form in both languages so Roman Urdu stays in Latin letters.
- The local server is a file server. It is not a GitHub proxy, and it will not bind a public interface.

## Next

- A ZIP import path next to the JSON import, using the manifest already written into the archive.
- Per-picture rotate that still records whether metadata survived.
- A clearer queue when a GitHub push has dozens of files, with a cancel button.
- Remember the last folder permission across browser restarts where the platform allows it, which already happens in Chromium when the handle can be stored.
- Optional thumbnail records if a library grows past a few hundred full-size previews.
