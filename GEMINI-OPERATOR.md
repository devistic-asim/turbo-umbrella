# GEMINI-OPERATOR.md — Plan once, Gemini thinks, your PC builds

> Give this file to the agent in your IDE/CLI (Cursor, VS Code agent, Antigravity, Claude Code, etc.) together with your **PLAN**, and say:
> **"Read GEMINI-OPERATOR.md. Here is my plan: …  Implement it end to end."**
> You give the plan **one time**. If something breaks afterwards, you just send a corrected plan.

---

## 0. Roles

| Who | Job |
|---|---|
| **You** | Write the plan once. Read the final report. |
| **Operator (this agent)** | The *hands*: reads files, writes code, runs commands, tests, drives the browser. Works inside the allowed folder only. |
| **Gemini (web chat in your logged-in Chrome/Brave)** | The *thinker*: designs, writes code, reviews, debugs. Used through the browser so **your API tokens are not spent**. |

The operator never needs to "know" the answer itself: it sends focused prompts to Gemini, takes the reply, applies it locally, tests it, and feeds errors back.

---

## 1. Inputs you (the human) provide

```
PLAN:        free text — what to build/do (code, CV, job search, crawler/scraper, docs…)
WORKDIR:     absolute path the operator may read/write (e.g. D:\projects\my-app)
BROWSER:     chrome | brave | edge   (default: chrome)
LIMITS:      optional — max Gemini messages per run (default 60), max minutes (default 90)
```

If `WORKDIR` is missing, ask once, then continue. Never touch anything outside it.

---

## 2. One-time browser setup

Start the browser **with a debug port, using your normal profile** so Gemini is already logged in:

```bat
chrome.exe --remote-debugging-port=9222 --user-data-dir="C:\Users\<you>\AppData\Local\Google\Chrome\User Data"
```
(Brave: `brave.exe …`, Edge: `msedge.exe …` — same flags.) Open `https://gemini.google.com/app` in a tab and make sure you are signed in. Keep the port on `localhost` only.

---

## 3. Operator workflow (the loop)

1. **Understand the plan.** Restate it in ≤10 bullets. Detect task types: `code`, `cv`, `job-search`, `crawler/scraper`, `docs`, `other`.
2. **Decompose** into a numbered task list → write to `WORKDIR/.operator/tasks.md` (checkboxes).
3. **For each task**, run the Gemini loop:
   1. Build a *small, self-contained* prompt: goal, constraints, relevant file excerpts (not the whole repo), expected output format ("return full files in fenced blocks with the path as the first line").
   2. Send it to Gemini via the browser bridge (Section 4).
   3. Read Gemini's reply, parse fenced code blocks → write/patch the files in `WORKDIR`.
   4. **Verify locally**: run build/tests/lint/the script. 
   5. If it fails: send Gemini the exact error + the failing file, repeat (max 4 retries per task), then mark the task `blocked` with the reason and move on.
   6. Tick the task, append a line to `WORKDIR/.operator/log.md`.
4. Before step 3.2 (every send), run the review gate (Section 4d) and update the live report (4e).
5. **Finish**: run a final full check, write the report (Section 7), print the summary in console.

Keep prompts short. Start a **new Gemini chat** per big task (click "New chat") to avoid a long, confused context; paste the 10-bullet plan summary at the top of each.

---

## 4. Browser bridge (talk to Gemini from the operator)

Attach to the already-open, logged-in browser with Puppeteer (`puppeteer-core`, no new login, no new profile):

```bash
npm i puppeteer-core
```

`.operator/gemini.js`:

