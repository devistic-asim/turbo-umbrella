import assert from "node:assert/strict";
import test from "node:test";
import {
  createItem,
  defaultSettings,
  emptyPayload,
  mergePayloads,
  restoreHistory,
  reusedItemNames,
  searchItems,
  trashItem,
  updateItem,
} from "../shared/vault.js";

test("edits keep the previous item and a no-op does not", () => {
  const payload = emptyPayload();
  const item = createItem({ type: "login", name: "Mail", fields: { username: "a", password: "one" } });
  payload.items.push(item);
  const same = updateItem(payload, item.id, { name: "Mail", fields: { username: "a", password: "one" } });
  assert.equal(same.history.length, 0);
  const next = updateItem(payload, item.id, { fields: { username: "a", password: "two" } });
  assert.equal(next.fields.password, "two");
  assert.equal(next.history[0].item.fields.password, "one");
  const restored = restoreHistory(payload, item.id, 0);
  assert.equal(restored.fields.password, "one");
  assert.equal(restored.history[0].item.fields.password, "two");
});

test("last writer wins and the older body is archived", () => {
  const local = emptyPayload();
  const remote = emptyPayload();
  local.items.push(createItem({ id: "1", name: "Local", updatedAt: "2024-08-01T00:00:00.000Z" }));
  remote.items.push(createItem({ id: "1", name: "Remote", updatedAt: "2024-01-01T00:00:00.000Z" }));
  remote.items.push(createItem({ id: "2", name: "Only remote", updatedAt: "2024-01-02T00:00:00.000Z" }));
  const merged = mergePayloads(local, remote);
  const item = merged.payload.items.find((entry) => entry.id === "1");
  assert.equal(item.name, "Local");
  assert.equal(item.history[0].item.name, "Remote");
  assert.ok(merged.payload.items.some((entry) => entry.id === "2"));
});

test("a newer tombstone beats an older edit, and a newer edit beats an older tombstone", () => {
  const live = emptyPayload();
  live.items.push(createItem({ id: "1", name: "Live", updatedAt: "2024-01-01T00:00:00.000Z" }));
  const deleted = emptyPayload();
  deleted.items.push(createItem({ id: "1", name: "Live", updatedAt: "2024-05-01T00:00:00.000Z", deletedAt: "2024-05-01T00:00:00.000Z" }));
  const merged = mergePayloads(live, deleted);
  assert.equal(merged.payload.items[0].deletedAt, "2024-05-01T00:00:00.000Z");
  assert.equal(merged.payload.items[0].history.some((entry) => entry.item.deletedAt == null), true);

  const revived = emptyPayload();
  revived.items.push(createItem({ id: "1", name: "Back", updatedAt: "2024-06-01T00:00:00.000Z", deletedAt: null }));
  const again = mergePayloads(merged.payload, revived);
  assert.equal(again.payload.items[0].name, "Back");
  assert.equal(again.payload.items[0].deletedAt, null);
});

test("search ignores secret fields and trash", () => {
  const payload = emptyPayload();
  const item = createItem({
    type: "login",
    name: "Git Host",
    tags: ["work"],
    fields: { username: "ada", password: "unique-secret-xyz", url: "https://git.example/login" },
  });
  payload.items.push(item);
  assert.equal(searchItems(payload, "ada").length, 1);
  assert.equal(searchItems(payload, "git.example").length, 1);
  assert.equal(searchItems(payload, "work").length, 1);
  assert.equal(searchItems(payload, "unique-secret-xyz").length, 0);
  trashItem(payload, item.id);
  assert.equal(searchItems(payload, "Git").length, 0);
  assert.equal(searchItems(payload, "Git", { trash: true }).length, 1);
});

test("reused passwords are reported by item name", () => {
  const items = [
    createItem({ id: "a", name: "One", fields: { password: "same-password" } }),
    createItem({ id: "b", name: "Two", fields: { password: "same-password" } }),
    createItem({ id: "c", name: "Three", fields: { password: "other-password" } }),
  ];
  assert.deepEqual(reusedItemNames(items, "same-password", "a"), ["Two"]);
  assert.deepEqual(reusedItemNames(items, "fresh-password", "a"), []);
});

test("breach check stays off unless the user opts in", () => {
  assert.equal(defaultSettings().breachCheck, false);
  assert.equal(defaultSettings().autoLockMinutes, 5);
});
