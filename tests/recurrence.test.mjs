import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { occurrencesBetween, nextOnOrAfter, normalizeRule, occursOn, previousOccurrence } from "../assets/recurrence.js";

function rule(input) {
  const normalized = normalizeRule(input);
  assert.ok(normalized);
  return normalized;
}

test("a 31st clamps to the last day and does not drift", () => {
  const monthly = rule({ kind: "monthly", interval: 1, mode: "day", byMonthDay: 31, policy: "clamp" });
  assert.deepEqual(
    occurrencesBetween(monthly, "2026-01-31", "2026-01-31", "2026-06-30"),
    ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31", "2026-06-30"],
  );
});

test("a 31st can skip months that are too short", () => {
  const monthly = rule({ kind: "monthly", interval: 1, mode: "day", byMonthDay: 31, policy: "skip" });
  assert.deepEqual(
    occurrencesBetween(monthly, "2026-01-31", "2026-01-31", "2026-07-31"),
    ["2026-01-31", "2026-03-31", "2026-05-31", "2026-07-31"],
  );
});

test("29 February clamps or skips across leap years", () => {
  const clamp = rule({ kind: "yearly", interval: 1, byMonth: 2, byMonthDay: 29, policy: "clamp" });
  assert.deepEqual(
    occurrencesBetween(clamp, "2028-02-29", "2028-02-29", "2032-02-29"),
    ["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"],
  );
  const skip = rule({ kind: "yearly", interval: 1, byMonth: 2, byMonthDay: 29, policy: "skip" });
  assert.deepEqual(
    occurrencesBetween(skip, "2028-02-29", "2028-02-29", "2032-02-29"),
    ["2028-02-29", "2032-02-29"],
  );
});

test("daily dates stay consecutive across the 2026 US daylight-saving days", () => {
  const daily = rule({ kind: "daily", interval: 1 });
  assert.deepEqual(
    occurrencesBetween(daily, "2026-03-07", "2026-03-07", "2026-03-10"),
    ["2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10"],
  );
  assert.deepEqual(
    occurrencesBetween(daily, "2026-10-31", "2026-10-31", "2026-11-02"),
    ["2026-10-31", "2026-11-01", "2026-11-02"],
  );
});

test("every 3 days crosses a month boundary", () => {
  const every = rule({ kind: "everyN", interval: 3 });
  assert.deepEqual(
    occurrencesBetween(every, "2026-01-30", "2026-01-30", "2026-02-08"),
    ["2026-01-30", "2026-02-02", "2026-02-05", "2026-02-08"],
  );
});

test("every 2 weeks keeps Monday and Wednesday in the anchor week only", () => {
  const weekly = rule({ kind: "weekly", interval: 2, byWeekday: [1, 3] });
  assert.deepEqual(
    occurrencesBetween(weekly, "2026-12-07", "2026-12-07", "2026-12-23"),
    ["2026-12-07", "2026-12-09", "2026-12-21", "2026-12-23"],
  );
});

test("nth weekday: second Tuesday, last Friday, and a missing fifth Monday", () => {
  const secondTuesday = rule({ kind: "monthly", mode: "nth", nth: 2, weekday: 2, interval: 1 });
  assert.equal(nextOnOrAfter(secondTuesday, "2026-03-01", "2026-03-01"), "2026-03-10");
  const lastFriday = rule({ kind: "monthly", mode: "nth", nth: -1, weekday: 5, interval: 1 });
  assert.equal(nextOnOrAfter(lastFriday, "2026-02-01", "2026-02-01"), "2026-02-27");
  const fifthMonday = rule({ kind: "monthly", mode: "nth", nth: 5, weekday: 1, interval: 1 });
  assert.equal(occursOn(fifthMonday, "2026-02-01", "2026-02-23"), false);
  assert.equal(nextOnOrAfter(fifthMonday, "2026-02-01", "2026-02-01"), "2026-03-30");
});

test("count and until stop the series", () => {
  const counted = rule({ kind: "daily", count: 3 });
  assert.deepEqual(occurrencesBetween(counted, "2026-01-01", "2026-01-01", "2026-01-10"), ["2026-01-01", "2026-01-02", "2026-01-03"]);
  assert.equal(nextOnOrAfter(counted, "2026-01-01", "2026-01-04"), null);
  const until = rule({ kind: "daily", until: "2026-01-03" });
  assert.equal(nextOnOrAfter(until, "2026-01-01", "2026-01-04"), null);
  assert.equal(previousOccurrence(counted, "2026-01-01", "2026-01-04"), "2026-01-03");
});

test("custom dates ignore order and stay inside the anchor", () => {
  const custom = rule({ kind: "custom", dates: ["2026-12-31", "2026-12-01", "2026-12-24", "not-a-date"] });
  assert.deepEqual(custom.dates, ["2026-12-01", "2026-12-24", "2026-12-31"]);
  assert.equal(nextOnOrAfter(custom, "2026-12-03", "2026-12-03"), "2026-12-24");
});

test("calendar results do not depend on America/New_York, Auckland, or UTC", () => {
  for (const TZ of ["America/New_York", "Pacific/Auckland", "UTC"]) {
    const result = spawnSync(process.execPath, ["tests/dst-local.mjs"], {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      env: { ...process.env, TZ },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, `${TZ}\n${result.stdout}\n${result.stderr}`);
  }
});
