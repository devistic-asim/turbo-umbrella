# Requirements

Pet Pics is a free, static, MIT-licensed viewer. It needs no build step, no tracker, and no API key. These are the behaviours the page is held to.

## Sources

- Dogs come from Dog CEO first (random, one breed, and the breed list), then The Dog API, then random.dog.
- Cats come from The Cat API first (`https://api.thecatapi.com/v1/images/search`, no key), then CATAAS.
- Foxes come from randomfox.ca. Ducks come from random-d.uk’s public numbered images. Bunnies come from bunnies.io. Capybaras come from capy.lol.
- Each source is one adapter. A failed adapter is recorded and the next adapter for that pet is tried.
- A failed breed lookup is not filled with a random dog from another API.
- A failed chain shows a plain message. No placeholder, gradient photo, or invented URL is shown as if it were the pet.
- Sources that did not work from this environment are listed in [SOURCES.md](SOURCES.md) and are not called.

## Browsing

- A large **Next** control, plus Right arrow, N, Space, and a left swipe.
- Previous is Left arrow, the Previous button, or a right swipe, for pictures already seen in this visit.
- Filter chips for all pets, dogs, cats, foxes, ducks, bunnies, and capybaras.
- A searchable dog-breed box fed by Dog CEO’s breed list.
- The next picture is fetched ahead of time. Grid images use `loading="lazy"`.
- Grid mode adds another batch when the bottom of the grid gets close. It stops with a message when a batch cannot load.
- Slideshow intervals are 3, 5, 8, and 15 seconds. It pauses while the tab is hidden or the grid is open. Reduced-motion mode does not start it by itself.

## Memory

- Favourites and a short “seen on this device” list are stored in `localStorage`.
- When a cross-origin read of the image succeeds and the file is at most 2 MB, the bytes are stored in IndexedDB. Larger files and CORS failures keep the link only, with a message.
- Offline, Next explains that the network is needed and the saved list stays on the page. Saved copies from IndexedDB are what show without the network.
- Daily, weekly, and monthly pets are a pure function of the UTC date and the fixed species order. See [ARCHITECTURE.md](ARCHITECTURE.md). The resolved picture is pinned in `localStorage` until that period key changes.

## Sharing and files

- Download and “Copy base64” try to read the image. If the source does not allow it, the page says so and points at Copy URL or opening the picture.
- Base64 copies larger than 1.5 MB are refused so the tab does not freeze.
- Share writes a link whose `photo` parameter is shown again only when the host is on the allowlist.

## Presentation and install

- Light, dark, and system themes, remembered on this device, using Navy `#1E293B`, Slate `#637285`, light background `#F5F9FC`, Green `#20B683`, Cyan `#3BC1E6`, and Yellow `#FFEB5B`.
- A manifest, icons, and a service worker make the shell installable. Third-party images are not put in the service-worker cache.
- The credit line under the picture names that source. The sources panel repeats the short limit note.

## Running and tests

- `node server/local-server.mjs` binds `127.0.0.1` only. `run-windows.bat` and `run-mac.command` start that same server.
- Adapter tests and pet-of-the-day tests use mocked responses. `tests/smoke.mjs` checks the live APIs. `tests/ui-smoke.mjs` loads the page in headless Chrome and checks real images.

## Out of scope

- No API keys, no accounts, no analytics, no build, and no change to this repository’s GitHub Pages settings.
- `main` stays the branch index. This tool stays on `pet-pics`.
