# Sources

Checked from this environment on 2026-12-03. “JSON CORS” means the API response included `Access-Control-Allow-Origin` for `Origin: http://127.0.0.1:4173`. “Image bytes” means a GET of the picture file included that header, which is what download, base64, and IndexedDB need. An `<img>` can still show a file when that header is missing.

No source below needs an API key. Nothing in this page sends one.

## Shipped

### Dog CEO

- Site: <https://dog.ceo/dog-api/>
- Random: `GET https://dog.ceo/api/breeds/image/random` → `{ "message": "https://images.dog.ceo/...", "status": "success" }`
- One breed: `GET https://dog.ceo/api/breed/{breed}/images/random` and `GET https://dog.ceo/api/breed/{breed}/{sub}/images/random`
- All pictures of a breed, used for pet of the day: `GET https://dog.ceo/api/breed/{breed}/images` (and the sub-breed form)
- Breed list: `GET https://dog.ceo/api/breeds/list/all`
- JSON CORS: `*`. Image host `images.dog.ceo` CORS: `*`.
- Limits: no key and no rate-limit header on the calls that were made. The project asks people to cache breed data; this page keeps the breed list in memory for the visit.
- Credit line: “Dog CEO”, linking to the API page. The pictures are the open dog collection described on that site.

### The Dog API

- Site: <https://www.thedogapi.com/>
- Random: `GET https://api.thedogapi.com/v1/images/search?limit=1` → `[{ "id", "url", "width", "height" }]`
- JSON CORS: `*`. Image host `cdn2.thedogapi.com`: no CORS header on the file that was checked.
- Limits: anonymous search returned 200 and did not send rate-limit headers. The site offers a free key and describes anonymous use as the free starting point. This page sends no key and treats the source as a fallback, one picture at a time.
- Credit line: “The Dog API”.

### random.dog

- Site: <https://random.dog/>
- `GET https://random.dog/woof.json` → `{ "url", "fileSizeBytes" }`
- JSON CORS: `*`. Image CORS: `*`.
- Limits: the site says it serves a large set of files. Some URLs are `.mp4` or other video. Those are skipped, up to four tries, and then the adapter fails honestly. Files can be several megabytes; base64 copies over 1.5 MB and offline copies over 2 MB are refused.
- Credit line: “random.dog”.

### The Cat API

- Site: <https://thecatapi.com/>
- Random: `GET https://api.thecatapi.com/v1/images/search?limit=1` → `[{ "id", "url", "width", "height" }]`
- JSON CORS: `*`. Image host `cdn2.thecatapi.com`: no CORS header on the file that was checked.
- `GET https://api.thecatapi.com/v1/images` returned 401 without a key, so that route is not used.
- Two calls to `images/search?limit=1&page=2&order=ASC` returned different ids, so this API is not used for pet of the day.
- Limits: same observation as The Dog API. No rate-limit headers on the calls that were made. The publisher asks developers to create a free key. This page does not. The grid stops when the source starts failing.
- Credit line: “The Cat API”.

### CATAAS

- Site: <https://cataas.com/>
- Random: `GET https://cataas.com/cat?json=true` → `{ "id", "tags", "url", "mimetype" }`
- The page requests `https://cataas.com/cat/{id}` and requires an id of letters, digits, `_`, and `-`.
- Catalog: `GET https://cataas.com/api/cats?limit=1&skip={n}`. On 2026-12-03, skip 2211 returned one cat and skip 2212 returned an empty array. The same skip returned the same id on a repeated call.
- JSON CORS: `*`. Image CORS: `*`.
- Limits: the homepage says free, no API key, open source. No numeric quota was published on the response that was checked.
- Credit line: “CATAAS”.

### RandomFox

- Site: <https://randomfox.ca/>
- Random: `GET https://randomfox.ca/floof/` → `{ "image": "https://randomfox.ca/images/42.jpg", "link": "..." }`
- Stable files: `https://randomfox.ca/images/1.jpg` through `https://randomfox.ca/images/124.jpg`. `125.jpg` was 404. The homepage said “Fox Count: 124”.
- JSON CORS: `*`. Image CORS: `*`.
- Limits: no key. The site is made by xinitrc and accepts more fox links, not uploads of files from this page.
- Credit line: “RandomFox”.

### random-d.uk

- Site: <https://random-d.uk/>
- JSON: `GET https://random-d.uk/api/v2/random` → `{ "message": "Powered by random-d.uk", "url": "http://random-d.uk/api/326.JPG" }`
- That JSON response has no CORS header, including for `Origin: http://127.0.0.1:4173` and `Origin: https://example.com`. A browser page cannot read it.
- The numbered files answer over HTTPS: `https://random-d.uk/api/1.jpg` through `https://random-d.uk/api/559.jpg` returned `image/jpeg` on the edges and on a sample of every 20th number. `560.jpg` was 404. Those image responses also have no CORS header.
- The page therefore shows `https://random-d.uk/api/{n}.jpg` directly. Download, base64, and offline copies cannot read the file and say so.
- The homepage says “Copyright 2018-2019 Geoffrey Westhoff - All images belong to their rightful owner.”
- Credit line: “Powered by random-d.uk. Pictures belong to their owners.”

### bunnies.io

- Site: <https://www.bunnies.io/>
- Random: `GET https://api.bunnies.io/v2/loop/random/?media=gif,png`
- By id: `GET https://api.bunnies.io/v2/loop/{id}/?media=gif,png`
- Shape: `{ "id", "media": { "gif", "poster" }, "source" }`
- JSON CORS: the response echoes the request `Origin` (checked with `http://127.0.0.1:4173`). Poster files on `bunnies.media` send `Access-Control-Allow-Origin: *`.
- A sampled GIF was about 10 MB. The viewer shows the PNG poster. Pet of the day uses `https://bunnies.media/poster/{1..163}.png`. Poster 164 was 404.
- `media=jpg` on the random route returned 404 with “couldn’t get any media for that bunny”.
- The homepage says the site is made by Sage.
- Credit line: “bunnies.io”.

### capy.lol

- Site: <https://capy.lol/>
- Random: `GET https://api.capy.lol/v1/capybara?json=true` → `{ "success": true, "data": { "url", "index", "width", "height", "alt" } }`
- Catalog: `GET https://api.capy.lol/v1/capybaras?json=true` returned 25 items, indexes 1 through 25.
- JSON CORS: `*`. The JSON `url` is `http://...`. `https://api.capy.lol/v1/capybara/{index}` returned the JPEG with CORS `*` and `x-ratelimit-limit: 500`, `x-ratelimit-remaining`, `x-ratelimit-reset: 30`. The adapter always requests HTTPS.
- Credit line: “capy.lol”. The `alt` text from the API is used as the picture description.

## Checked and not shipped

| Source | What happened |
| --- | --- |
| `https://shibe.online/api/shibes` | TLS certificate did not verify |
| `https://some-random-api.com/animal/{dog,cat,fox,bird,panda,red_panda,koala,raccoon,kangaroo}` | JSON returned 200 and no CORS header |
| `https://aws.random.cat/meow` | DNS name did not resolve |
| `https://api.thecatapi.com/v1/images` | 401 without a key |
| `https://placebear.com/400/300` | JPEG with no CORS header, and it is a placeholder service rather than a picture API |
| `https://placedog.net/400/300` | 403 |
| `https://placekitten.com/400/300` | 521 |
| `https://loremflickr.com/400/300/dog` | 500 |
| `https://zoo-animal-api.herokuapp.com/animals/rand` | 404 |

`https://api.animality.xyz/img/dog` returned JSON with no CORS header, so it is not used either.
