/**
 * Repeating-date rules and the next occurrence.
 * The anchor is the first day the series is allowed to fire.
 * Month length and 29 February are resolved per month, so a 31st does not
 * drift after a short month.
 */

import {
  addDays,
  addDaysKey,
  compareParts,
  daysBetween,
  daysInMonth,
  formatDate,
  monthsBetween,
  parseDate,
  shiftMonth,
  weekday,
} from "./dates.js";

export const WEEKDAY_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_UR = ["Itwar", "Peer", "Mangal", "Budh", "Jumeraat", "Juma", "Sanichar"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const KINDS = new Set(["daily", "everyN", "weekly", "monthly", "yearly", "custom"]);

function clampInt(value, min, max, fallback) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function dateKeyOrNull(value) {
  return parseDate(value) ? value : null;
}

export function normalizeRule(input) {
  if (!input || typeof input !== "object" || !KINDS.has(input.kind)) return null;
  const rule = {
    kind: input.kind,
    interval: 1,
    policy: input.policy === "skip" ? "skip" : "clamp",
    byWeekday: [],
    mode: input.mode === "nth" ? "nth" : "day",
    byMonthDay: null,
    nth: null,
    weekday: null,
    byMonth: null,
    dates: [],
    until: dateKeyOrNull(input.until),
    count: input.count == null || input.count === "" ? null : clampInt(input.count, 1, 5000, 1),
  };

  if (rule.kind === "daily") rule.interval = 1;
  if (rule.kind === "everyN") rule.interval = clampInt(input.interval, 1, 3650, 2);
  if (rule.kind === "weekly") {
    rule.interval = clampInt(input.interval, 1, 520, 1);
    const days = [...new Set((input.byWeekday || []).map(Number).filter((day) => day >= 0 && day <= 6))].sort((a, b) => a - b);
    rule.byWeekday = days.length ? days : [1];
  }
  if (rule.kind === "monthly") {
    rule.interval = clampInt(input.interval, 1, 240, 1);
    if (rule.mode === "nth") {
      const nth = Number(input.nth);
      rule.nth = nth === -1 ? -1 : clampInt(nth, 1, 5, 1);
      rule.weekday = clampInt(input.weekday, 0, 6, 1);
    } else {
      rule.mode = "day";
      rule.byMonthDay = clampInt(input.byMonthDay, 1, 31, 1);
    }
  }
  if (rule.kind === "yearly") {
    rule.interval = clampInt(input.interval, 1, 200, 1);
    rule.byMonth = clampInt(input.byMonth, 1, 12, 1);
    rule.byMonthDay = clampInt(input.byMonthDay, 1, 31, 1);
  }
  if (rule.kind === "custom") {
    rule.dates = [...new Set((input.dates || []).filter((key) => parseDate(key)))].sort();
  }
  return rule;
}

function ordinal(n) {
  if (n === -1) return "last";
  const suffix = ["th", "st", "nd", "rd"];
  const mod100 = n % 100;
  return `${n}${suffix[(mod100 - 20) % 10] || suffix[mod100] || suffix[0]}`;
}

export function describeRule(rule, lang = "en") {
  if (!rule) return lang === "ur" ? "Ek dafa" : "Once";
  const ur = lang === "ur";
  const dayName = (index) => (ur ? WEEKDAY_UR : WEEKDAY_EN)[index];
  if (rule.kind === "daily" || (rule.kind === "everyN" && rule.interval === 1)) {
    return ur ? "Har roz" : "Every day";
  }
  if (rule.kind === "everyN") return ur ? `Har ${rule.interval} din` : `Every ${rule.interval} days`;
  if (rule.kind === "weekly") {
    const head = rule.interval === 1
      ? (ur ? "Har hafte" : "Every week")
      : (ur ? `Har ${rule.interval} hafte` : `Every ${rule.interval} weeks`);
    return `${head} · ${rule.byWeekday.map(dayName).join(", ")}`;
  }
  if (rule.kind === "monthly") {
    const head = rule.interval === 1
      ? (ur ? "Har mahine" : "Every month")
      : (ur ? `Har ${rule.interval} mahine` : `Every ${rule.interval} months`);
    if (rule.mode === "nth") {
      const which = rule.nth === -1 ? (ur ? "aakhri" : "last") : ordinal(rule.nth);
      return `${head} · ${which} ${dayName(rule.weekday)}`;
    }
    const short = rule.policy === "clamp" && rule.byMonthDay >= 29
      ? (ur ? " (ya aakhri din)" : " (or the last day)")
      : "";
    return ur
      ? `${head} · ${rule.byMonthDay} tareekh${short}`
      : `${head} · day ${rule.byMonthDay}${short}`;
  }
  if (rule.kind === "yearly") {
    const label = `${MONTHS[rule.byMonth - 1]} ${rule.byMonthDay}`;
    return rule.interval === 1
      ? (ur ? `Har saal · ${label}` : `Every year · ${label}`)
      : (ur ? `Har ${rule.interval} saal · ${label}` : `Every ${rule.interval} years · ${label}`);
  }
  if (rule.kind === "custom") {
    const count = rule.dates.length;
    return ur ? `${count} mukhtasar tareekhein` : `${count} chosen date${count === 1 ? "" : "s"}`;
  }
  return ur ? "Ek dafa" : "Once";
}

function nextMatch(rule, anchor, from) {
  if (rule.kind === "daily" || rule.kind === "everyN") return nextEveryNDays(anchor, rule.interval || 1, from);
  if (rule.kind === "weekly") return nextWeekly(rule, anchor, from);
  if (rule.kind === "monthly") return nextMonthly(rule, anchor, from);
  if (rule.kind === "yearly") return nextYearly(rule, anchor, from);
  if (rule.kind === "custom") return nextCustom(rule, anchor, from);
  return null;
}

function nextEveryNDays(anchor, interval, from) {
  if (compareParts(from, anchor) <= 0) return { ...anchor };
  const diff = daysBetween(anchor, from);
  const remainder = diff % interval;
  return addDays(from, remainder === 0 ? 0 : interval - remainder);
}

function weekIndex(parts) {
  // 1970-01-04 was a Sunday. The index is the Sunday-start week.
  const epochSunday = Date.UTC(1970, 0, 4);
  const day = Date.UTC(parts.y, parts.m - 1, parts.d);
  return Math.floor(Math.round((day - epochSunday) / 86400000) / 7);
}

function nextWeekly(rule, anchor, from) {
  const interval = rule.interval || 1;
  const anchorWeek = weekIndex(anchor);
  let cursor = compareParts(from, anchor) < 0 ? { ...anchor } : { ...from };
  const limit = interval * 7 + 14;
  for (let step = 0; step <= limit; step += 1) {
    if (compareParts(cursor, anchor) >= 0) {
      const weeks = weekIndex(cursor) - anchorWeek;
      if (weeks >= 0 && weeks % interval === 0 && rule.byWeekday.includes(weekday(cursor))) {
        return cursor;
      }
    }
    cursor = addDays(cursor, 1);
  }
  return null;
}

function dayInMonth(year, month, day, policy) {
  const length = daysInMonth(year, month);
  if (day <= length) return { y: year, m: month, d: day };
  if (policy === "skip") return null;
  return { y: year, m: month, d: length };
}

function nthWeekdayOfMonth(year, month, nth, weekdayIndex) {
  if (nth === -1) {
    const length = daysInMonth(year, month);
    const last = { y: year, m: month, d: length };
    const delta = (weekday(last) - weekdayIndex + 7) % 7;
    return addDays(last, -delta);
  }
  const first = { y: year, m: month, d: 1 };
  const delta = (weekdayIndex - weekday(first) + 7) % 7;
  const day = 1 + delta + (nth - 1) * 7;
  if (day > daysInMonth(year, month)) return null;
  return { y: year, m: month, d: day };
}

function nextMonthly(rule, anchor, from) {
  let cursor = compareParts(from, anchor) < 0 ? { y: anchor.y, m: anchor.m } : { y: from.y, m: from.m };
  for (let step = 0; step < 720; step += 1) {
    const months = monthsBetween(anchor, { y: cursor.y, m: cursor.m, d: 1 });
    if (months >= 0 && months % rule.interval === 0) {
      const occurrence = rule.mode === "nth"
        ? nthWeekdayOfMonth(cursor.y, cursor.m, rule.nth, rule.weekday)
        : dayInMonth(cursor.y, cursor.m, rule.byMonthDay, rule.policy);
      if (occurrence && compareParts(occurrence, anchor) >= 0 && compareParts(occurrence, from) >= 0) {
        return occurrence;
      }
    }
    const shifted = shiftMonth(cursor, 1);
    cursor = { y: shifted.y, m: shifted.m };
  }
  return null;
}

function nextYearly(rule, anchor, from) {
  let year = compareParts(from, anchor) < 0 ? anchor.y : from.y;
  for (let step = 0; step < 500; step += 1) {
    const years = year - anchor.y;
    if (years >= 0 && years % rule.interval === 0) {
      const occurrence = dayInMonth(year, rule.byMonth, rule.byMonthDay, rule.policy);
      if (occurrence && compareParts(occurrence, anchor) >= 0 && compareParts(occurrence, from) >= 0) {
        return occurrence;
      }
    }
    year += 1;
  }
  return null;
}

function nextCustom(rule, anchor, from) {
  const anchorKey = formatDate(anchor);
  const fromKey = formatDate(from);
  const found = rule.dates.find((key) => key >= anchorKey && key >= fromKey);
  return found ? parseDate(found) : null;
}

export function nextOnOrAfter(rule, anchorKey, fromKey) {
  if (!rule) return null;
  const anchor = parseDate(anchorKey);
  const from = parseDate(fromKey);
  if (!anchor || !from) return null;
  const start = compareParts(from, anchor) < 0 ? anchor : from;

  if (rule.count == null && !rule.until) {
    const occurrence = nextMatch(rule, anchor, start);
    return occurrence ? formatDate(occurrence) : null;
  }

  let produced = 0;
  let cursor = anchor;
  const limit = rule.count ?? Infinity;
  for (let guard = 0; guard < 10000; guard += 1) {
    const occurrence = nextMatch(rule, anchor, cursor);
    if (!occurrence) return null;
    const key = formatDate(occurrence);
    if (rule.until && key > rule.until) return null;
    if (compareParts(occurrence, start) >= 0) return produced < limit ? key : null;
    produced += 1;
    if (produced >= limit) return null;
    cursor = addDays(occurrence, 1);
  }
  return null;
}

export function occursOn(rule, anchorKey, dateKey) {
  return Boolean(rule) && nextOnOrAfter(rule, anchorKey, dateKey) === dateKey;
}

export function occurrencesBetween(rule, anchorKey, startKey, endKey) {
  const found = [];
  if (!rule || !parseDate(startKey) || !parseDate(endKey) || startKey > endKey) return found;
  let cursor = startKey;
  for (let guard = 0; guard < 5000; guard += 1) {
    const next = nextOnOrAfter(rule, anchorKey, cursor);
    if (!next || next > endKey) break;
    found.push(next);
    const step = addDaysKey(next, 1);
    if (step <= next) break;
    cursor = step;
  }
  return found;
}

function previousEveryN(rule, anchorKey, beforeKey) {
  const anchor = parseDate(anchorKey);
  const before = parseDate(beforeKey);
  const limit = addDays(before, -1);
  if (compareParts(limit, anchor) < 0) return null;
  const interval = rule.interval || 1;
  let key = formatDate(addDays(anchor, Math.floor(daysBetween(anchor, limit) / interval) * interval));
  if (rule.until && key > rule.until) {
    const until = parseDate(rule.until);
    if (compareParts(until, anchor) < 0) return null;
    key = formatDate(addDays(anchor, Math.floor(daysBetween(anchor, until) / interval) * interval));
  }
  if (rule.count != null) {
    const index = Math.floor(daysBetween(anchor, parseDate(key)) / interval);
    if (index >= rule.count) key = formatDate(addDays(anchor, (rule.count - 1) * interval));
  }
  if (key < anchorKey || key >= beforeKey) return null;
  return key;
}

export function previousOccurrence(rule, anchorKey, beforeKey) {
  if (!rule || !parseDate(anchorKey) || !parseDate(beforeKey) || beforeKey <= anchorKey) return null;
  if (rule.kind === "daily" || rule.kind === "everyN") return previousEveryN(rule, anchorKey, beforeKey);
  if (rule.kind === "custom") {
    const candidates = rule.dates.filter((key) => key >= anchorKey && key < beforeKey);
    for (let index = candidates.length - 1; index >= 0; index -= 1) {
      if (occursOn(rule, anchorKey, candidates[index])) return candidates[index];
    }
    return null;
  }

  let guess = anchorKey;
  if (rule.kind === "weekly") guess = addDaysKey(beforeKey, -(rule.interval * 7 + 8));
  if (rule.kind === "monthly") {
    const shifted = shiftMonth(parseDate(beforeKey), -(rule.interval + 1));
    guess = formatDate(shifted);
  }
  if (rule.kind === "yearly") {
    guess = formatDate({ y: parseDate(beforeKey).y - (rule.interval + 1), m: 1, d: 1 });
  }
  if (guess < anchorKey) guess = anchorKey;

  let cursor = guess;
  let last = null;
  for (let guard = 0; guard < 5000; guard += 1) {
    const next = nextOnOrAfter(rule, anchorKey, cursor);
    if (!next || next >= beforeKey) break;
    last = next;
    cursor = addDaysKey(next, 1);
  }
  return last;
}

export function occurrenceOnOrBefore(rule, anchorKey, dateKey) {
  if (!rule || !parseDate(dateKey) || dateKey < anchorKey) return null;
  if (occursOn(rule, anchorKey, dateKey)) return dateKey;
  return previousOccurrence(rule, anchorKey, dateKey);
}
