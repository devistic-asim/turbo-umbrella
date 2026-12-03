# Roadmap

The app already covers a personal book: local storage, search, groups, duplicates, reminders, vCard, CSV, JSON, print, themes, and optional file or GitHub sync. The items below are real gaps, not a schedule.

## Sync that survives two editors

Merge keeps the whole contact with the newer `updatedAt`. If you edit Aisha's note on a laptop and her phone number on a phone, one of those edits is dropped. A field-level merge, or a short history per contact, would keep both. Tombstones already stop a deleted contact from returning.

## Reminders that reach you

Due this week is visible when the app is open. It does not post a notification. The Notification API could do that after an explicit opt-in, including a check when the installed PWA opens. It should stay off until you ask.

## Richer contact data

One postal address is stored. A second address, a URL, and a spoken name would match what Google and Outlook already export. The CSV mapper can grow column aliases without a new file format. `version` on the JSON backup stays 1 until a field must be removed or renamed.

## Phone regions beyond Pakistan

Numbers with `+` or `00` are already international. National numbers without a country code are read as Pakistan. A setting for the home country, still with the typed text preserved, would make the same rules useful elsewhere. Short codes and letters should keep failing closed.

## Larger books

A few hundred contacts with compressed photos is comfortable. The GitHub contents API is refused past 900,000 bytes. A large photo set needs the local file sync, or a later design that stores each photo as its own object instead of one JSON document. The list is filtered in memory; that is fine for a personal book and would need a different index for tens of thousands.

## Sharing

There is no account and no shared household book. A second person can import an exported file. Live sharing would be a different product and should not be bolted on by sending the book to a Devistic server.

## PWA polish

The manifest and service worker install the shell. iOS installs from Safari with more limits than Chrome, and the File System Access API is Chromium-only. Both are documented limits. An in-app "Add to Home Screen" hint would help on first run.

## Not planned

- A build step, a CDN, or an analytics tag.
- Reading or writing the operating system's address book except through vCard and CSV files you choose.
- Changing GitHub Pages on the umbrella repository. Hosting stays on a fork or on `node server/local-server.mjs`.
