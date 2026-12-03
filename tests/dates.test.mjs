import assert from "node:assert/strict";
import test from "node:test";
import { addDaysKey, daysBetweenKeys, daysInMonth, parseDate, weekdayKey } from "../assets/dates.js";

function oracleWeekday(year, month, day) {
  const table = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  let y = year;
  if (month < 3) y -= 1;
  return (y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) + table[month - 1] + day) % 7;
}

function oracleNext(year, month, day) {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const lengths = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < lengths[month]) return [year, month, day + 1];
  if (month < 12) return [year, month + 1, 1];
  return [year + 1, 1, 1];
}

function key(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

test("weekday and next-day match an independent calendar", () => {
  for (const year of [2024, 2026, 2028, 2100]) {
    for (let month = 1; month <= 12; month += 1) {
      for (let day = 1; day <= daysInMonth(year, month); day += 1) {
        const current = key(year, month, day);
        assert.equal(weekdayKey(current), oracleWeekday(year, month, day), current);
        const [ny, nm, nd] = oracleNext(year, month, day);
        assert.equal(addDaysKey(current, 1), key(ny, nm, nd), current);
      }
    }
  }
});

test("February length follows leap years, including a century exception", () => {
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2026, 2), 28);
  assert.equal(daysInMonth(2028, 2), 29);
  assert.equal(daysInMonth(1900, 2), 28);
  assert.equal(daysInMonth(2000, 2), 29);
  assert.equal(daysBetweenKeys("2024-02-28", "2024-03-01"), 2);
  assert.equal(daysBetweenKeys("2026-02-28", "2026-03-01"), 1);
  assert.equal(parseDate("2026-02-29"), null);
  assert.ok(parseDate("2028-02-29"));
});

test("3 December 2026 is a Thursday", () => {
  assert.equal(weekdayKey("2026-12-03"), 4);
});