```js
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.connect({ browserURL: 'http://localhost:9222' });

async function geminiPage() {
  const pages = await browser.pages();
  return pages.find(p => p.url().includes('gemini.google.com')) 
      ?? (await browser.newPage().then(async p => { await p.goto('https://gemini.google.com/app'); return p; }));
}

export async function ask(prompt, { timeoutMs = 180000 } = {}) {
  const page = await geminiPage();
  await page.bringToFront();

  // 1) type prompt into the editor (rich-textarea / contenteditable)
  const box = await page.waitForSelector('rich-textarea div[contenteditable="true"], div[contenteditable="true"][role="textbox"]');
  await box.click();
  await page.evaluate((t) => {
    const el = document.querySelector('rich-textarea div[contenteditable="true"], div[contenteditable="true"][role="textbox"]');
    el.focus(); document.execCommand('insertText', false, t);
  }, prompt);

  // 2) send
  await page.keyboard.press('Enter');

  // 3) wait until the reply stops growing
  const start = Date.now(); let last = '', stable = 0;
  while (Date.now() - start < timeoutMs) {
    await new Promise(r => setTimeout(r, 1500));
    const text = await page.evaluate(() => {
      const r = [...document.querySelectorAll('model-response, .model-response-text, message-content')];
      return r.length ? r[r.length - 1].innerText : '';
    });
    stable = (text && text === last) ? stable + 1 : 0;
    last = text;
    if (stable >= 3) return text;       // unchanged for ~4.5s => done
  }
  throw new Error('Gemini reply timeout');
}
```

Notes:
- Gemini's DOM changes often. Selectors are resolved and repaired automatically (see 4b).
- For code blocks, prefer reading `pre code` elements (exact text) instead of `innerText` of the whole reply.
- If Gemini shows a login, captcha, "usage limit", or rate-limit message → **stop, tell the user, and wait** (Section 5).

---

## 4b. Self-healing selectors (no manual fixing)

Never hard-code one selector. Keep a ranked list in `.operator/selectors.json` and let the operator repair it automatically:

```json
{
  "input":    ["rich-textarea div[contenteditable=\"true\"]", "div[contenteditable=\"true\"][role=\"textbox\"]", "textarea"],
  "send":     ["button[aria-label*=\"Send\" i]", "button.send-button"],
  "reply":    ["model-response", ".model-response-text", "message-content"],
  "code":     ["pre code"],
  "newChat":  ["a[aria-label*=\"New chat\" i]", "button[aria-label*=\"New chat\" i]"]
}
```

Resolution loop (`findEl(name)`):
1. Try each saved selector in order; use the first that matches a visible element.
2. If none match: **auto-discover** — dump a trimmed DOM snapshot (tags, roles, aria-labels, contenteditable, `data-*` names only; no page text) and look for the element by role: editable + near the bottom of the page = `input`; button near it with an arrow/“send” label = `send`; the last large text container that changes after sending = `reply`.
3. If still unsure, Gemini can't help (its chat is what is broken), so have the operator's own model pick the right element from the DOM snapshot.
4. Test the candidate (type a harmless "ping", expect a reply). If it works, **save it at the top of the list** and log `selector healed: <name> → <new selector>` in `.operator/log.md`.
5. Only if all of that fails, stop with a clear message and the DOM snapshot path.

Prefer semantic hooks (roles, `aria-label`, element type) over auto-generated class names; they break less often.

---

## 4c. Human-like pacing (polite, not robotic)

Do not fire requests at a fixed speed. Add natural, variable timing everywhere:

```js
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand  = (a, b) => a + Math.random() * (b - a);

// think before sending: usually short, sometimes long
export const think = () => sleep(Math.random() < 0.15 ? rand(8000, 25000) : rand(1500, 6000));

// type in bursts with uneven delays (instead of pasting instantly)
export async function typeLikeHuman(page, text) {
  for (const chunk of text.match(/.{1,25}/gs)) {          // ~25-char bursts
    await page.keyboard.type(chunk, { delay: rand(20, 90) });
    await sleep(rand(80, 600));
  }
}

// pause between tasks: sometimes quick, sometimes a real break
export const betweenTasks = () => sleep(Math.random() < 0.2 ? rand(40000, 120000) : rand(6000, 25000));
```

