# Architecture

The tracker is one static page. `assets/core.js` holds the rules and is loaded both by the browser and by the Node tests. `assets/app.js` draws the page. `assets/db.js` talks to IndexedDB. `assets/sync.js` writes a file or calls the GitHub contents API when you ask it to. `server/local-server.mjs` only serves those files on `127.0.0.1`.

```mermaid
flowchart LR
  subgraph browser [Browser]
    HTML[index.html]
    APP[app.js]
    CORE[core.js]
    DB[(IndexedDB)]
    SW[sw.js]
  end
  HTML --> APP
  APP --> CORE
  APP --> DB
  APP --> FILE[File you choose or a download]
  APP --> GH[api.github.com optional]
  SW --> HTML
  SERVER[local-server.mjs] --> HTML
```

```mermaid
flowchart TD
  ADD[Quick add or recurring rule] --> NORM[normalizeTransaction / normalizeRule]
  NORM --> MINOR[Integer minor units]
  MINOR --> STORE[IndexedDB]
  STORE --> PERIOD[periodRange day week month year]
  PERIOD --> SUM[summarize in the display currency]
  SUM --> CHARTS[Category bars, week or day trend, budget bars]
  STORE --> EXPORT[CSV or JSON]
  EXPORT --> ENC[Optional AES-GCM]
  ENC --> OUT[Download, chosen file, or GitHub]
```

## Money

Every amount is a safe integer of minor units. PKR and USD use 2 (paisa, cents). JPY uses 0. Parsing walks the decimal string and rounds half up. It does not use binary floating point.

`1 USD = 278.50 PKR` is stored as `278500000`, which is PKR major units times `1_000_000`. The pivot is always PKR. Displaying USD converts through that pivot, so changing the display currency does not rewrite the rate table.

Each transaction is converted on its own and then summed. One hundred one-cent conversions can differ by a paisa from converting one dollar, because each row is rounded. Totals that are not a safe integer are flagged instead of shown as a rounded float.

## Time

Dates are `YYYY-MM-DD` civil dates. Adding days uses UTC noon-free day counts (`Date.UTC`), so a daylight-saving change cannot move the calendar day. Weeks start on Monday (`weekStartsOn = 1`) or Sunday (`0`). A week that contains 1 January 1970 runs from 29 December 1969 when Monday is the start.

Month and year recurrence clamps the day. 31 January becomes 29 February in a leap year and 28 February otherwise, then returns to the 31st in March. 29 February yearly becomes 28 February in non-leap years.

Recurring rows are created for dates from the start through today, and not after today. The idempotency key is `ruleId|occurrenceDate`. A deleted generated row adds that date to `skippedDates` on the rule.

The month trend chart uses one bar group per week inside the month. The numbers above the chart are still the whole month. The day chart is the anchor day plus the 13 days before it. The year chart is twelve months.

## Storage

Database name: `devistic-expenses`, version 1.

| Store | Record |
| --- | --- |
| `settings` | One row, `id: "app"` |
| `categories` | `{ id, name, nameKey, kind, icon, color, archived }` |
| `transactions` | See below |
| `rules` | Recurring templates |
| `budgets` | `{ id, categoryId, amountMinor, currency, month }` |
| `receipts` | `{ id, type, createdAt, blob }` |
| `undo` | `{ id: "stack", items }` last 20 actions |
| `handles` | Optional `FileSystemHandle` for the chosen backup file |

`month` on a budget is `null` for a standing monthly limit, or `YYYY-MM` for that month only. The month-specific row wins.

Undo stores the plain before/after records of one action. Receipt bytes are not copied into the undo stack. A receipt blob is deleted when no transaction and no undo step still points at it.

## Ledger file

```json
{
  "format": "devistic-expenses",
  "version": 1,
  "exportedAt": "2026-12-03T00:00:00.000Z",
  "settings": {
    "defaultCurrency": "PKR",
    "weekStartsOn": 1,
    "ratePivot": "PKR",
    "rates": { "USD": 278500000 },
    "customCurrencies": [],
    "theme": "system",
    "lang": "en",
    "github": { "owner": "", "repo": "", "branch": "main", "path": "expenses/ledger.json", "token": "", "includeReceipts": false }
  },
  "categories": [],
  "transactions": [
    {
      "id": "example",
      "kind": "expense",
      "amountMinor": 150000,
      "currency": "PKR",
      "categoryId": "cat-food",
      "note": "Chai",
      "paymentMethod": "cash",
      "date": "2026-12-03",
      "recurringRuleId": null,
      "occurrenceDate": null,
      "receiptId": null,
      "createdAt": "2026-12-03T00:00:00.000Z",
      "updatedAt": "2026-12-03T00:00:00.000Z"
    }
  ],
  "rules": [],
  "budgets": [],
  "receipts": []
}
```

`amountMinor` of `150000` with currency PKR is Rs 1,500.00. Receipts in a JSON file are `{ id, type, createdAt, dataBase64 }`. A normal export sets `github.token` to an empty string.

An encrypted file is a JSON envelope, not the ledger itself:

```json
{
  "alg": "AES-GCM",
  "ct": "base64 ciphertext",
  "hash": "SHA-256",
  "iter": 150000,
  "iv": "base64",
  "kdf": "PBKDF2",
  "salt": "base64",
  "v": 1
}
```

Import accepts version 1 only. Merge keeps the newer `updatedAt` per id, and keeps a single row per `recurringRuleId|occurrenceDate`. Replace swaps the ledger but keeps a local GitHub token if the file does not contain one, and it keeps local receipt blobs if the file has none.

## CSV

Header:

```text
id,date,kind,amount,currency,amount_minor,category,category_id,note,payment_method,recurring_rule_id,occurrence_date
```

The file starts with U+FEFF and uses CRLF. `amount_minor` is the value that round-trips. `amount` is the major-unit decimal for people and spreadsheets.

## GitHub

`githubContentsUrl` allows only simple owner, repository, branch, and path segments. `..` is rejected. Push reads the current blob SHA, then PUT. A 409 or a changed SHA means pull first. The token is an `Authorization: Bearer` header and is not written into the commit body.

## Local server

`startServer` always binds `127.0.0.1`. The Host header must be `127.0.0.1` or `localhost`. Paths are decoded, dot segments and dotfiles are rejected, and only a small set of extensions is served. `GET` and `HEAD` only.

## Theme

`assets/theme-init.js` runs before paint and sets `data-theme` from `localStorage` key `devistic-expenses-theme` (`light`, `dark`, or `system`). The same choice is copied into the IndexedDB settings record. Roman Urdu uses `devistic-expenses-lang` = `ur`.

Expense amounts use `#B42318` on a light background and `#F0A8A0` on a dark one so they stay distinct from income green. Those two reds are not in the brand list; the brand list has no red, and white text on `#20B683` fails contrast. Income numbers stay navy on a light card, with a green top border. Dark muted text is lightened to `#CBD5E1` so it remains readable on navy.
