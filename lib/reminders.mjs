import { addDays, addMonthsClamp, daysBetween, isLeapYear, parseIsoDate } from './dates.mjs';

const CADENCE_DAYS = { daily: 1, weekly: 7 };

export function parseBirthday(value) {
  const text = String(value || '').trim();
  const full = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (full && parseIsoDate(text)) {
    return { year: Number(full[1]), month: Number(full[2]), day: Number(full[3]) };
  }
  const monthDay = text.match(/^--(\d{2})-(\d{2})$/);
  if (!monthDay) return null;
  const month = Number(monthDay[1]);
  const day = Number(monthDay[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (month !== 2 && day > [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month]) return null;
  return { year: null, month, day };
}

function celebrate(year, month, day) {
  let nextDay = day;
  if (month === 2 && day === 29 && !isLeapYear(year)) nextDay = 28;
  const monthText = String(month).padStart(2, '0');
  const dayText = String(nextDay).padStart(2, '0');
  return `${year}-${monthText}-${dayText}`;
}

/** Next birthday on or after `today`. 29 February is observed on 28 February in other years. */
export function nextBirthday(birthday, today) {
  const parsed = parseBirthday(birthday);
  const start = parseIsoDate(today);
  if (!parsed || !start) return null;
  let candidate = celebrate(start.year, parsed.month, parsed.day);
  if (candidate < today) candidate = celebrate(start.year + 1, parsed.month, parsed.day);
  return candidate;
}

export function addCadence(iso, cadence) {
  if (CADENCE_DAYS[cadence]) return addDays(iso, CADENCE_DAYS[cadence]);
  if (cadence === 'monthly') return addMonthsClamp(iso, 1);
  return null;
}

export function followUpAnchor(contact) {
  if (isDate(contact?.lastContactedAt)) return contact.lastContactedAt;
  if (isDate(contact?.createdOn)) return contact.createdOn;
  const created = String(contact?.createdAt || '').slice(0, 10);
  return isDate(created) ? created : '';
}

function isDate(value) {
  return Boolean(parseIsoDate(value));
}

/**
 * Due this week means a birthday falls in the next 7 days (including today),
 * or a stay-in-touch date is today, earlier (overdue), or within 7 days.
 * A daily cadence is therefore on the week list after the contact is created.
 */
export function reminderStatus(contact, today) {
  const status = {
    birthday: null,
    followUp: null,
    dueThisWeek: false,
    reasons: [],
  };
  if (!parseIsoDate(today)) return status;
  if (contact?.birthday) {
    const date = nextBirthday(contact.birthday, today);
    if (date) {
      const daysUntil = daysBetween(today, date);
      status.birthday = { date, daysUntil };
      if (daysUntil >= 0 && daysUntil <= 7) {
        status.dueThisWeek = true;
        status.reasons.push('birthday');
      }
    }
  }
  if (contact?.cadence === 'daily' || contact?.cadence === 'weekly' || contact?.cadence === 'monthly') {
    const anchor = followUpAnchor(contact);
    const date = anchor ? addCadence(anchor, contact.cadence) : null;
    if (date) {
      const daysUntil = daysBetween(today, date);
      status.followUp = {
        date,
        daysUntil,
        overdue: daysUntil < 0,
        cadence: contact.cadence,
      };
      if (daysUntil <= 7) {
        status.dueThisWeek = true;
        status.reasons.push('followup');
      }
    }
  }
  return status;
}

export function dueSortKey(contact, today) {
  const status = reminderStatus(contact, today);
  const values = [];
  if (status.followUp) values.push(status.followUp.daysUntil);
  if (status.birthday && status.reasons.includes('birthday')) values.push(status.birthday.daysUntil);
  if (!values.length) return 9999;
  return Math.min(...values);
}
