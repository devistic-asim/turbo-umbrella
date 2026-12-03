# Agent handoff

Pattern Gen lives on the branch `pattern-gen`, cut from `main`. Do not commit to `main`. Do not push, rebase, or edit `jobs-finder`, `agent-setup`, `browser-bridge-plan`, `gemini-operator`, or any other branch. Do not change GitHub Pages settings. A pull request that compares this branch with `main` is for reading only and must not be merged; `main` is an index of branches, not this tool.

## Run

```bash
go test ./...
go build -o pattern-gen .
./pattern-gen --sample 'anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything' --part 8DMAZ4HJ60KJC02QC7NX --count 5
```

`go test ./...` runs the Go tests and `node web/parity.test.mjs`. Node 22 or newer is required for the parity script because it uses the built-in `crypto` and `WebSocket`-free `vm` runner. The page itself has no build step: open `web/index.html`.

## Where the rules live

- Inference, masks, and notes: `pattern/infer.go`, `pattern/mask.go`, `pattern/classes.go`.
- Public checksums: `pattern/check.go`.
- `crypto/rand`, uniqueness, exclude, overflow: `pattern/generate.go`.
- CLI, English, and Roman Urdu: `main.go`.
- The browser copy of the same rules: the script `pattern-gen-core` in `web/index.html`.
- The shared expected output: `testdata/vectors.json`.

Thresholds that must stay identical in Go and JavaScript:

- Crockford: at least 5 samples and 40 alphanumeric characters, no I/L/O/U, a digit, and a letter outside A–F.
- A literal column: at least 3 samples.
- Digit-versus-letter columns: at least 5 samples, and only on a base36 or base62 block.
- RFC 4648 without a second sample: block length at least 8.
- Digit-less hex: block length at least 8.
- Enumeration cap: 2,000,000 strings. The page also refuses counts above 1,000,000.

If you change a rule, update both implementations, then:

```bash
UPDATE_VECTORS=1 go test ./pattern -run TestWriteVectors
go test ./...
```

Read the new `testdata/vectors.json` before trusting it. `TestWriteVectors` is skipped unless `UPDATE_VECTORS=1`.

## Invariants

- Default generation is format-only. `--check=apply` may fill Luhn, sum mod 10, or sum mod 36. Do not add HMAC or signature recovery.
- Do not add a network import or a `fetch` / XHR / WebSocket call. The parity test fails if `web/index.html` contains those tokens or drops `connect-src 'none'`.
- Do not fall back to `math/rand` or `Math.random`.
- Samples that still match the mask are excluded from the output.
- The query string and the rest of the template are copied, not rewritten.
- Masks are identical in English and Roman Urdu. Only the surrounding sentences change.

## Layout

```text
main.go              CLI
main_test.go         flag mode, interactive mode, exclude, overflow
pattern/             library and tests
testdata/vectors.json
web/index.html       offline page
web/parity.test.mjs  compares the page to the vectors
docs/*.png           page screenshots used by the README
```

`go.mod` is `github.com/devistic-asim/turbo-umbrella` and has no dependencies.
