import assert from 'node:assert/strict';
import test from 'node:test';
import { fnv1a, isoWeek, mixHash, periodKey, potdPlan } from '../assets/potd.js';
import { PET_IDS } from '../assets/adapters/registry.js';

const pets = ['dog', 'cat', 'fox', 'duck', 'bunny', 'capybara'];

test('fnv1a is the 32-bit FNV-1a offset basis for an empty string', () => {
  assert.equal(fnv1a(''), 0x811c9dc5);
  assert.equal(fnv1a('pet-pics'), fnv1a('pet-pics'));
  assert.notEqual(fnv1a('pet-pics'), fnv1a('pet-pics!'));
});

test('mixHash stays in uint32 and is stable', () => {
  assert.equal(mixHash(0), mixHash(0));
  assert.equal(mixHash(124) >>> 0, mixHash(124));
  assert.notEqual(mixHash(1), mixHash(2));
});

test('daily and monthly keys use the UTC calendar', () => {
  const morning = new Date(Date.UTC(2026, 11, 3, 0, 30));
  const evening = new Date(Date.UTC(2026, 11, 3, 23, 30));
  assert.equal(periodKey(morning, 'daily'), '2026-12-03');
  assert.equal(periodKey(evening, 'daily'), '2026-12-03');
  assert.equal(periodKey(morning, 'monthly'), '2026-12');
  assert.equal(periodKey(new Date(Date.UTC(2027, 0, 1)), 'monthly'), '2027-01');
});

test('ISO weeks follow the Thursday rule', () => {
  assert.equal(periodKey(new Date(Date.UTC(2026, 0, 1)), 'weekly'), '2026-W01');
  assert.deepEqual(isoWeek(new Date(Date.UTC(2024, 11, 30))), { weekYear: 2025, week: 1 });
  assert.equal(periodKey(new Date(Date.UTC(2024, 11, 30)), 'weekly'), '2025-W01');
  assert.equal(periodKey(new Date(Date.UTC(2024, 11, 29)), 'weekly'), '2024-W52');
});

test('a week shares one plan and the next week does not', () => {
  const thursday = potdPlan(new Date(Date.UTC(2026, 11, 3)), 'weekly', pets);
  const sunday = potdPlan(new Date(Date.UTC(2026, 11, 6)), 'weekly', pets);
  const nextMonday = potdPlan(new Date(Date.UTC(2026, 11, 7)), 'weekly', pets);
  assert.deepEqual(thursday, sunday);
  assert.notEqual(thursday.key, nextMonday.key);
  assert.notEqual(thursday.hash, nextMonday.hash);
});

test('the same UTC day is the same pet, and the species list order is fixed', () => {
  const first = potdPlan(new Date(Date.UTC(2026, 11, 3, 1)), 'daily', PET_IDS);
  const second = potdPlan(new Date(Date.UTC(2026, 11, 3, 22)), 'daily', PET_IDS);
  assert.deepEqual(first, second);
  assert.equal(first.key, '2026-12-03');
  assert.ok(PET_IDS.includes(first.pet));
  assert.deepEqual(PET_IDS, pets);
  const nextDay = potdPlan(new Date(Date.UTC(2026, 11, 4)), 'daily', PET_IDS);
  assert.notEqual(first.hash, nextDay.hash);
});

test('a month shares one plan', () => {
  const start = potdPlan(new Date(Date.UTC(2026, 11, 1)), 'monthly', pets);
  const end = potdPlan(new Date(Date.UTC(2026, 11, 31, 23)), 'monthly', pets);
  assert.deepEqual(start, end);
  assert.equal(start.key, '2026-12');
});

test('bad dates and periods throw', () => {
  assert.throws(() => periodKey(new Date('nope'), 'daily'), TypeError);
  assert.throws(() => periodKey(new Date(), 'yearly'), TypeError);
  assert.throws(() => potdPlan(new Date(), 'daily', []), TypeError);
});