Rules:
- Wait `think()` before each prompt and `betweenTasks()` between tasks; vary the length of pauses, never a constant interval.
- Very long prompts: paste in a few chunks with short pauses instead of one instant insert.
- Occasionally scroll or hover like a person would; no click storms.
- On any slowdown, "try again later", rate-limit or usage-cap message: **back off** (wait 2, 5, then 15 minutes with jitter), and stop and report after 3 backoffs.
- This is for politeness and to avoid hammering the service. It is **not** a way to get around limits, bans or captchas — if Gemini blocks or challenges the session, stop and tell the user.

---

## 4d. Control panel: stop / pause / change plan before every request

Before **every** Gemini request the operator pauses for a short **review window** and shows the user what it is about to do, so they can stop it or change the plan.

**What the user sees (browser overlay + console):**
- An overlay injected into the Gemini tab (top-right, always on top) and the same text in the console:
  ```
  NEXT: task 4/9 "Add login validation"  | prompt 612 chars | gemini msgs 17/60
  Sending in 10s...     [ Send now ]  [ Pause ]  [ Edit plan ]  [ Skip task ]  [ Stop ]
  ```
- A link to the live report (`WORKDIR/.operator/live-report.html`) so they can see progress, the last result and anything that looks wrong.

**Buttons:**
| Button | Effect |
|---|---|
| **Send now** | Skip the countdown and send. |
| **Pause** | Stop the countdown until **Resume** is pressed. Nothing is sent. |
| **Edit plan** | Pause, open `WORKDIR/.operator/plan.md` for editing; on save, re-read the plan, rebuild `tasks.md` (keep finished tasks) and continue. |
| **Skip task** | Mark the task `skipped` and go to the next one. |
| **Stop** | Save state, write `REPORT.md`, exit cleanly. |

If nobody clicks, the countdown ends and the request is sent (default 10s; `REVIEW_SECONDS` in config, `0` = no pause, `-1` = always wait for a click).

**Implementation (in `.operator/gemini.js`):**

```js
export async function reviewGate(page, info) {
  await page.evaluate((info, secs) => {
    window.__op = { action: null };
    let box = document.getElementById('__operator'); box?.remove();
    box = document.createElement('div'); box.id = '__operator';
    box.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;background:#1E293B;color:#F5F9FC;padding:12px 14px;border-radius:10px;font:13px system-ui;max-width:340px;box-shadow:0 6px 24px #0008';
    box.innerHTML = `<b>Next:</b> ${info.title}<br><small>${info.progress}</small><div id="__t" style="margin:6px 0"></div>` +
      ['Send now','Pause','Edit plan','Skip task','Stop'].map(b => `<button style="margin:2px;padding:4px 8px;border-radius:6px;border:0;cursor:pointer" data-a="${b}">${b}</button>`).join('');
    document.body.appendChild(box);
    box.onclick = e => { const a = e.target.dataset?.a; if (a) window.__op.action = a; };
  }, info, info.secs);

  const end = Date.now() + info.secs * 1000;
  while (true) {
    const act = await page.evaluate(() => window.__op?.action);
    if (act === 'Send now') break;
    if (act === 'Stop' || act === 'Skip task' || act === 'Edit plan') return act;
    if (act === 'Pause') { await waitForResume(page); continue; }
    if (info.secs >= 0 && Date.now() > end) break;
    await page.evaluate(s => { document.getElementById('__t').textContent = 'Sending in ' + s + 's...'; }, Math.max(0, Math.round((end - Date.now())/1000)));
    await new Promise(r => setTimeout(r, 500));
  }
  await page.evaluate(() => document.getElementById('__operator')?.remove());
  return 'send';
}
```

(`waitForResume` shows a single **Resume** button and returns when pressed.) Console fallback: also accept keys `p` pause, `r` resume, `s` skip, `x` stop in the terminal, for when the browser overlay is not visible.

---

## 4e. Live report while it works (so you can tell if it's going right)

After **every** step the operator updates two files and refreshes the console line:

