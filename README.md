# Roz

Roz is a private to-do list for tasks that repeat: every day, on chosen weekdays, every month, every N days, once a year, or on dates you pick. It is one static page. There is no build step, no account, no analytics, and no third-party script.

The list stays in this browser. You can export JSON, encrypt that file with a passphrase, or copy it to a file or a private GitHub repository you choose.

## Run it on this computer

You need [Node.js 18](https://nodejs.org/) or newer. Nothing else is installed.

**Windows.** Double-click `run-windows.bat`. It serves the page at <http://127.0.0.1:4173/> and opens it. Close the "Roz" window to stop.

**Mac.** Double-click `run-mac.command`. The first time, macOS may ask you to confirm that the file can run. The same address opens in the browser. Close the terminal window to stop.

**Any system.**

```bash
node server/local-server.mjs
```

Then open <http://127.0.0.1:4173/>. The server listens on `127.0.0.1` only. It does not accept connections from other machines. Pass another port as the first argument if `4173` is taken.

Opening `index.html` as a file does not work. Modules, IndexedDB in some browsers, and the service worker need an HTTP origin.

## Add a repeating task

Type a line and press Enter. The line under the box shows how Roz read it.

| You type | Roz keeps |
| --- | --- |
| `Pay rent every month on 1st` | Monthly on day 1 |
| `gym every mon, wed` | Weekly on Monday and Wednesday |
| `Call Ali every 3 days at 7:30pm` | Every 3 days at 19:30 |
| `pani har roz subah 7 baje` | Every day at 07:00 |
| `gym har peer aur budh` | Weekly on Monday and Wednesday |
| `bijli bill har mahine ki 5 tareekh` | Monthly on day 5 |
| `Buy milk today !high #home` | Once, today, high, tag `home` |

`#tag` sets a tag. `@project` sets a project. `!high`, `!med`, `!low`, and `!zaroori` set priority. The interface language is English or Roman Urdu. The parser accepts both either way. Open a task to change the rule, including "the 2nd Tuesday", "the last Friday", a year date such as 29 February, an end date, or a fixed list of dates.

## Views and the rest of the list

- **Today** shows overdue one-off tasks, repeating tasks due in the last 14 days, tasks due today, and tasks with no date.
- **Upcoming** lists occurrences for the next 30 days. The sidebar count is the number of tasks, not every copy of a daily task.
- **Daily**, **Weekly**, and **Monthly** list tasks on that rhythm. Yearly tasks sit under Monthly.
- **All** and **Done** are the whole open list and the things you have finished.

Checking a repeating task completes that date only. The next date stays open. A streak counts scheduled occurrences in a row. Today, if you have not done it yet, does not wipe the streak.

Drag the grip, or focus a task and press Alt+Up or Alt+Down, to reorder. Search and the project, tag, and priority filters narrow the list. Ctrl+Z undoes list edits. Press `?` for the other keys.

Notifications use the browser Notification API after you allow them in Settings. Roz can remind you only while a tab or the installed app is open, and only for a task that has a time. There is no push server.

The theme follows the system, or you can pin light or dark. The colors are the Devistic set: navy `#1E293B`, slate `#637285`, paper `#F5F9FC`, green `#20B683`, cyan `#3BC1E6`, yellow `#FFEB5B`.

## Your data

IndexedDB holds the list, the GitHub token, and an optional file handle. The theme and language are also in `localStorage` so the first paint is not a flash. Nothing is sent anywhere unless you push to GitHub.

Settings can download JSON, download an encrypted JSON file, or merge or replace from a file. Encryption is AES-GCM. The passphrase is not saved. On Chromium you can also keep a linked file on disk. Other browsers use download and import.

GitHub sync writes one file in a repository you name. The token is sent only to `api.github.com`. Use a token that can read and write that one private repository. Pull asks you to confirm because it replaces older tasks.

## Install

Chrome and Edge offer **Install app** when they are ready. On a phone, use the browser's Add to Home Screen. After one online visit the service worker can open the shell offline. Sync still needs a network.

## Host it on your own fork

This repository publishes at most one GitHub Pages branch, and this branch does not change that setting. To put Roz on the web, fork the repository and point Pages at your fork:

1. Fork the repository.
2. Open the fork's **Settings**, then **Pages**.
3. Set the source to **Deploy from a branch**.
4. Choose the `todo` branch and the folder **`/ (root)`**.
5. Save. The site is `https://<your-user>.github.io/turbo-umbrella/` when the fork keeps this repository name.

Any other static host works too. Upload this branch as-is. There is no build. The app uses relative URLs, so it can live in a subpath.

## Tests

Node.js 22 or newer:

```bash
node --test tests/*.test.mjs
node tests/ui-run.mjs
```

The first command checks calendar arithmetic, month length, leap years, daylight-saving dates, the quick-add parser, streaks, per-occurrence completion, encryption, and the local server. The second opens headless Chrome, uses the page, and writes light, dark, and mobile screenshots. `ui-run.mjs` needs Google Chrome.

## License

[MIT](LICENSE). Free to use, change, and share.
