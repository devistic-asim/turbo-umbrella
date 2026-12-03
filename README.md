# Devistic Jobs

A one-page site that matches software-engineering jobs to a CV. There is no build step. Open `index.html` from a static host.

Live URL, once GitHub Pages is enabled: <https://devistic-asim.github.io/turbo-umbrella/>

## Turn on GitHub Pages

The site is served from this branch. It does not use an Actions deploy.

1. On GitHub, open this repository.
2. Select **Settings**.
3. Select **Pages** in the left sidebar.
4. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
5. Set **Branch** to `jobs-finder` and the folder to **`/ (root)`**.
6. Select **Save**.

The first publish can take a minute. The address above is the project-site URL for `devistic-asim/turbo-umbrella`.

## How it works

Each visit does two things:

- The browser calls public job APIs that send `Access-Control-Allow-Origin` (Jobicy, Remote OK, Arbeitnow, Remotive, Arbetsförmedlingen JobTech, and NYC Open Data).
- It also reads `data/jobs.json`, which a GitHub Action refreshes from APIs the browser is not allowed to call (Himalayas, Working Nomads, Arbeitnow UK, and USAJOBS when secrets are set). Arbeitnow UK answers a server request, but a browser request with an `Origin` header is rejected.

Jobs are kept only when the posting date is in the current calendar month on your machine and the deadline is today or later. A missing deadline stays visible only for that month. Work mode is taken from the source when it has one, otherwise from the wording. Government versus private is the employer: NYC Jobs and USAJOBS are government, and Swedish public bodies are inferred from the employer name. That inference can be wrong; the source line on each card says where the listing came from.

The Sources panel lists what responded, when it was updated, and which government feeds are not connected. Listings are never invented. A failed source is marked unavailable and the rest of the page still loads.

Match points use skills found in the CV text: 5 if the skill is in the title, 2 if it is only in the tags. The best score is listed first.

## Pakistan government Sync

A static page cannot crawl `fpsc.gov.pk` and the other commission sites from the browser (they do not send CORS headers). Sync tries three layers, in order, and the Government tab says which one was used:

1. **Local crawler.** On your computer, from this folder:

   ```bat
   node crawler/pk-gov-crawler.mjs
   ```

   That needs Node 18 or newer and no extra packages. It listens on `http://127.0.0.1:8787/pk-gov` and adds CORS, so this page (including the GitHub Pages URL) can call it. Select **Pakistan**, then **Sync**. The label reads `Live synced at <time> via local crawler`.

2. **Optional Cloudflare Worker.** Deploy `crawler/worker.js` (it imports `crawler/pk-gov-lib.mjs`):

   ```bat
   cd crawler
   npx wrangler deploy
   ```

   Paste the resulting `https://<name>.workers.dev/pk-gov` into **Pakistan sync settings**. That URL is stored only in this browser. Sync uses it when the local crawler is not running.

3. **Snapshot.** If both are unreachable, Sync reads `data/pk-gov.json` and labels it **Snapshot, not live**. The same crawler script writes that file from GitHub Actions (`node crawler/pk-gov-crawler.mjs --snapshot`).

The CV stays in the browser. Sync sends at most eight skill words as `keywords`, never the CV text. There is no public CORS proxy.

A listing is kept when its posted date is in the current month and its closing date is today or later. If a source has no posted date but a closing date that is still open, it is included. Expired notices are dropped. Each source row is `ok`, `0 results`, `blocked`, `not available`, or `error`, with the reason and a parser-health flag (`ok`, `degraded`, or `failed`).

The crawler uses a descriptive User-Agent, waits a short random gap between requests, times out, and caches a response for about three minutes. It does not try to pass logins, captchas, or certificate errors. FPSC, PPSC, Rozee, NTS, PTS, ETEA, Mustakbil, and the National Job Portal were not usable as machine-readable open listings when this was last checked; the live status row is the current answer, not a filled-in sample.

## Privacy

The CV is parsed in the browser. Paste text, or upload a PDF, DOCX, or TXT file. pdf.js and mammoth are loaded from a CDN to read PDF and DOCX files; the file is not sent to that CDN or to any job API. Pakistan Sync sends only the extracted skill keywords. The extracted text is stored in `localStorage` only. Filters and the light, dark, or system theme are stored the same way. There are no tracking cookies and no analytics. **Clear data** removes the CV and the filters. The theme choice stays.

## Scheduled refresh

`.github/workflows/fetch-jobs.yml` runs every 6 hours and can be started by hand (`workflow_dispatch`). It commits `data/jobs.json` on `jobs-finder`.

GitHub runs `schedule` and `workflow_dispatch` only when the workflow file is on the repository's **default branch**. This file is on `jobs-finder`, and `main` is only an index, so the timer will not run until you do one of these:

- **Settings → General → Default branch**, change the default branch to `jobs-finder`, or
- Copy `.github/workflows/fetch-jobs.yml` onto `main` as well. The workflow already checks out `jobs-finder` and pushes the data file there.

After that, open **Actions → Refresh job snapshot → Run workflow** and choose the branch that contains the file.

### Optional USAJOBS secrets

USAJOBS is off until both secrets exist. No sample federal jobs are added in their place.

1. Request a free key at <https://developer.usajobs.gov/>.
2. **Settings → Secrets and variables → Actions → New repository secret**.
3. Add `USAJOBS_API_KEY` with the key.
4. Add `USAJOBS_EMAIL` with the email address you registered (USAJOBS requires it as the `User-Agent`).
5. Run **Refresh job snapshot**.

## Add a source

Keep the shape `{title, company, sector, mode, location, postedAt, expiresAt, url, source, tags}`. `sector` is `government` or `private`. `mode` is `onsite`, `remote`, or `hybrid`. `expiresAt` is `null` when the source has no deadline.

- A browser-callable API (it must send a CORS header) goes in `LIVE_SOURCES` and `fetchLive` in `assets/app.js`, with a parser in `assets/shared.js`.
- An API the browser cannot call goes in `scripts/fetch-jobs.mjs`. The workflow already runs that script.
- Do not paste hand-written jobs into `data/jobs.json`.

Run the checks with:

```bash
node --test scripts/test-shared.mjs
node scripts/fetch-jobs.mjs
```

Preview the page with any static server from this folder, for example `python3 -m http.server 4173`.
