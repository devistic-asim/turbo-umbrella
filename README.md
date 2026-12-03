# Pattern Gen

This branch is the lucky-draw code tool. It reads codes you already issued and prints new strings in the same shape. The repository default branch only points at other work; it is not this tool.

The new strings are random. They are **not** automatically valid. Your own server and database are the source of truth: store every code you issue, and check it again when someone redeems it. Pattern Gen never calls the network, and it does not try to recover a secret signature or an HMAC.

## Why Go, plus one HTML file

Go builds a single static binary with no runtime and no third-party modules. `crypto/rand` is in the standard library, and the same source cross-compiles for Windows, macOS, and Linux. People who do not want a terminal can open `web/index.html`. That file is vanilla JavaScript, works offline, and does not load a CDN. The page and the binary share `testdata/vectors.json`, and `go test ./...` fails if their masks diverge.

## Quick start

From this folder, with [Go 1.22](https://go.dev/dl/) or newer:

```bash
go build -o pattern-gen .
./pattern-gen \
  --sample 'anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything' \
  --part '8DMAZ4HJ60KJC02QC7NX' \
  --count 5
```

Windows, in `cmd`, from this folder:

```bat
go build -o pattern-gen.exe .
pattern-gen.exe --sample "anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything" --part 8DMAZ4HJ60KJC02QC7NX --count 5
```

macOS is the same as Linux (`go build -o pattern-gen .` then `./pattern-gen ...`).

The pattern report is written to standard error. The codes are written to standard output, so a script can pipe them. Add `--out codes.txt` to write a file, `--csv` for a header row, and `--bare` to drop the surrounding URL.

### What that command printed

Standard error:

```text
Plain: 20 uppercase letters or digits (A-Z, 0-9).
Mask: [A-Z0-9]{20}
Symbol: A A A A A A A A A A A A A A A A A A A A
Reading: D L L L L D L L D D L L L D D L L D L L
Notes:
- Letters I, L, O, and U do not appear in these samples. There are not enough samples to exclude them, so those letters stay allowed where the mask allows letters.
No simple checksum detected (Luhn, digit sum, or base36 sum). Secret signatures and HMACs are not guessed.
Template: anything/myproject_details/{code}?anything&anything
Samples you typed are kept out of the new list.
```

Standard output (a later run will differ, because the generator uses `crypto/rand`):

```text
anything/myproject_details/IQ4DFI4C420T1DUG56O6?anything&anything
anything/myproject_details/MBMFN9PRPFU3W3CJ26O8?anything&anything
anything/myproject_details/JS6K7TW659E7GIPETVBT?anything&anything
anything/myproject_details/P4FF0WZIEAHSWB4DM8MJ?anything&anything
anything/myproject_details/Z329FCJQ3ZMVPF07ITSK?anything&anything
```

The query string `?anything&anything` is copied unchanged. The original code is not issued again.

Roman Urdu prompts and the same mask:

```bat
pattern-gen.exe --lang ur --sample "anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything" --part 8DMAZ4HJ60KJC02QC7NX --count 2 --bare
```

```text
Alfaaz: 20 bare harf ya digits (A-Z, 0-9).
Mask: [A-Z0-9]{20}
Nishaan: A A A A A A A A A A A A A A A A A A A A
Padhai: D L L L L D L L D D L L L D D L L D L L
```

`--lang` accepts `en` or `ur` (also `roman-urdu`).

## Interactive use

With no `--count`, on a terminal:

```bash
./pattern-gen
./pattern-gen --lang ur
```

It asks for a sample, shows the pattern, asks which part should change (Enter keeps the detected piece), lets you replace the mask, then asks how many codes.

## Web page

Open `web/index.html` in a browser. No server and no install. Use **Use the example**, review the mask, then **Generate**. The language menu switches the page to Roman Urdu. A run in Chrome produced the same mask, `[A-Z0-9]{20}`, and five new URLs whose query string was unchanged.

![Pattern Gen after inferring the sample URL and writing five codes](docs/web-ui.png)

![The same page in Roman Urdu on a narrow screen](docs/web-ui-mobile.png)

The page stops at one million codes. Use the binary above that.

## Cross-compiling

From any machine with Go:

```bash
GOOS=windows GOARCH=amd64 go build -o pattern-gen.exe .
GOOS=darwin GOARCH=amd64 go build -o pattern-gen-mac-amd64 .
GOOS=darwin GOARCH=arm64 go build -o pattern-gen-mac-arm64 .
GOOS=linux GOARCH=amd64 go build -o pattern-gen-linux .
```

Those commands were run here. The binaries are not committed.

## More than one sample

Five codes tighten the alphabet. These five never use I, L, O, or U, and they do use digits and letters outside A–F, so the mask becomes Crockford base32:

```bash
./pattern-gen \
  --sample Q1M2Z3K8 --sample 1Q2N3P4R --sample 8M2T3W4X \
  --sample 2Y3Q4Z50 --sample K3R4N5P9 --count 10 --bare
```

Mask: `[0-9A-HJKMNP-TV-Z]{8}`.

One code is not enough to drop I, L, O, and U. The sample above stays `[A-Z0-9]{20}`, and the note says those letters are still allowed.

Other shapes covered by the tests:

| Samples | Mask |
| --- | --- |
| `550e8400-e29b-41d4-a716-446655440000` | `[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}` |
| `deadbeef` | `[0-9a-f]{8}` |
| `DEADBEEF` | `[0-9A-F]{8}` |
| `GEZDGNBVGY3TQOJQ` | `[A-Z2-7]{16}` |
| `QM7K-2N4P-ZX91` | `[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}` |
| `aB3dEf9G` | `[A-Za-z0-9]{8}` |
| `004821` | `[0-9]{6}` |

## Already issued codes, and large batches

```bash
./pattern-gen --sample 8DMAZ4HJ60KJC02QC7NX --count 1000 \
  --exclude issued.txt --out codes.csv --csv --bare
```

`issued.txt` is one code per line. Lines that do not match the mask are skipped and counted. Matching lines, and the samples themselves, are not issued again. If the request is larger than the remaining space, the program exits 2. Example: `--sample 00 --count 101` reports that `[0-9]{2}` has 100 values.

One million 20-character codes (`--bare --quiet --out`) finished in about 0.55 seconds on this machine. `wc -l` and `sort -u | wc -l` both returned 1000000.

## Flags

| Flag | Meaning |
| --- | --- |
| `--sample` | Sample string or URL. Repeat for more samples. |
| `--samples` | File of extra samples, one per line. |
| `--part` | The piece that changes. If omitted, a code-like piece is chosen. |
| `--count`, `--n` | How many new codes. |
| `--mask` | Use this mask instead of the inferred one. |
| `--exclude` | Already-issued codes, one per line. |
| `--out` | Write codes to a file. |
| `--csv` | CSV. Columns are `code`, or `code,full` when the URL is kept. |
| `--bare` | Print only the new code. |
| `--lang` | `en` or `ur`. |
| `--check format` | Default. Keep the shape only. |
| `--check apply` | Fill a detected public checksum. |
| `--check-alg` | `luhn`, `sum-mod-10`, or `sum-mod-36` when more than one matches. |
| `--quiet` | Codes only. |

Exit status: `0` written, `1` the request could not be completed, `2` the quantity does not fit.

## Check characters

With three or more samples of the same length, the tool looks for a Luhn digit, a trailing digit equal to the sum of the earlier digits modulo 10, or a trailing base36 check. It says so, and it still generates format-only codes unless you pass `--check=apply`. That option only fills those three public checks. It does not make a code valid in your draw, and it will not invent an HMAC.

## Symbol line

| Mark | Meaning |
| --- | --- |
| `D` | digit `0-9` |
| `L` / `l` | `A-Z` / `a-z` |
| `H` / `h` / `X` | hex upper, hex lower, mixed hex |
| `A` / `a` | `A-Z0-9` / `a-z0-9` |
| `W` | `A-Z`, `a-z`, and `0-9` |
| `C` / `c` | Crockford base32 |
| `R` / `r` | RFC 4648 base32 |
| other | that literal character |

`Reading` is the first sample, one character at a time (`D`, `L`, `l`, or the mark itself). `Symbol` is the mask that will be generated. For the example they differ on purpose: one code mixes digits and letters, and the generator is allowed to put either in every position.

## Tests

```bash
go test ./...
```

On this machine:

```text
ok  	github.com/devistic-asim/turbo-umbrella	0.003s
ok  	github.com/devistic-asim/turbo-umbrella/pattern	0.081s
```

The pattern package also runs `node web/parity.test.mjs`, which checks all 28 shared vectors plus generation, the exclude file, the overflow error, and a Luhn apply run. Node 22 is required for that parity check. The Go tests themselves need only Go.

## What this does not do

- It does not contact a network.
- It does not decide that a code is redeemable. Your database does.
- It does not search for secret signatures or HMACs.
- It only accepts ASCII in the varying piece.
- A single sample cannot prove that I, L, O, and U are banned. That needs 5 samples and at least 40 letters or digits, plus a letter outside A–F.
- RFC 4648 is inferred when a `2-7` digit is present and `0`, `1`, `8`, and `9` are absent, and the block is at least 8 characters (or you gave two samples). A base32 string made only of letters looks like `A-Z`.
- `DEADBEEF` is hex. `ABCDEFGH` is `A-Z`, because G and H are outside hexadecimal.
- A repeated character becomes fixed only when at least 3 samples agree. Digit-versus-letter columns are split only with at least 5 samples, and only for a base36 or base62 block.
- The page caps a run at one million codes. The binary is the tool for larger files.
- Patterns whose space is above 2,000,000 are sampled, not listed. Asking for more than half of such a space is refused.

Recommend long random codes, one use each, and a server check on redemption.
