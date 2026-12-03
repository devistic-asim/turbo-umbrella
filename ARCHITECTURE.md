# Architecture

Pattern Gen is a library (`pattern`) and two front ends that call it the same way: the `pattern-gen` binary (`main.go`) and `web/index.html`. The page does not import the Go package. It carries a second copy of the inference rules. `testdata/vectors.json` is the contract between them.

```mermaid
flowchart TD
  samples["Samples and an optional part"] --> locate["Find the varying piece"]
  locate --> split["Split letters and digits from separators"]
  split --> shape{"Same separator skeleton?"}
  shape -->|no| errShape["sample-shape error"]
  shape -->|yes| classify["Classify each block"]
  classify --> notes["Notes: UUID, repeats, length range, columns, I L O U, public checksum"]
  notes --> review["Plain words, mask, symbol, reading"]
  review --> edit{"Mask edited?"}
  edit --> parse["Parse the mask"]
  parse --> room{"Requested count fits the remaining space?"}
  room -->|no| errSpace["Exit 2, space error"]
  room -->|yes| rng["crypto/rand, unique in this run"]
  rng --> check{"--check=apply and a public checksum was seen?"}
  check -->|yes| digit["Replace the last character with Luhn, sum mod 10, or sum mod 36"]
  check -->|no| emit["Leave every character inside the mask"]
  digit --> wrap["Bare code, or prefix + code + suffix"]
  emit --> wrap
```

## Locate the piece

If `--part` is set, it must occur once in the first sample. The text before it is the prefix and the text after it is the suffix. Later samples may be bare codes or full strings with that same prefix and suffix.

If `--part` is empty:

- A string with no `/`, `?`, `#`, `&`, or `://` is the code, dashes included. That is how a UUID stays whole.
- Otherwise the path is taken (scheme and host removed, query and fragment removed) and the longest letter-or-digit run in that path is the code. Ties use the last run.
- A string such as `AB12/CD34/EF56`, with equal blocks and one repeated separator and no query, is kept whole.

The user's URL `anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything` yields the 20-character code. The prefix is `anything/myproject_details/` and the suffix is `?anything&anything`.

## Classify a block

Non-letters are separators and stay literal (`-`, `/`, `_`, and so on). Each maximal run of ASCII letters and digits is a block. Every sample must share that skeleton. Block lengths may differ.

The union of the characters in a block picks the smallest fitting alphabet, in this order:

1. Digits only: `[0-9]`.
2. Hexadecimal, if the characters fit in `0-9` and `A-F` / `a-f` and a hex letter is present. A digit is enough evidence. With no digit, the block must be at least 8 characters (`deadbeef`, `DEADBEEF`) or there must be two samples of length at least 4. A UUID shaped `8-4-4-4-12` forces every block to the hex alphabet of the whole code, including a block that happens to be only digits.
3. RFC 4648 base32 (`A-Z` and `2-7`, or the lowercase twin) when a `2-7` digit is present, `0`, `1`, `8`, and `9` are absent, and either there are two samples or the block length is at least 8.
4. Letters only: `[A-Z]`, `[a-z]`, or `[A-Za-z]`.
5. Crockford base32 when all of the following hold: at least 5 samples, at least 40 alphanumeric characters across the code, no `I` `L` `O` `U` (in the case being used), a digit, and a letter outside `A-F`. The mask is `[0-9A-HJKMNP-TV-Z]` or the lowercase form.
6. Otherwise `[A-Z0-9]`, `[a-z0-9]`, or `[A-Za-z0-9]`.

Those cutoffs are named constants in `pattern/classes.go` and again at the top of the script in `web/index.html`. Change them in both places, then refresh the vectors (see AGENT-HANDOFF.md).

## Columns, repeats, and length

When every sample has the same block length:

- With 3 or more samples, a column that is the same character in every sample becomes that literal. Two samples are not enough, because a shared character is still likely by chance.
- With 5 or more samples, a base36 or base62 block that has at least one pure digit column and one pure letter column is split. The mask `[0-9][A-Z]{5}` comes from that rule. Crockford and hex are not split this way, because splitting them would widen the alphabet.
- Adjacent columns of the same class collapse, so twenty base36 positions become `[A-Z0-9]{20}`.

If the lengths differ, the mask uses a range, such as `[A-Z0-9]{4,8}`.

Repeated identical blocks with the same separator add a note. The UUID shape adds its own note and does not claim to be a repeated block, because the group lengths differ.

The plain sentence describes the atoms. The symbol line is one mark per output character (`A` for each base36 position, `D` for a digit, `-` for a hyphen). The reading line is only the first sample, character by character, so a person can see that this particular code mixed digits and letters even though the generator may put either in any position.

## Checksums

`detectChecks` runs only when there are at least three samples, all the same length, and at least two characters. It reports a Luhn check, a last digit equal to the sum of the preceding digits modulo 10, or a last character equal to the sum of the preceding base36 values modulo 36, and only when every sample agrees. The default generator ignores that and draws the last character from the mask. `--check=apply` replaces the last character after the draw. The space check then divides by the last alphabet, because many bodies share one check character.

There is no code path that searches for a key, an HMAC, or a truncated signature.

## Generation

`OutputSpace` is the product, over atoms, of the number of strings each atom can produce. Variable-length classes weight each length by `alphabetSize^length`, so a draw is uniform over the whole space.

If that number is at most 2,000,000 and no checksum is being applied, the program lists every string, removes excluded ones, and takes a cryptographic partial shuffle. That is how `[0-9]{2}` can return every remaining value with no duplicates. Larger spaces use rejection sampling from `crypto/rand`, with modulo bias removed. A request larger than the space left after samples and `--exclude` exits 2. A request for more than half of a space above the enumeration cap is refused rather than listed.

Samples that still match the mask are treated as already issued. Exclude lines that match a bare code, or the same prefix and suffix, are removed too. Other lines are ignored and counted.

The binary streams through a buffered writer. The page uses the same rules and stops at one million codes so a tab is not asked to hold an unbounded string. Both refuse to fall back to a non-cryptographic RNG.

## Front ends

`main.go` parses flags, picks English or Roman Urdu, prints the report to standard error (or to the terminal in interactive mode), and writes codes to standard output or `--out`. Interactive mode runs only when standard input is a terminal and `--count` was not set.

`web/index.html` is one file. The script exports `globalThis.PatternGen` for the parity test and, in a browser, binds the form. `web/parity.test.mjs` evaluates that script with Node's `vm` module and compares it to the vectors.
