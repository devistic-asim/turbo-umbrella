# Pet Pics

A small, private viewer for free public pictures of dogs, cats, foxes, ducks, bunnies, and capybaras. It is MIT licensed, static, and has no build step, no account, no tracker, and no API key.

Open it through the local server or any static host. `file://` will not work: the page is an ES module.

## Run it on this machine

From this folder:

```bash
node server/local-server.mjs
```

The server listens on `127.0.0.1:4173` only. Then open <http://127.0.0.1:4173/>.

- Windows: double-click `run-windows.bat`.
- Mac: double-click `run-mac.command`.

Node.js 18 or newer is enough. Set `PORT` if 4173 is taken. There is no host override.

## What you can do

- **Next** loads another real picture. Right arrow, N, Space, or a left swipe does the same. Left arrow or a right swipe goes back.
- Filter by pet. For dogs, search a breed. A breed request stays on [Dog CEO](https://dog.ceo/dog-api/). If that source fails, the page says so instead of showing some other dog and calling it that breed.
- If the first source for a pet fails, the next source in that pet’s chain is tried. If all of them fail, you get a short explanation. The page never substitutes a stock photo.
- Save a picture on this device. When the source allows the page to read the file, a copy goes into IndexedDB so it can be shown offline. Otherwise only the link is kept, and the page says that.
- Daily, weekly, and monthly pets are chosen from the UTC date. The same date picks the same species and the same catalog slot. The first picture that loads is remembered on this device until that period ends.
- Download, copy the picture URL, or copy a base64 data URL. Some sources do not send CORS headers on the image file. The buttons explain that instead of pretending the copy worked.
- Grid view keeps loading more pictures as you scroll. Slideshow steps on a timer you choose. A device that asks for less motion does not auto-play until you start it.
- Share copies a link to the current picture. Opening that link shows it again only if the host is one of the sources this page trusts.
- Light, dark, and system themes use the Devistic colours: Navy `#1E293B`, Slate `#637285`, light background `#F5F9FC`, Green `#20B683`, Cyan `#3BC1E6`, Yellow `#FFEB5B`.
- The page is an installable PWA. The service worker caches the app shell, not third-party pictures.

The line under each picture names the source. A longer account of limits is in [SOURCES.md](SOURCES.md).

## Tests

Unit tests use Node’s built-in test runner and mocked responses:

```bash
node --test tests/*.test.mjs
```

The live smoke test calls the real APIs once:

```bash
node tests/smoke.mjs
```

The headless UI script needs Chrome and `playwright-core`, which is not part of the page:

```bash
npm install --prefix /tmp/pet-pics-ui playwright-core
node tests/ui-smoke.mjs
```

## Hosting

GitHub Pages settings for this repository were not changed.

`main` is only an index of topic branches. Pet Pics lives on `pet-pics`. To publish a fork:

1. Fork the repository.
2. Open **Settings → Pages**.
3. Set **Deploy from a branch**, branch `pet-pics`, folder `/ (root)`.
4. The project site will be `https://<user>.github.io/turbo-umbrella/`.

Asset URLs are relative, so the repository name does not matter. `.nojekyll` is included so Pages serves the folder as plain files.

## Privacy

Picture requests go from your browser straight to the source. Nothing is sent to an account, an analytics host, or an API-key service. Favourites, history, the theme, and the pet-of-the-day pin are stored in `localStorage` and IndexedDB on this device only.
