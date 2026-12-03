# Roadmap

Work that stays inside the current promise: same format, random values, no network, no secret signatures.

## Near

- Show the observed characters of each column when several samples are given, next to the mask, so a reviewer can see why a column became a digit or a literal.
- Accept a CSV of old codes and a column name, instead of only one code per line.
- Verhoeff and Damm check digits, still off unless the user asks, and still described as public checks rather than proof of validity.
- A `--dry-run` that prints the mask and the space size and writes nothing.

## Later

- A small Windows installer that is still the same static binary, plus a shortcut that opens `web/index.html`.
- Streaming the exclude file for sets larger than memory, if a draw outgrows the in-memory set.
- More separator alphabets that are still ASCII, such as Crockford's extra symbols, only when the samples actually use them.

## Not planned

- Recovering or forging an HMAC, a signature, or any other secret.
- Calling the draw server, a browser, or any other host.
- Marking a generated code as redeemable. The operator's database remains the record of what was issued.
