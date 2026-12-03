import assert from 'node:assert/strict';
import test from 'node:test';
import { addMonthsClamp } from '../lib/dates.mjs';
import { nextBirthday, reminderStatus } from '../lib/reminders.mjs';

const TODAY = '2026-12-03';

test('birthdays today and within seven days are due this week', () => {
  assert.equal(reminderStatus({ birthday: '2026-12-03' }, TODAY).birthday.daysUntil, 0);
  assert.equal(reminderStatus({ birthday: '2026-12-03' }, TODAY).dueThisWeek, true);
  const inSeven = reminderStatus({ birthday: '2026-12-10' }, TODAY);
  assert.equal(inSeven.birthday.daysUntil, 7);
  assert.equal(inSeven.dueThisWeek, true);
  const inEight = reminderStatus({ birthday: '2026-12-11' }, TODAY);
  assert.equal(inEight.birthday.daysUntil, 8);
  assert.equal(inEight.dueThisWeek, false);
});

test('a birthday earlier this year moves to next year', () => {
  const status = reminderStatus({ birthday: '1990-12-01' }, TODAY);
  assert.equal(status.birthday.date, '2027-12-01');
  assert.equal(status.dueThisWeek, false);
});

test('a month-day birthday and a leap day are observed', () => {
  const status = reminderStatus({ birthday: '--12-05' }, TODAY);
  assert.equal(status.birthday.date, '2026-12-05');
  assert.equal(status.dueThisWeek, true);
  assert.equal(nextBirthday('2000-02-29', '2027-02-28'), '2027-02-28');
  assert.equal(nextBirthday('2000-02-29', '2028-02-28'), '2028-02-29');
  assert.equal(reminderStatus({ birthday: '2000-02-29' }, '2027-02-28').dueThisWeek, true);
});

test('stay-in-touch dates include overdue and the coming week', () => {
  const dueToday = reminderStatus({ cadence: 'weekly', lastContactedAt: '2026-11-26' }, TODAY);
  assert.equal(dueToday.followUp.date, '2026-12-03');
  assert.equal(dueToday.followUp.overdue, false);
  assert.equal(dueToday.dueThisWeek, true);

  const overdue = reminderStatus({ cadence: 'weekly', lastContactedAt: '2026-11-20' }, TODAY);
  assert.equal(overdue.followUp.date, '2026-11-27');
  assert.equal(overdue.followUp.overdue, true);
  assert.equal(overdue.dueThisWeek, true);

  const soon = reminderStatus({ cadence: 'weekly', lastContactedAt: '2026-12-01' }, TODAY);
  assert.equal(soon.followUp.date, '2026-12-08');
  assert.equal(soon.followUp.daysUntil, 5);
  assert.equal(soon.dueThisWeek, true);

  const edge = reminderStatus({ cadence: 'weekly', lastContactedAt: TODAY }, TODAY);
  assert.equal(edge.followUp.date, '2026-12-10');
  assert.equal(edge.followUp.daysUntil, 7);
  assert.equal(edge.dueThisWeek, true);
});

test('monthly cadence clamps short months and daily is due this week', () => {
  assert.equal(reminderStatus({ cadence: 'monthly', lastContactedAt: '2026-11-03' }, TODAY).followUp.date, '2026-12-03');
  assert.equal(addMonthsClamp('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonthsClamp('2024-01-31', 1), '2024-02-29');
  const daily = reminderStatus({ cadence: 'daily', lastContactedAt: TODAY }, TODAY);
  assert.equal(daily.followUp.date, '2026-12-04');
  assert.equal(daily.dueThisWeek, true);
});

test('a contact with no birthday and no cadence is not due', () => {
  const status = reminderStatus({ givenName: 'Ada' }, TODAY);
  assert.equal(status.dueThisWeek, false);
  assert.equal(status.birthday, null);
  assert.equal(status.followUp, null);
});

test('both reasons can be due together', () => {
  const status = reminderStatus({
    birthday: '2026-12-04',
    cadence: 'weekly',
    lastContactedAt: '2026-11-01',
  }, TODAY);
  assert.deepEqual(status.reasons, ['birthday', 'followup']);
});