- `WORKDIR/.operator/live-report.html` — self-contained page (no server; auto-refresh every 3s from `state.json`):
  - progress bar and counters: tasks done / left / blocked, Gemini messages used / limit, retries;
  - **current task** and the exact prompt about to be sent;
  - **last Gemini reply** (shortened) and **what changed locally** (files written, test result);
  - a **health indicator**: green = tests pass and progress is steady; yellow = retries or a healed selector; red = repeated failures, off-plan changes, or a limit nearby;
  - a short list of **warnings** (e.g. "same error 3 times", "files changed outside the plan", "reply looks unrelated to the task").
- `WORKDIR/.operator/state.json` — the data behind it (also used to resume).

**Auto-stop for wrong direction:** if the same error repeats 3 times, the reply is clearly unrelated to the task, or files outside `WORKDIR` would be touched, the operator **pauses itself**, turns the indicator red, and waits for the user (Edit plan / Skip / Stop) instead of continuing.

---

## 5. Protect your limits (important)

- Operator work (reading files, writing code, running tests) is local and free. **Do the thinking in Gemini, not in the operator's own model**, wherever possible.
- Count Gemini messages. Stop cleanly at `LIMITS` or when Gemini says you hit a usage cap: save state to `.operator/state.json`, print what's left, and exit. Resuming later continues from `tasks.md`.
- Print a live console line after every step:
  ```
  [14:02:11] task 4/9 ✔ | gemini msgs 17/60 | retries 1 | remaining: 5 tasks | ETA ~12 min
  ```
- Never loop forever: max 4 retries per task, max total minutes from `LIMITS`.

---

## 6. Task-type playbooks

**Code**: ask Gemini for complete files; write them; run build + tests; fix with error feedback. Commit locally per task (`git commit -m "task N: …"`) if the folder is a git repo.

**CV**: gather facts from the user's existing CV/notes in `WORKDIR`; have Gemini restructure (concise, ATS-friendly); export `.md` + `.docx`/`.pdf` via local tools (pandoc/LibreOffice). Never invent experience — mark gaps as `TODO`.

**Job search**: use official/public job APIs and RSS first (Remotive, Arbeitnow, company career pages that allow it). Output a `jobs.csv` + `jobs.md` with title, company, sector (gov/private), mode (onsite/remote/hybrid), posted date, expiry, URL. Drop expired jobs. Never fabricate listings.

**Crawler / scraper**: check `robots.txt` and the site's terms first; use official APIs when they exist; rate-limit (≥1–2 s between requests), set an honest User-Agent, cache results, and stop on 403/429. Do **not** bypass logins, paywalls, captchas or access controls. Personal data: collect only what the plan needs and keep it local.

**Docs**: generate README/architecture/usage into `WORKDIR/docs/`.

---

## 7. Final report (`WORKDIR/REPORT.md`)

Write when the run ends (also on stop/limit), and print a short version in the console:

- **Result**: done / partial / blocked, with counts (tasks done, files created/changed, tests passing).
- **What was built**: bullet list with file paths and how to run each thing.
- **Results/outputs**: CV files, job lists, crawl data — with exact paths.
- **Problems**: blocked tasks, root cause, what the user must provide.
- **Gemini usage**: messages used, retries.
- **Next steps** the user could request.

---

## 8. Safety rules (non-negotiable)

1. Only read/write inside `WORKDIR`. Ask before deleting anything or running destructive commands (`rm -rf`, `format`, force-push, DB drops).
2. Never put passwords, API keys, cookies or tokens into files, prompts to Gemini, or the report. Don't paste private files into Gemini unless the plan requires it, and say so in the report.
3. Respect website terms, `robots.txt`, rate limits and copyright; no bypassing protections.
4. Only use the user's **own** logged-in Gemini session, only for the user's own plan. Automated use of a consumer chat UI may be against its terms and can be rate-limited or blocked — report it honestly if it happens instead of working around it.
5. If anything is unclear or risky, make a safe assumption, write it in `REPORT.md`, and continue; ask only when a wrong guess would be costly.

---

## 9. Start now

1. Confirm `WORKDIR` and that `http://localhost:9222/json` lists a Gemini tab.
2. Write `.operator/tasks.md` from the plan.
3. Run the loop (Section 3) until the task list is done or a limit is hit.
4. Write `REPORT.md` and print the summary.
