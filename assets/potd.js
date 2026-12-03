/**
 * Pet of the day is a pure function of a UTC date and a fixed species list.
 * The same inputs always return the same plan. Network code lives elsewhere.
 */

const OFFSET = 0x811c9dc5;

export function fnv1a(text) {
  const value = String(text);
  let hash = OFFSET;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Extra mixing so a breed index and an image index do not move together. */
export function mixHash(hash) {
  let x = hash >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

export function isoWeek(date) {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const weekYear = utc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(weekYear, 0, 1));
  const week = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
  return { weekYear, week };
}

export function periodKey(date, period) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new TypeError('A valid date is required');
  }
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  if (period === 'daily') return `${year}-${month}-${day}`;
  if (period === 'monthly') return `${year}-${month}`;
  if (period === 'weekly') {
    const { weekYear, week } = isoWeek(date);
    return `${weekYear}-W${String(week).padStart(2, '0')}`;
  }
  throw new TypeError('Unknown period');
}

/**
 * @param {Date} date
 * @param {'daily'|'weekly'|'monthly'} period
 * @param {string[]} petIds stable order; changing it changes which pet is chosen
 */
export function potdPlan(date, period, petIds) {
  if (!Array.isArray(petIds) || petIds.length === 0) {
    throw new TypeError('petIds required');
  }
  const key = periodKey(date, period);
  const hash = fnv1a(`pet-pics:${period}:${key}`);
  const pet = petIds[hash % petIds.length];
  return { period, key, hash, pet };
}
