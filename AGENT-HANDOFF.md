# Agent handoff

Pet Pics is the `pet-pics` branch of `github.com/devistic-asim/turbo-umbrella`. `main` is only a table of topic branches. Do not edit `main`, do not push other branches, and do not change GitHub Pages settings.

## Run

```bash
node server/local-server.mjs
```

Binds `127.0.0.1:4173` only. `run-windows.bat` and `run-mac.command` call the same file. There is no build and no `package.json`. Do not add a bundler, an API key, or a tracker.

## Tests

```bash
node --test tests/*.test.mjs
node tests/smoke.mjs
```

Unit tests mock `fetch`. The smoke test is live and should fail when a shipped source changes CORS or the catalog edge. Headless UI, with Chrome already installed:

```bash
npm install --prefix /tmp/pet-pics-ui playwright-core
node tests/ui-smoke.mjs
```

Screenshots go to `/opt/cursor/artifacts` unless `PET_PICS_SHOTS` is set. Do not commit them.

## Where things live

- `assets/adapters/*.js` — one source each. Add a source here and register it in `registry.js`.
- `assets/adapters/shared.js` — `ALLOWED_HOSTS` and `imageRecord`. A new image host must be added here and in the Content-Security-Policy in `index.html` (`img-src` and, if the page fetches it, `connect-src`).
- `assets/potd.js` — date math only. Keep it free of `fetch`.
- `assets/app.js` — DOM, preload, grid, slideshow, download, clipboard, IndexedDB saves.
- `sw.js` — shell cache. `tests/static.test.mjs` fails if a new local module is missing from `SHELL`. Bump `CACHE` when the shell list changes.
- `SOURCES.md` — the public note for each API. Update it in the same change as the adapter.

## Counts measured 2026-12-03

| Constant | File | Meaning |
| --- | --- | --- |
| `FOX_COUNT = 124` | `random-fox.js` | `124.jpg` exists, `125.jpg` is 404 |
| `DUCK_COUNT = 559` | `random-duck.js` | `559.jpg` exists, `560.jpg` is 404. A sample of every 20th file had no gaps |
| `BUNNY_COUNT = 163` | `bunnies.js` | poster `163.png` exists, `164.png` is 404 |
| `CATAAS_COUNT = 2212` | `cataas.js` | `skip=2211` returned one cat, `skip=2212` was empty |
| capy catalog | live list | 25 items from `/v1/capybaras?json=true` |

## Behaviour that is easy to break

- Do not fall through to The Dog API or random.dog when a breed filter fails. The UI would be lying about the breed.
- Do not fall through from `fetchStable` to a random endpoint. Pet of the day would stop being a function of the date.
- Do not draw a stand-in `<img>` when a source fails.
- Do not store image bytes when `fetch` of that URL fails. Say why.
- Duck JSON at `https://random-d.uk/api/v2/random` has no CORS header. The browser adapter must keep using the numbered HTTPS files. Those image responses also have no CORS header, so download and base64 cannot work for ducks.
- The Cat API and The Dog API CDNs did not send `Access-Control-Allow-Origin`. Hotlinking works. Reading bytes does not.
- capy.lol’s JSON still says `http://`. The adapter rewrites those paths to `https://`, which was verified.
- Bunny GIFs were about 10 MB. Keep using the poster unless a control asks for the animation.
- random.dog returns videos. Skip them inside the adapter.

## Hosting

Relative URLs (`./assets/...`) are required so a GitHub project site under `/turbo-umbrella/` still works. Do not switch them to site-root paths. Document a fork’s Pages setup in the README. Do not flip Pages on the upstream repo from here.
