# Roadmap

1.0 is a single-user list in one browser, with optional files the user owns. The items below are not built. They are recorded so the next change does not pretend they exist.

## Near

- A way to edit tags and the folder from the extension popup before the first save.
- Firefox extension, if the same inbox protocol is enough. The current package is Chromium MV3 only.
- Remembering link-check results across reloads without writing them into the synced file (they go stale, and writing them would churn `updatedAt`).
- Clearer progress while PBKDF2 runs on a slow phone. It already yields, but a long passphrase derivation can look frozen.
- Import of a Netscape file that uses `<DT>` without a separate `<A>` closing tag in older exports, if a real file shows up that this parser drops.

## Later

- Optional two-device sync that does not depend on a whole-file write. The current merge is safe for a personal file and awkward if many people edit one repo.
- A read-only view that can be updated from the encrypted file without typing the passphrase into a shared computer. That needs a design that does not put the key in the page.
- Bulk tag edit.
- Pagination or a windowed list if someone stores tens of thousands of links. A few thousand is fine as one IndexedDB record; more than that will get slow.
- Purging tombstones after every device has synced, with a real guarantee. Today, deleting a tombstone can let an offline device resurrect the bookmark, so Trash keeps them.

## Not planned

- A Devistic account or a hosted database.
- Crawling pages from the local server.
- Reading Chrome's built-in bookmarks automatically. Import of an exported HTML file is the supported path, because it does not need the `bookmarks` permission.
