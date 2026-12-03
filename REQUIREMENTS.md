# Requirements

Each line is a request for this tool and where it is implemented. The behavior is locked by `testdata/vectors.json` and `go test ./...`.

| Request | Where it lives |
| --- | --- |
| New branch `pattern-gen` from `main`, without editing `main` or other branches | This branch only. `main` is not updated. |
| Keep only what the tool needs | Root docs, `main.go`, `pattern/`, `testdata/vectors.json`, `web/index.html`. No jobs-finder or Pages files. |
| Input 1 is a sample string or URL. Input 2 is the piece that varies, plus a quantity | `--sample`, `--part`, `--count`. Interactive prompts follow sample, pattern, part, quantity. |
| Find that piece inside the sample, or accept the piece alone | `pattern/infer.go` `extract` and `autodetect`. The user's URL keeps `?anything&anything`. |
| Infer the pattern position by position: digit, case, hex, Crockford, RFC 4648, base36, base62, literals, fixed or variable length, repeated blocks | `pickClass`, `atomsForBlock`, `buildNotes` in `pattern/infer.go`. The same rules are in `web/index.html`. |
| Show plain words and a compact mask, and let the user edit the mask before generating | CLI prints `Plain` and `Mask`, then accepts `--mask` or an interactive replacement. The page puts the mask in an editable field. |
| Re-embed new codes in the URL and leave the query string alone | Default output is prefix + code + suffix. `--bare` prints the code only. |
| Several samples tighten the pattern, including whether I, L, O, U appear | Five-sample vectors `crockford`, `ilou-present`, `positional`. Thresholds are in `pattern/classes.go`. |
| Go static binary, zero modules, cross-compile notes | `go.mod` has no requirements. README lists `GOOS=windows go build` and the macOS and Linux variants. |
| One offline `web/index.html`, vanilla JS, no CDN | `web/index.html`. Content-Security-Policy sets `connect-src 'none'`. |
| Identical masks for the same input | `testdata/vectors.json`. `pattern/parity_test.go` runs the Go check and `node web/parity.test.mjs`. |
| Cryptographic RNG | `crypto/rand` in `pattern/generate.go`. `crypto.getRandomValues` in the page. `Math.random` is not used. |
| No duplicates in a run | A set of codes already emitted. Small spaces are listed and shuffled. |
| Optional exclude file | `--exclude issued.txt`. Blank lines are ignored. Non-matching lines are counted. |
| Write a file or CSV | `--out`, `--csv`. |
| Quantities up to millions, and a clear error when the space is too small | A million 20-character codes completed in about 0.55s. `--count 101` on `[0-9]{2}` exits 2. |
| Interactive mode and flag mode | `runMode` in `main.go`. Tests cover both. |
| English and Roman Urdu via `--lang` | `catalog` in `main.go`, and the language menu on the page. The mask text does not change with language. |
| Notice a consistent public checksum and keep format-only by default | `pattern/check.go`. Luhn, sum mod 10, sum mod 36. `--check=apply` is opt-in. |
| Do not forge secret signatures or HMACs | There is no HMAC path. The report says secret signatures are not guessed. |
| No network requests | The Go module imports no `net` client. The page sets `connect-src 'none'` and the parity test rejects `fetch(`, XHR, WebSocket, and `http://` / `https://`. |
| Tests for the listed shapes, generation, uniqueness, exclude, and overflow | `pattern/infer_test.go`, `pattern/parity_test.go`, `main_test.go`. |
| Root docs: README, REQUIREMENTS, ARCHITECTURE, ROADMAP, MIT LICENSE, AGENT-HANDOFF | These files. |
| Do not change GitHub Pages settings | No Pages config, workflow, or root `index.html` was added. |

## Out of scope on purpose

Making a code that a third-party draw will accept. Guessing a key. Calling the user's backend. Non-ASCII alphabets. See ROADMAP.md for later work that stays inside those limits.
