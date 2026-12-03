import assert from "node:assert/strict";
import test from "node:test";
import {
  createItem,
  duplicateKey,
  emptyLibrary,
  importItems,
  mergeLibraries,
  mergeSavedDuplicate,
  normalizeUrl,
  saveItem,
  UrlError,
} from "../js/model.js";
import { parseNetscape } from "../js/parsers.js";

const when = "2024-01-01T00:00:00.000Z";

test("normalizes hosts and treats slash and query order as the same link", () => {
  assert.equal(normalizeUrl("HTTPS://Example.COM/a/"), "https://example.com/a/");
  assert.equal(duplicateKey("HTTPS://Example.COM/a/"), duplicateKey("https://example.com/a"));
  assert.equal(duplicateKey("https://ex.com/?b=1&a=2"), duplicateKey("https://ex.com/?a=2&b=1"));
  assert.notEqual(duplicateKey("https://ex.com/a#one"), duplicateKey("https://ex.com/a#two"));
  assert.throws(() => normalizeUrl("javascript:alert(1)"), UrlError);
  assert.throws(() => normalizeUrl("https://user:secret@example.com"), /password/);
});

test("saving the same link asks to merge, and merge keeps both texts", () => {
  const first = createItem({
    url: "https://example.com/path/",
    name: "Short",
    description: "Hello",
    tags: ["a"],
    createdAt: when,
    updatedAt: when,
  });
  const saved = saveItem(emptyLibrary(), first, { timestamp: when });
  const second = createItem({
    url: "https://example.com/path",
    name: "A longer name",
    description: "There",
    tags: ["b"],
    favourite: true,
    createdAt: "2024-03-01T00:00:00.000Z",
    updatedAt: "2024-03-01T00:00:00.000Z",
  });
  const duplicate = saveItem(saved.library, second, { timestamp: "2024-04-01T00:00:00.000Z" });
  assert.equal(duplicate.status, "duplicate");
  const merged = mergeSavedDuplicate(saved.library, duplicate.duplicate, duplicate.item, "2024-04-01T00:00:00.000Z");
  const live = merged.items.filter((item) => !item.deletedAt);
  assert.equal(live.length, 1);
  assert.equal(live[0].name, "A longer name");
  assert.equal(live[0].favourite, true);
  assert.deepEqual(live[0].tags, ["a", "b"]);
  assert.match(live[0].description, /Hello/);
  assert.match(live[0].description, /There/);
  assert.ok(merged.conflicts.some((conflict) => conflict.snapshot.name === "Short"));
});

test("keep both is explicit and a repeated identical import does not multiply rows", () => {
  const html = `<DL><p><DT><A HREF="https://example.com/only" ADD_DATE="1700000000">Only</A><DD>Same note</DL>`;
  const first = importItems(emptyLibrary(), parseNetscape(html).items, "2024-01-01T00:00:00.000Z");
  assert.equal(first.added, 1);
  const second = importItems(first.library, parseNetscape(html).items, "2024-06-01T00:00:00.000Z");
  assert.equal(second.added, 0);
  assert.equal(second.merged, 0);
  assert.equal(second.library.items.filter((item) => !item.deletedAt).length, 1);
  assert.equal(second.library.items[0].updatedAt, first.library.items[0].updatedAt);
});

test("last writer wins and the older copy is kept", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const older = createItem({
    id,
    url: "https://example.com/item",
    name: "Old",
    description: "first note",
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: "2020-01-01T00:00:00.000Z",
  });
  const newer = createItem({
    id,
    url: "https://example.com/item",
    name: "New",
    description: "second note",
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
  });
  const merged = mergeLibraries({ items: [older], conflicts: [] }, { items: [newer], conflicts: [] });
  assert.equal(merged.items.length, 1);
  assert.equal(merged.items[0].name, "New");
  assert.equal(merged.conflicts.length, 1);
  assert.equal(merged.conflicts[0].snapshot.name, "Old");
  assert.equal(merged.conflicts[0].snapshot.description, "first note");
});

test("equal timestamps still keep the copy that did not become live", () => {
  const id = "22222222-2222-4222-8222-222222222222";
  const alpha = createItem({
    id,
    url: "https://example.com/tie",
    name: "Alpha",
    createdAt: when,
    updatedAt: when,
  });
  const beta = createItem({
    id,
    url: "https://example.com/tie",
    name: "Beta",
    createdAt: when,
    updatedAt: when,
  });
  const merged = mergeLibraries({ items: [alpha], conflicts: [] }, { items: [beta], conflicts: [] });
  const names = new Set([merged.items[0].name, merged.conflicts[0].snapshot.name]);
  assert.deepEqual(names, new Set(["Alpha", "Beta"]));
});

test("a newer edit beats a delete, and the delete is kept aside", () => {
  const id = "33333333-3333-4333-8333-333333333333";
  const base = {
    id,
    url: "https://example.com/keep",
    name: "Kept",
    createdAt: "2020-01-01T00:00:00.000Z",
  };
  const deleted = createItem({ ...base, deletedAt: "2024-01-01T00:00:00.000Z", updatedAt: "2024-01-01T00:00:00.000Z" });
  const edited = createItem({ ...base, name: "Edited", updatedAt: "2024-06-01T00:00:00.000Z" });
  const merged = mergeLibraries({ items: [deleted], conflicts: [] }, { items: [edited], conflicts: [] });
  assert.equal(merged.items[0].name, "Edited");
  assert.equal(merged.items[0].deletedAt, null);
  assert.equal(merged.conflicts[0].snapshot.deletedAt, "2024-01-01T00:00:00.000Z");
});

test("a newer delete wins and the previous bookmark is kept aside", () => {
  const id = "44444444-4444-4444-8444-444444444444";
  const base = {
    id,
    url: "https://example.com/gone",
    name: "Gone",
    createdAt: "2020-01-01T00:00:00.000Z",
  };
  const live = createItem({ ...base, updatedAt: "2024-01-01T00:00:00.000Z" });
  const deleted = createItem({ ...base, deletedAt: "2024-06-01T00:00:00.000Z", updatedAt: "2024-06-01T00:00:00.000Z" });
  const merged = mergeLibraries({ items: [live], conflicts: [] }, { items: [deleted], conflicts: [] });
  assert.equal(merged.items[0].deletedAt, "2024-06-01T00:00:00.000Z");
  assert.equal(merged.conflicts[0].snapshot.deletedAt, null);
  assert.equal(merged.conflicts[0].snapshot.name, "Gone");
});
