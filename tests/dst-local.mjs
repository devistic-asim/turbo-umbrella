/**
 * Run under an explicit TZ. Proves calendar steps survive a daylight-saving fall-back,
 * where adding 24 hours can stay on the same local date.
 */
import assert from "node:assert/strict";
import { addDaysKey } from "../assets/dates.js";
import { occurrencesBetween, normalizeRule } from "../assets/recurrence.js";
import { localDateKey } from "../assets/dates.js";

function fallbackDay(year) {
  for (let month = 0; month < 12; month += 1) {
    for (let day = 1; day <= 28; day += 1) {
      const start = new Date(year, month, day, 0, 30, 0, 0);
      const plus = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      if (start.getFullYear() === plus.getFullYear() && start.getMonth() === plus.getMonth() && start.getDate() === plus.getDate()) {
        return { y: start.getFullYear(), m: start.getMonth() + 1, d: start.getDate() };
      }
    }
  }
  return null;
}

const daily = normalizeRule({ kind: "daily", interval: 1 });
assert.deepEqual(
  occurrencesBetween(daily, "2026-03-07", "2026-03-07", "2026-03-10"),
  ["2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10"],
);
assert.equal(addDaysKey("2026-11-01", 1), "2026-11-02");

const fallback = fallbackDay(2026);
if (process.env.TZ === "UTC") {
  assert.equal(fallback, null);
}
if (process.env.TZ === "America/New_York") {
  assert.ok(fallback, "New York should fall back in 2026");
  const key = `${fallback.y}-${String(fallback.m).padStart(2, "0")}-${String(fallback.d).padStart(2, "0")}`;
  const start = new Date(fallback.y, fallback.m - 1, fallback.d, 0, 30, 0, 0);
  const plus = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  assert.equal(plus.getDate(), start.getDate());
  assert.notEqual(addDaysKey(key, 1), key);

  const gap = new Date(2026, 2, 8, 2, 30, 0, 0);
  const before = new Date(2026, 2, 8, 1, 30, 0, 0);
  const after = new Date(2026, 2, 8, 3, 30, 0, 0);
  assert.equal(localDateKey(before), "2026-03-08");
  assert.equal(localDateKey(gap), "2026-03-08");
  assert.equal(localDateKey(after), "2026-03-08");
  assert.equal(after.getTime() - before.getTime(), 60 * 60 * 1000);
  assert.equal(localDateKey(new Date("2026-11-01T05:30:00Z")), "2026-11-01");
  assert.equal(localDateKey(new Date("2026-11-01T06:30:00Z")), "2026-11-01");
}

if (fallback) {
  const key = `${fallback.y}-${String(fallback.m).padStart(2, "0")}-${String(fallback.d).padStart(2, "0")}`;
  assert.notEqual(addDaysKey(key, 1), key);
}

console.log(`dst-local ok ${process.env.TZ}`);
