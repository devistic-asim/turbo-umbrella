import assert from "node:assert/strict";
import test from "node:test";
import { createItem } from "../js/model.js";
import { extractPageMeta, parseCsv, parseNetscape, toCsv, toJson, toNetscape, toSharePage } from "../js/parsers.js";

const NETSCAPE = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file.
     It will be read and overwritten.
     DO NOT EDIT! -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1700000000">Reading</H3>
    <DL><p>
        <DT><A HREF="https://example.com/guides" ADD_DATE="1700000000" LAST_MODIFIED="1700001000" TAGS="guides,example" DATA-FAVOURITE="true">Example guide</A>
        <DD>A short description &amp; more.
        <DT><A HREF="javascript:alert(1)">Skip me</A>
        <DT><H3>Nested</H3>
        <DL><p>
            <DT><A HREF="https://example.com/nested" ADD_DATE="1700002000">Nested link</A>
        </DL><p>
    </DL><p>
</DL><p>
`;

test("netscape import keeps folders, notes, tags, and skips unsafe links", () => {
  const parsed = parseNetscape(NETSCAPE);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.skipped.length, 1);
  const guide = parsed.items[0];
  assert.equal(guide.name, "Example guide");
  assert.equal(guide.url, "https://example.com/guides");
  assert.equal(guide.folder, "Reading");
  assert.equal(guide.description, "A short description & more.");
  assert.deepEqual(guide.tags, ["guides", "example"]);
  assert.equal(guide.favourite, true);
  assert.equal(guide.createdAt, new Date(1700000000 * 1000).toISOString());
  assert.equal(parsed.items[1].folder, "Reading / Nested");
  assert.equal(parsed.items[1].name, "Nested link");
});

test("netscape export round-trips the visible fields", () => {
  const parsed = parseNetscape(NETSCAPE);
  const again = parseNetscape(toNetscape(parsed.items));
  assert.equal(again.items.length, 2);
  assert.equal(again.items[0].name, "Example guide");
  assert.equal(again.items[0].description, "A short description & more.");
  assert.equal(again.items[0].favourite, true);
  assert.deepEqual(again.items[0].tags, ["guides", "example"]);
  assert.equal(again.items[1].folder, "Reading / Nested");
  assert.equal(again.skipped.length, 0);
});

test("csv round-trips commas, quotes, and spreadsheet formulas", () => {
  const items = [
    createItem({
      name: 'Say "hi"',
      url: "https://example.com/a",
      description: "line one\nstill, one field",
      tags: ["red", "blue"],
      folder: "Box",
      favourite: true,
      createdAt: "2024-01-01T00:00:00.000Z",
      updatedAt: "2024-02-01T00:00:00.000Z",
    }),
    createItem({
      name: "=cmd",
      url: "https://example.com/b",
      description: "",
      createdAt: "2024-01-01T00:00:00.000Z",
      updatedAt: "2024-02-01T00:00:00.000Z",
    }),
  ];
  const csv = toCsv(items);
  assert.match(csv, /'=cmd/);
  const back = parseCsv(csv);
  assert.equal(back.skipped.length, 0);
  assert.equal(back.items[0].name, 'Say "hi"');
  assert.equal(back.items[0].description, "line one\nstill, one field");
  assert.deepEqual(back.items[0].tags, ["red", "blue"]);
  assert.equal(back.items[0].favourite, true);
  assert.equal(back.items[1].name, "=cmd");
});

test("csv rejects a file with no url column", () => {
  assert.throws(() => parseCsv("name,notes\nHello,world\n"), /url column/);
});

test("json export is the library document", () => {
  const item = createItem({ name: "One", url: "https://example.com", description: "Note" });
  const text = toJson({ format: "devistic-bookmarks", version: 1, items: [item], conflicts: [] });
  const data = JSON.parse(text);
  assert.equal(data.format, "devistic-bookmarks");
  assert.equal(data.items[0].url, "https://example.com/");
  assert.equal(data.items[0].description, "Note");
});

test("share page keeps a closing script tag inside the data", () => {
  const page = toSharePage([
    createItem({
      name: "Careful",
      url: "https://example.com/safe",
      description: "</script><script>alert(1)</script>",
    }),
  ], "Shared");
  assert.match(page, /\\u003c\/script>/);
  assert.equal(page.includes("<script>alert(1)"), false);
  assert.match(page, /Read-only list/);
});

test("page meta reads the title and the description", () => {
  const meta = extractPageMeta(`
    <html><head>
      <title>Hello &amp; co</title>
      <meta property="og:description" content="From Open Graph">
      <meta name="description" content="From the page">
    </head></html>
  `);
  assert.equal(meta.title, "Hello & co");
  assert.equal(meta.description, "From the page");
});
