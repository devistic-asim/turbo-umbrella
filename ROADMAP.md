# Roadmap

The page already does the viewer described in [REQUIREMENTS.md](REQUIREMENTS.md). These are the next technical steps, in the order they would matter. None of them need a build step or an API key.

## Keep the catalogs honest

`FOX_COUNT` (124), `DUCK_COUNT` (559), `BUNNY_COUNT` (163), and `CATAAS_COUNT` (2212) were measured on 2026-12-03. `node tests/smoke.mjs` checks the edge file. When a catalog grows, raise the constant so new files can be picked. When it shrinks, the edge check fails and the constant has to come down, or a pinned index can 404. A 404 already shows a text message instead of a fake picture.

## Sources that are not wired

These were probed and left out. Re-check them before adding an adapter; do not add one that the browser cannot call.

- `shibe.online` failed TLS verification from this environment.
- `some-random-api.com` returns JSON with no `Access-Control-Allow-Origin`.
- `aws.random.cat` no longer resolves.
- `https://api.thecatapi.com/v1/images` answers 401 without a key. Search works and is the endpoint in use.
- The Cat API’s `order=ASC` pages were not stable across two calls, so they are not used for pet of the day.

A static page cannot safely proxy the ones without CORS. A proxy would also stop the site being a plain file host.

## Small product gaps

- Cat breeds are not filtered. The Cat API can do that, but the request asked for dog breeds.
- random.dog sometimes answers with a video. The adapter retries a few times and then yields to the failure message. A future change could surface “that file was a video” in the sources panel more explicitly than today’s “returned a video” status.
- Bunny GIFs on `bunnies.media` are real, and one sample was about 10 MB. The viewer uses the PNG poster. A deliberate “play the animation” control could fetch the gif for the single picture only.
- Favourites do not sync across devices, on purpose. They are local.
- The service worker does not cache third-party images. Offline viewing depends on the IndexedDB copy made at save time. Caching every viewed image would ignore the sources’ terms and fill the device.

## Not planned

- API keys for higher Cat API or Dog API quotas. The page must keep working with none.
- Accounts, analytics, or a server-side image store.
- Changing GitHub Pages on the upstream repository. Hosting stays a choice on a fork, or a local run.
