# Architecture

Pet Pics is a static site. The browser loads ES modules from `assets/` and talks to each pet API directly. `server/local-server.mjs` only serves those files on `127.0.0.1`.

```mermaid
flowchart LR
  page["index.html"] --> app["assets/app.js"]
  app --> registry["adapters/registry.js"]
  app --> potd["potd.js"]
  app --> store["storage.js"]
  app --> idb["idb.js"]
  registry --> dogceo["dog-ceo.js"]
  registry --> dogapi["the-dog-api.js"]
  registry --> rdog["random-dog.js"]
  registry --> catapi["the-cat-api.js"]
  registry --> cataas["cataas.js"]
  registry --> fox["random-fox.js"]
  registry --> duck["random-duck.js"]
  registry --> bunny["bunnies.js"]
  registry --> capy["capy.js"]
  dogceo --> http["http.js"]
  dogapi --> http
  rdog --> http
  catapi --> http
  cataas --> http
  fox --> http
  bunny --> http
  capy --> http
  sw["sw.js"] --> page
```

Duck pictures are built as `https://random-d.uk/api/{n}.jpg` and do not use `http.js`, because that API’s JSON response has no CORS header.

## Adapters

Every adapter exports a plain object:

| Field | Meaning |
| --- | --- |
| `id`, `pet`, `name` | Stable id, species, and the name shown in the UI |
| `credit`, `creditUrl` | The line and link under the picture |
| `hosts` | Hosts whose URLs this adapter is allowed to return |
| `blobOk` | Whether a cross-origin read of the image usually works |
| `summary` | Short limit note in the sources panel |
| `fetchRandom(ctx)` | One picture for Next |
| `fetchStable(ctx)` | Optional. One picture for a UTC period, from `ctx.hash` |
| `listBreeds(ctx)` | Dog CEO only |
| `fetchBreed(path, ctx)` | Dog CEO only |

`ctx` carries `fetch`, `rng`, `cache`, `signal` (accepted by `getJson`), `hash`, `breed`, `breedLabel`, and `onStatus`. Adapters do not touch `window` or `localStorage`.

`assets/adapters/registry.js` is the only place that knows the order:

| Pet | Random chain | Stable source |
| --- | --- | --- |
| dog | dog-ceo, the-dog-api, random-dog | dog-ceo breed catalog |
| cat | the-cat-api, cataas | cataas `skip` catalog |
| fox | random-fox | `images/1.jpg` … `images/124.jpg` |
| duck | random-duck | `api/1.jpg` … `api/559.jpg` |
| bunny | bunnies | `poster/1.png` … `poster/163.png` |
| capybara | capy | sorted `/v1/capybaras` list |

`fetchFromChain` tries each adapter once, marks it up or down, and throws `SourceError` with `attempts` when every one fails. `fetchNext` does not walk that chain when a breed is set. `fetchStablePlan` calls only the stable adapter. A random stand-in would break the date rule, so a failed pet of the day stays failed.

Returned URLs pass `assertAllowedUrl`: `https` only, and the host must be in `ALLOWED_HOSTS`. An adapter that returns anything else throws. The share-link reader uses the same check.

## Pet of the day

`assets/potd.js` has no network code.

1. `periodKey(date, period)` formats the UTC day (`2026-12-03`), ISO week (`2026-W49`), or month (`2026-12`).
2. `fnv1a("pet-pics:" + period + ":" + key)` is a 32-bit FNV-1a hash.
3. `petIds[hash % petIds.length]` picks the species. `PET_IDS` order is dog, cat, fox, duck, bunny, capybara. Changing that order changes the pet.
4. The stable adapter turns `hash` into a catalog index. Dog CEO also uses `mixHash` so the breed slot and the file slot are not the same bits.
5. `localStorage` key `pet-pics-potd` stores the resolved record under `period:key`. Later visits in that period do not ask again, including if the upstream list grows.

Dog CEO’s breed-image lists are sorted before the index is applied. CATAAS uses `limit=1&skip={hash % 2212}` because `order=ASC` on The Cat API was not stable across two identical calls. Foxes, ducks, and bunny posters are fixed files. capy.lol’s full catalog is small and is sorted by `index`.

## Data format

A picture record, in memory and in `localStorage`, looks like this:

```json
{
  "pet": "dog",
  "url": "https://images.dog.ceo/breeds/husky/n02110185_1469.jpg",
  "sourceId": "dog-ceo",
  "sourceName": "Dog CEO",
  "credit": "Dog CEO",
  "creditUrl": "https://dog.ceo/dog-api/",
  "breed": "Husky",
  "alt": "Husky from Dog CEO",
  "blobOk": true,
  "width": null,
  "height": null
}
```

Favourites add `savedAt`. The seen list adds `seenAt`. A pet-of-the-day row is `{ period, key, image, savedAt }`.

IndexedDB database `pet-pics`, object store `blobs`, uses the picture URL as the key and the `Blob` as the value. Metadata stays in `localStorage` so the list can render even when the file could not be stored.

Other `localStorage` keys: `pet-pics-theme` (`light`, `dark`, or `system`), `pet-pics-slideshow-ms`, `pet-pics-favourites` (max 60), `pet-pics-history` (max 24), `pet-pics-potd` (last 12 period rows).

The share URL is a query string on the page:

```text
?pet=fox&source=random-fox&photo=https%3A%2F%2Frandomfox.ca%2Fimages%2F42.jpg
```

`breed` is added for a Dog CEO breed filter. `photo` is ignored unless its host is allowlisted.

## Page behaviour

`assets/app.js` owns the DOM. It preloads one picture for the current filter by decoding it in an `Image` before swapping it in. A picture that fires `error` is not shown; the chain tries another source, up to three times, except for a breed filter which tries once.

Grid batches ask for six pictures (three when `navigator.connection.saveData` is set), two at a time, and the `<img>` elements use `loading="lazy"`. A batch that adds nothing pauses the grid.

Download, base64, and the offline copy all `fetch` the image in CORS mode. Failure becomes a sentence that names the source. Base64 over 1.5 MB is refused. Offline copies over 2 MB keep the link only.

The service worker, `sw.js`, is network-first for same-origin GET requests and falls back to the precached shell. It does not cache other hosts. Cache name: `pet-pics-shell-v1`.

## Local server

`createServer()` reads files under the repository root. `fileForRequest` rejects null bytes, backslashes, and any resolved path outside that root. `listen` is always `127.0.0.1`. `PORT` defaults to 4173.
