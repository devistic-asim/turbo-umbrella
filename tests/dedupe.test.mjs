import assert from 'node:assert/strict';
import test from 'node:test';
import { findDuplicates, mergeContacts } from '../lib/dedupe.mjs';
import { normalizeContact } from '../lib/model.mjs';

function person(fields) {
  return normalizeContact(fields);
}

test('same phone in different writing is one group', () => {
  const a = person({ id: '11111111-1111-4111-8111-111111111111', givenName: 'Aisha', familyName: 'Khan', phones: [{ raw: '0300 5550101' }] });
  const b = person({ id: '22222222-2222-4222-8222-222222222222', displayName: 'Aisha K.', phones: [{ raw: '+92 300 555 0101' }] });
  const c = person({ id: '33333333-3333-4333-8333-333333333333', givenName: 'Bilal', familyName: 'Ahmed', phones: [{ raw: '+1 202 555 0148' }] });
  const { groups, possible } = findDuplicates([a, b, c]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].ids.sort(), [a.id, b.id].sort());
  assert.ok(groups[0].links.some((link) => link.reason === 'phone'));
  assert.equal(possible.length, 0);
});

test('email matching ignores case and chains transitively', () => {
  const a = person({ id: '11111111-1111-4111-8111-111111111111', givenName: 'Omar', familyName: 'Farooq', emails: [{ value: 'omar@example.com' }] });
  const b = person({ id: '22222222-2222-4222-8222-222222222222', displayName: 'Omar F.', emails: [{ value: 'Omar@example.com' }] });
  const c = person({ id: '33333333-3333-4333-8333-333333333333', givenName: 'O.', familyName: 'Farooq', phones: [{ raw: '0300 5550199' }] });
  const d = person({ id: '44444444-4444-4444-8444-444444444444', givenName: 'Omar', familyName: 'Farooq', phones: [{ raw: '+92 300 5550199' }] });
  const { groups } = findDuplicates([a, b, c, d]);
  const ids = groups.map((group) => group.ids.sort().join(',')).sort();
  assert.deepEqual(ids, [[a.id, b.id].sort().join(','), [c.id, d.id].sort().join(',')].sort());
});

test('the same multi-word name and company match; the name alone is only possible', () => {
  const a = person({ id: '11111111-1111-4111-8111-111111111111', givenName: 'Sara', familyName: 'Iqbal', organization: 'Northwind' });
  const b = person({ id: '22222222-2222-4222-8222-222222222222', givenName: 'Sara', familyName: 'Iqbal', organization: 'Northwind Traders' });
  const same = person({ id: '33333333-3333-4333-8333-333333333333', displayName: 'Sara Iqbal', organization: 'northwind' });
  const { groups } = findDuplicates([a, same]);
  assert.equal(groups.length, 1);
  assert.ok(groups[0].links.some((link) => link.reason === 'name-organization'));
  const possibleOnly = findDuplicates([a, b]);
  assert.equal(possibleOnly.groups.length, 0);
  assert.equal(possibleOnly.possible.length, 1);
  assert.equal(possibleOnly.possible[0].links[0].reason, 'name');
});

test('a single given name is not treated as a duplicate', () => {
  const a = person({ id: '11111111-1111-4111-8111-111111111111', givenName: 'Ali', organization: 'Devistic' });
  const b = person({ id: '22222222-2222-4222-8222-222222222222', givenName: 'Ali', organization: 'Devistic' });
  const { groups, possible } = findDuplicates([a, b]);
  assert.equal(groups.length, 0);
  assert.equal(possible.length, 0);
});

test('merge keeps the chosen name, unions phones, and prefers the shorter cadence', () => {
  const primary = person({
    id: '11111111-1111-4111-8111-111111111111',
    givenName: 'Aisha',
    familyName: 'Khan',
    phones: [{ raw: '0300 5550101' }],
    emails: [{ value: 'aisha@example.com' }],
    notes: 'Primary note',
    tags: ['Work'],
    cadence: 'monthly',
    favourite: false,
    hasPhoto: false,
  });
  const secondary = person({
    id: '22222222-2222-4222-8222-222222222222',
    displayName: 'Aisha K.',
    phones: [{ raw: '+92 300 555 0101' }, { label: 'work', raw: '021-5550142' }],
    emails: [{ value: 'aisha.k@example.com' }],
    notes: 'Secondary note',
    tags: ['Family'],
    cadence: 'weekly',
    favourite: true,
    hasPhoto: true,
    organization: 'Devistic',
  });
  const { contact, removedId, photoFrom } = mergeContacts(primary, secondary, '2026-12-03T00:00:00.000Z');
  assert.equal(contact.id, primary.id);
  assert.equal(removedId, secondary.id);
  assert.equal(contact.displayName, 'Aisha Khan');
  assert.equal(contact.organization, 'Devistic');
  assert.equal(contact.phones.length, 2);
  assert.equal(contact.phones[0].raw, '0300 5550101');
  assert.equal(contact.emails.length, 2);
  assert.deepEqual(contact.tags, ['Work', 'Family']);
  assert.equal(contact.favourite, true);
  assert.equal(contact.cadence, 'weekly');
  assert.match(contact.notes, /Primary note/);
  assert.match(contact.notes, /Secondary note/);
  assert.equal(photoFrom, 'secondary');
  assert.equal(contact.updatedAt, '2026-12-03T00:00:00.000Z');
});
