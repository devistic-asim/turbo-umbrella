import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCsv, serializeCsv } from '../lib/csv.mjs';
import { normalizeContact } from '../lib/model.mjs';

const GOOGLE = [
  'Name,Given Name,Family Name,E-mail 1 - Type,E-mail 1 - Value,E-mail 2 - Value,Phone 1 - Type,Phone 1 - Value,Phone 2 - Type,Phone 2 - Value,Organization 1 - Name,Organization 1 - Title,Address 1 - Street,Address 1 - City,Birthday,Notes,Group Membership',
  '"Khan, Aisha",Aisha,Khan,Work,aisha@example.com,aisha.k@example.com,Mobile,0300 5550101,Work,021-5550142,"Devistic, Labs",Lead,"Street, 1",Karachi,1991-04-02,"Line one\nLine two","* myContacts ::: Work ::: Family"',
].join('\n');

const OUTLOOK = [
  'First Name,Last Name,E-mail Address,Mobile Phone,Business Phone,Company,Job Title,Business Street,Business City,Business State,Business Postal Code,Business Country/Region,Birthday,Notes,Categories',
  'Bilal,Ahmed,bilal@example.com,+92 321 5550199,021-5550142,Northwind,Engineer,Dock Road,Karachi,Sindh,75500,Pakistan,04/02/1991,"Quoted, note","Friends, Work"',
].join('\n');

test('maps a Google Contacts export', () => {
  const { contacts, kind, warnings } = parseCsv(GOOGLE);
  assert.equal(kind, 'google');
  assert.deepEqual(warnings, []);
  assert.equal(contacts.length, 1);
  const contact = normalizeContact(contacts[0]);
  assert.equal(contact.givenName, 'Aisha');
  assert.equal(contact.familyName, 'Khan');
  assert.equal(contact.displayName, 'Khan, Aisha');
  assert.equal(contact.organization, 'Devistic, Labs');
  assert.equal(contact.role, 'Lead');
  assert.equal(contact.phones[0].raw, '0300 5550101');
  assert.equal(contact.phones[0].e164, '+923005550101');
  assert.equal(contact.phones[1].label, 'work');
  assert.deepEqual(contact.emails.map((email) => email.value), ['aisha@example.com', 'aisha.k@example.com']);
  assert.equal(contact.address.street, 'Street, 1');
  assert.equal(contact.address.city, 'Karachi');
  assert.equal(contact.birthday, '1991-04-02');
  assert.equal(contact.notes, 'Line one\nLine two');
  assert.deepEqual(contact.tags, ['Work', 'Family']);
});

test('maps an Outlook export and reads month/day/year', () => {
  const { contacts, kind } = parseCsv(OUTLOOK);
  assert.equal(kind, 'outlook');
  const contact = normalizeContact(contacts[0]);
  assert.equal(contact.givenName, 'Bilal');
  assert.equal(contact.familyName, 'Ahmed');
  assert.equal(contact.organization, 'Northwind');
  assert.equal(contact.role, 'Engineer');
  assert.equal(contact.phones[0].label, 'mobile');
  assert.equal(contact.phones[0].e164, '+923215550199');
  assert.equal(contact.phones[1].label, 'work');
  assert.equal(contact.phones[1].raw, '021-5550142');
  assert.equal(contact.address.region, 'Sindh');
  assert.equal(contact.address.country, 'Pakistan');
  assert.equal(contact.birthday, '1991-04-02');
  assert.equal(contact.notes, 'Quoted, note');
  assert.deepEqual(contact.tags, ['Friends', 'Work']);
});

test('CSV export round-trips typed phones, notes, and Devistic columns', () => {
  const contact = normalizeContact({
    id: '11111111-1111-4111-8111-111111111111',
    givenName: 'Aisha',
    familyName: 'Khan',
    organization: 'Devistic',
    role: 'Lead',
    phones: [{ label: 'mobile', raw: '0300 5550101' }],
    emails: [{ label: 'work', value: 'aisha@example.com' }],
    notes: 'Keep "this", please',
    tags: ['Work', 'Family'],
    favourite: true,
    cadence: 'weekly',
    lastContactedAt: '2026-11-20',
    birthday: '1991-04-02',
    address: { city: 'Karachi', country: 'Pakistan' },
  });
  const csv = serializeCsv([contact]);
  const { contacts } = parseCsv(csv);
  const again = normalizeContact({ ...contacts[0], id: contact.id, createdAt: contact.createdAt, updatedAt: contact.updatedAt, createdOn: contact.createdOn });
  assert.equal(again.phones[0].raw, '0300 5550101');
  assert.equal(again.phones[0].e164, '+923005550101');
  assert.equal(again.notes, 'Keep "this", please');
  assert.equal(again.favourite, true);
  assert.equal(again.cadence, 'weekly');
  assert.equal(again.lastContactedAt, '2026-11-20');
  assert.deepEqual(again.tags, ['Work', 'Family']);
  assert.equal(again.address.city, 'Karachi');
});

test('a day greater than 12 is not read as a month', () => {
  const csv = 'First Name,Birthday\nAda,31/01/1990\n';
  const { contacts, kind } = parseCsv(csv);
  assert.equal(kind, 'outlook');
  assert.equal(contacts[0].birthday, '1990-01-31');
});
