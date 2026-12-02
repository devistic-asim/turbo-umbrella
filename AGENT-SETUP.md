# AGENT-SETUP.md — Drop-in brief for a workspace context agent

> Give this file to the agent in any tool (Cursor, VS Code + Copilot, Antigravity, etc.)
> and say: **"Read AGENT-SETUP.md and do exactly what it says."**
> One run sets everything up. After that it maintains itself with simple commands.

---

## 0. What you (the agent) must build

A self-maintaining **context layer** for this workspace so that every future chat already has the project knowledge loaded, and a **local background worker** that keeps it fresh **without spending my paid model tokens/limits**.

Deliverables, all inside a single folder **`.project-context/`**:

```
.project-context/
├── rules/                 # concise skills/rules the agent must follow
│   ├── 00-overview.md
│   ├── 10-architecture.md
│   ├── 20-conventions.md
│   └── 30-skills.md
├── context/
│   ├── cache.md           # distilled facts the agent should preload
│   ├── history.md         # change log, appended over time
│   └── documentation.md   # auto-generated docs of modules/APIs
├── runner/
│   ├── scan.(py|js)       # local scanner (NO LLM calls)
│   ├── run.(py|js)        # background loop + token/limit guard
│   └── stats.json         # live counts the dashboard reads
├── dashboard.html         # live stats / progress / work-remaining
├── REPORT.md              # final report, written when the run ends
└── .context-state.json    # cursor: what's done, what's left, hashes
```

---

## 1. First run — build the context (do this once)

1. **Scan** the whole workspace locally (no model calls): list every file, language, size, and compute a hash. Skip `node_modules`, `.git`, `dist`, `build`, `bin`, `obj`, `vendor`, `.venv`.
2. From that scan, write the `rules/` and `context/` MD files **concisely and precisely** — short bullet facts, not prose dumps. Each file: what it is, key entry points, important conventions, gotchas. Keep each under ~200 lines.
3. `context/cache.md` = the minimal set of facts a fresh chat needs so it does **not** have to re-read the repo. This is the file future sessions preload.
4. Write `.context-state.json` with every file's path + hash + "processed" flag.
5. Create the **tool rule file** so every future chat auto-loads this context:
   - Cursor: `.cursor/rules/project-context.mdc` with `alwaysApply: true` that says *"Always read `.project-context/context/cache.md` and `.project-context/rules/` before answering."*
   - VS Code / Copilot: `.github/copilot-instructions.md` with the same line.
   - Antigravity / others: a `AGENTS.md` at repo root with the same instruction.

---

## 2. Keep tokens/limits safe — the golden rule

**The background worker must NOT call paid LLM APIs or use my chat model quota.**
It does deterministic, local work only:

- File walking, hashing, diffing, counting — plain code (Python or Node), zero API cost.
- Documentation of code structure via static parsing (imports, exports, signatures, routes), not via an LLM.
- **Only** when deep summarization genuinely needs a model, use a **free/local** one (e.g. Ollama `llama3`/`qwen2.5-coder` on `localhost`), and if none is available, fall back to template-based summaries. Never silently hit a paid endpoint.
- Hard stop guard: read an optional `TOKEN_BUDGET` from `runner/config.json`. If any model usage is configured, count it and **stop the agent itself** when the budget or a daily limit is reached, printing the remaining count. Default budget = 0 (fully local).

So: **the agent/bot keeps running, but your model tokens stay untouched.**

---

## 3. The background worker (auto-run + console progress)

`runner/run.(py|js)` loops on a timer (e.g. every 60s) and:

1. Re-scans, compares hashes to `.context-state.json`.
2. For each changed/new file: regenerate only that file's slice of `context/` and append a line to `context/history.md`.
3. Update `runner/stats.json` after every item.
4. Print a live console line, e.g.:
   ```
   [12:04:11] scanned 842/900 files | updated 7 | queued 58 | tokens 0/0 | ETA ~40s
   ```
5. When the queue is empty: write `REPORT.md`, flush `stats.json` to `status:"done"`, and **exit** (so nothing runs idle burning anything).

Run it as a detached local process (no cost):
```bash
# Python
nohup python .project-context/runner/run.py > .project-context/runner.log 2>&1 &
# or Node
nohup node .project-context/runner/run.js > .project-context/runner.log 2>&1 &
```

`stats.json` shape:
```json
{
  "status": "running",
  "total": 900, "processed": 842, "updated": 7, "remaining": 58,
  "tokens_used": 0, "token_budget": 0,
  "started_at": "...", "updated_at": "...", "eta_seconds": 40
}
```

---

## 4. Live dashboard (HTML)

`dashboard.html` is a single self-contained file (no build, no server needed — open it directly). It `fetch()`es `runner/stats.json` every 2s and shows:

- A progress bar: processed / total.
- Big counters: **remaining**, updated, files, tokens used vs budget.
- Status pill: running / done / stopped.
- A small live log tail (last 20 lines of `runner.log`).
- Auto-refresh; turns green and shows "Complete" when `status==="done"`.

Keep it dependency-free (vanilla JS + inline CSS) so it works from `file://`.

---

## 5. Update commands (I'll run these later)

Define these so I don't need you to re-read everything:

| Command | What it does |
|---|---|
| `context:init` | First-time full build (Section 1) |
| `context:update` | Re-scan changed files only, refresh cache/docs/history |
| `context:watch` | Start the background worker (Section 3) |
| `context:stop` | Stop the worker gracefully, write partial REPORT.md |
| `context:report` | Regenerate REPORT.md from current state |

Implement them as scripts in `runner/` and list them in `package.json` scripts and/or a `Makefile` so any tool can invoke them.

---

## 6. Final report (`REPORT.md`)

When the run ends, write:
- Summary: files scanned, context files generated, total time, tokens used (should be 0 unless I enabled a model).
- Architecture snapshot and the main modules found.
- What changed since the last run (from `history.md`).
- Any files skipped and why.
- Next steps / TODOs detected (e.g. missing tests, TODO comments).

---

## 7. Rules for you, the agent, going forward

- Before answering anything about this project, **preload `context/cache.md` and `rules/`** — do not re-scan unless asked.
- Keep every generated MD **concise and precise**: bullet facts, real paths, no filler.
- Never put secrets, tokens, or `.env` values into any context file.
- Prefer local/free tools; protect my paid limits as the top priority.
- Make it idempotent: running `context:update` twice changes nothing if nothing changed.

**Start now: do Section 1, then start the worker (Section 3), open `dashboard.html`, and confirm when `REPORT.md` is written.**
