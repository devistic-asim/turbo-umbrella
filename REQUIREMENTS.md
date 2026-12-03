# Requirements

Roz is the to-do list on the `todo` branch. This file is the contract for that branch.

## Functional

1. Quick add accepts a single line and shows the parsed result before submit.
2. The parser understands the English examples `Pay rent every month on 1st` and `gym every mon, wed`, plus Roman Urdu phrases such as `har roz`, `har peer aur budh`, and `har mahine ki 5 tareekh`.
3. A task can be once, daily, weekly on chosen days, monthly on a date or an nth weekday, every N days, yearly, or a list of chosen dates.
4. Monthly day 31 uses the real last day of a short month when the policy is clamp, and skips that month when the policy is skip. The day number does not drift after February.
5. Yearly 29 February is kept on leap days. Clamp uses 28 February in other years. Skip waits for the next leap day.
6. Generating the next date uses calendar days, not 24-hour steps, so a daylight-saving fall-back cannot repeat a date and a spring-forward cannot skip one.
7. Completing a repeating task records that occurrence only. The series stays open.
8. A streak is a run of completed occurrences. An unfinished today does not break it. A missed past occurrence resets it.
9. Views: Today, Upcoming, Daily, Weekly, Monthly, All, Done.
10. Today includes overdue one-offs, repeating occurrences from the last 14 days, items due today, and undated items. Older missed repeats are not piled up.
11. Upcoming shows occurrences for the next 30 days.
12. Each task has priority (none, low, medium, high), tags, a project, a due date, a time, notes, and subtasks.
13. The open list can be reordered by dragging a handle or with Alt+arrow keys.
14. Search and filters cover text, project, tag, and priority.
15. List edits can be undone and redone, including from a toast.
16. Local notifications use the Notification API after the person allows them, for timed tasks, while the page is open.
17. Keyboard shortcuts cover add, search, views, movement, complete, open, reorder, undo, theme, and help.
18. Theme is light, dark, or system, using the Devistic colors.
19. The interface language is English or Roman Urdu. Roman Urdu is left to right.
20. The app is an installable offline PWA.
21. Data is stored in IndexedDB, with theme and language mirrored to localStorage. JSON export and import support replace and merge.
22. Optional sync writes the same JSON to a user-chosen file (File System Access API, with download and import where that API is missing) or to a file in a GitHub repository the user names.
23. The GitHub token stays in IndexedDB and is sent only to `api.github.com`.
24. A passphrase can encrypt a backup or the synced file with WebCrypto. The passphrase is not stored.
25. Launchers: `node server/local-server.mjs`, `run-windows.bat`, and `run-mac.command`.

## Non-functional

- MIT license. Free to use and ship.
- Static files. No compile step, no bundler, no package install for the app.
- No CDN, no web font host, no analytics, no tracking cookie.
- Content-Security-Policy allows scripts, styles, and images only from the same origin, and network calls only to the same origin and `https://api.github.com`.
- The local server binds to `127.0.0.1` only, refuses path traversal, and does not list directories.
- User text is escaped before it is placed in HTML.
- Dates are stored as `YYYY-MM-DD` and times as `HH:MM` in the local calendar, not as UTC instants.
- Works from a repository subpath (relative URLs) so a fork can host it on GitHub Pages.
- This branch does not change the repository's GitHub Pages settings. Hosting instructions tell the owner to use their own fork or the local server.
- Visible text meets roughly WCAG AA against the Devistic colors. On the navy surface, secondary text uses `#C5D0DC` (light chrome) or `#93A3B5` (dark chrome) because slate `#637285` is about 3:1 on navy. Slate itself is used on the paper background, where it is about 4.6:1.
- Green `#20B683`, cyan `#3BC1E6`, and yellow `#FFEB5B` are used as fills behind navy text, not as text on white.
- The UI can be used from the keyboard. Buttons have names. The theme and language apply before the first paint.

## Versions

| Piece | Version |
| --- | --- |
| App format | `roz-todo` version 1 |
| Encrypted file | `roz-todo-enc` version 1 |
| Local server | Node.js 18 or newer |
| Unit tests and the headless UI run | Node.js 22 or newer |
| Browser | A current Chrome, Edge, Firefox, or Safari with ES modules, IndexedDB, and WebCrypto |
| File linking | Chromium File System Access API. Other browsers use download and import |
| Notifications | Notification API on a secure origin, including `http://127.0.0.1` |
| GitHub API | `https://api.github.com` contents API, version header `2022-11-28` |
| KDF | PBKDF2-SHA-256, 200000 iterations, then AES-GCM |

## Dependencies

The running app has none. It does not use npm.

Tests use only Node's built-in test runner, `crypto.subtle`, and, for `tests/ui-run.mjs`, a local Google Chrome binary. Chrome is not downloaded by the repository.

## Out of scope

- A push server, so a closed phone will not buzz.
- Accounts, sharing, or more than one list.
- Editing `main`. That branch stays an index. The parent repository updates it.
