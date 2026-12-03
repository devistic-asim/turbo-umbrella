import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeContact } from '../lib/model.mjs';
import { matchesQuery } from '../lib/search.mjs';

const contact = normalizeContact({
  givenName: 'Aisha',
  familyName: 'Khan',
  organization: 'Devistic',
  phones: [{ raw: '0300 5550101' }],
  emails: [{ value: 'aisha.khan@example.com' }],
  tags: ['Work'],
  address: { city: 'Karachi' },
});

test('search hits name, phone digits, email, and tag', () => {
  assert.equal(matchesQuery(contact, 'aisha'), true);
  assert.equal(matchesQuery(contact, 'KHAN devistic'), true);
  assert.equal(matchesQuery(contact, '300 555'), true);
  assert.equal(matchesQuery(contact, '+92 300'), true);
  assert.equal(matchesQuery(contact, 'aisha.khan@example.com'), true);
  assert.equal(matchesQuery(contact, 'work'), true);
  assert.equal(matchesQuery(contact, 'bilal'), false);
});
