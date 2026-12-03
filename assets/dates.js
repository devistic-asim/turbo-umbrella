/**
 * Calendar dates as "YYYY-MM-DD" keys.
 * Day arithmetic uses UTC calendar fields so a daylight-saving transition
 * cannot skip or repeat a date. "Today" on the device is a separate helper.
 */

export function parseDate(key) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  const d = Number(key.slice(8, 10));
  if (m < 1 || m > 12) return null;
  if (d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

export function formatDate(parts) {
  const m = String(parts.m).padStart(2, "0");
  const d = String(parts.d).padStart(2, "0");
  return `${parts.y}-${m}-${d}`;
}

export function compareParts(a, b) {
  if (a.y !== b.y) return a.y - b.y;
  if (a.m !== b.m) return a.m - b.m;
  return a.d - b.d;
}

export function addDays(parts, amount) {
  const shifted = new Date(Date.UTC(parts.y, parts.m - 1, parts.d + amount));
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
  };
}

export function addDaysKey(key, amount) {
  return formatDate(addDays(parseDate(key), amount));
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function daysBetween(a, b) {
  const start = Date.UTC(a.y, a.m - 1, a.d);
  const end = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((end - start) / 86400000);
}

export function daysBetweenKeys(a, b) {
  return daysBetween(parseDate(a), parseDate(b));
}

/** 0 Sunday … 6 Saturday, for the calendar date itself. */
export function weekday(parts) {
  return new Date(Date.UTC(parts.y, parts.m - 1, parts.d)).getUTCDay();
}

export function weekdayKey(key) {
  return weekday(parseDate(key));
}

export function monthsBetween(a, b) {
  return (b.y - a.y) * 12 + (b.m - a.m);
}

export function shiftMonth(parts, amount) {
  const index = parts.y * 12 + (parts.m - 1) + amount;
  const year = Math.floor(index / 12);
  const monthIndex = index - year * 12;
  return { y: year, m: monthIndex + 1, d: 1 };
}

/** Local calendar date of a Date object. This one does follow the device timezone. */
export function localDateKey(date = new Date()) {
  return formatDate({
    y: date.getFullYear(),
    m: date.getMonth() + 1,
    d: date.getDate(),
  });
}

export function localDateTime(dateKey, hhmm) {
  const parts = parseDate(dateKey);
  const [hour, minute] = hhmm.split(":").map(Number);
  return new Date(parts.y, parts.m - 1, parts.d, hour, minute, 0, 0);
}

export function isTimeKey(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}
