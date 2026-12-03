import assert from 'node:assert/strict';
import test from 'node:test';
import { bytesToBase64 } from '../js/base64.js';
import { parseDataUriOrBase64, toDataUri, useSnippets } from '../js/data-uri.js';

test('data URI round trip', () => {
  const bytes = Uint8Array.from([0, 1, 2, 250, 255]);
  const uri = toDataUri('image/png', bytes);
  const parsed = parseDataUriOrBase64(`  ${uri.slice(0, 20)}\n${uri.slice(20)}  `);
  assert.equal(parsed.mime, 'image/png');
  assert.equal(parsed.base64, true);
  assert.deepEqual(parsed.bytes, bytes);
});

test('raw base64 and percent-encoded data URIs parse', () => {
  const bytes = Uint8Array.from([137, 80, 78, 71]);
  const raw = parseDataUriOrBase64(bytesToBase64(bytes));
  assert.equal(raw.mime, '');
  assert.deepEqual(raw.bytes, bytes);
  const text = parseDataUriOrBase64('data:text/plain,hello%20pictures');
  assert.equal(text.mime, 'text/plain');
  assert.equal(new TextDecoder().decode(text.bytes), 'hello pictures');
});

test('data URI parser rejects broken input', () => {
  assert.throws(() => parseDataUriOrBase64(''), /EMPTY/);
  assert.throws(() => parseDataUriOrBase64('data:image/png'), /BAD_DATA_URI/);
  assert.throws(() => parseDataUriOrBase64('data:image/png;base64,@@@@'), /BAD_BASE64/);
  assert.throws(() => parseDataUriOrBase64('not base64 !!!'), /BAD_BASE64/);
});

test('use snippets escape the name and carry the data URI', () => {
  const snippets = useSnippets('"><script>', 'image/webp', 'YQ==');
  assert.equal(snippets.raw, 'YQ==');
  assert.match(snippets.dataUri, /^data:image\/webp;base64,YQ==$/);
  assert.match(snippets.html, /^<img alt="&quot;&gt;&lt;script&gt;" src="data:image\/webp;base64,YQ==">$/);
  assert.doesNotMatch(snippets.html, /<script>/);
  assert.equal(snippets.markdown, '![\"><script>](data:image/webp;base64,YQ==)');
  assert.match(snippets.css, /^background-image: url\("data:image\/webp;base64,YQ=="\);$/);
});
