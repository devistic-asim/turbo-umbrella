# Roadmap

This version is a personal ledger for one browser profile. The items below are not built. They are listed so the next change does not pretend they already exist.

## Not planned for this design

- Bill splitting between people. The page stays one person's record.
- Live exchange rates. Rates are manual so the page works offline and does not call a price service.
- A Devistic-hosted account or a shared database. Sync, if you want it, is a file you hold or a GitHub repository you own.

## Possible later

- A column mapper for bank CSV files that do not already use this header.
- A reminder before a recurring date, using a local notification, still with no server.
- Conflict handling when two devices push to the same GitHub file. Today the last push wins, and a mismatched SHA asks you to pull first.
- Loading receipt thumbnails one at a time instead of reading every blob at startup.
- A local passphrase that locks the IndexedDB view itself. Today the passphrase only encrypts an exported file.
- Weekly or yearly budgets. Today the limit is monthly.
- More than one ledger in the same browser profile.

## Already decided

Generated recurring rows stop at today. Past rows are not rewritten when a rule changes. Deleting one generated row skips that date. CSV never carries photos. The local server does not bind a public interface.
