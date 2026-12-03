import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeContact } from '../lib/model.mjs';
import { parseVCards, serializeVCards } from '../lib/vcard.mjs';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const SAMPLE = [
  'BEGIN:VCARD',
  'VERSION:3.0',
  'N:Khan;Aisha;B;Dr.;PhD',
  'FN:Dr. Aisha B Khan',
  'ORG:Devistic\\, Labs',
  'TITLE:Lead',
  'tel1.TEL;TYPE=CELL:+923001112233',
  'tel1.X-DEVISTIC-RAW:0300 1112233',
  'tel2.TEL;TYPE=WORK:+922112345678',
  'EMAIL;TYPE=INTERNET,HOME:aisha@example.com',
  'EMAIL;TYPE=WORK:aisha.work@example.com',
  'ADR;TYPE=HOME:;;Street\\, 1;Karachi;Sindh;75500;Pakistan',
  'BDAY:19910402',
  'NOTE:Line one\\nLine two\\; still\\, really',
  'CATEGORIES:Family,Work\\, Friends',
  'UID:urn:uuid:11111111-1111-4111-8111-111111111111',
  'PHOTO;ENCODING=b;TYPE=PNG:',
  ` ${PNG}`,
  'END:VCARD',
  'BEGIN:VCARD',
  'VERSION:3.0',
  'FN:Bilal Ahmed',
  'TEL;TYPE=CELL:+923215550199',
  'NOTE;ENCODING=QUOTED-PRINTABLE:Caf=C3=A9',
  'END:VCARD',
].join('\r\n');

test('parses escapes, folded photos, multi-value fields, and a second card', () => {
  const { contacts, warnings } = parseVCards(SAMPLE);
  assert.deepEqual(warnings, []);
  assert.equal(contacts.length, 2);
  const [aisha, bilal] = contacts;
  assert.equal(aisha.displayName, 'Dr. Aisha B Khan');
  assert.equal(aisha.familyName, 'Khan');
  assert.equal(aisha.givenName, 'Aisha');
  assert.equal(aisha.additionalName, 'B');
  assert.equal(aisha.namePrefix, 'Dr.');
  assert.equal(aisha.nameSuffix, 'PhD');
  assert.equal(aisha.organization, 'Devistic, Labs');
  assert.equal(aisha.role, 'Lead');
  assert.equal(aisha.phones[0].raw, '0300 1112233');
  assert.equal(aisha.phones[0].label, 'mobile');
  assert.equal(aisha.phones[1].raw, '+922112345678');
  assert.equal(aisha.phones[1].label, 'work');
  assert.deepEqual(aisha.emails.map((email) => email.value), ['aisha@example.com', 'aisha.work@example.com']);
  assert.equal(aisha.emails[0].label, 'home');
  assert.equal(aisha.address.street, 'Street, 1');
  assert.equal(aisha.address.city, 'Karachi');
  assert.equal(aisha.birthday, '1991-04-02');
  assert.equal(aisha.notes, 'Line one\nLine two; still, really');
  assert.deepEqual(aisha.tags, ['Family', 'Work, Friends']);
  assert.equal(aisha.id, '11111111-1111-4111-8111-111111111111');
  assert.equal(aisha.photo.mime, 'image/png');
  assert.equal(aisha.photo.base64, PNG);
  assert.equal(bilal.displayName, 'Bilal Ahmed');
  assert.equal(bilal.notes, 'Café');
  assert.equal(bilal.phones[0].raw, '+923215550199');
});

test('serialize and parse round-trip escapes and multi-value fields', () => {
  const contact = normalizeContact({
    id: '11111111-1111-4111-8111-111111111111',
    namePrefix: 'Dr.',
    givenName: 'Aisha',
    additionalName: 'B',
    familyName: 'Khan',
    nameSuffix: 'PhD',
    displayName: 'Dr. Aisha B Khan',
    organization: 'Devistic, Labs',
    role: 'Lead',
    phones: [
      { label: 'mobile', raw: '0300 1112233' },
      { label: 'work', raw: '021-1234567' },
    ],
    emails: [
      { label: 'home', value: 'aisha@example.com' },
      { label: 'work', value: 'aisha.work@example.com' },
    ],
    address: { street: 'Street, 1', city: 'Karachi', region: 'Sindh', postalCode: '75500', country: 'Pakistan' },
    birthday: '1991-04-02',
    notes: 'Line one\nLine two; still, really',
    tags: ['Family', 'Work, Friends'],
    favourite: true,
    cadence: 'weekly',
    lastContactedAt: '2026-11-01',
    photo: { mime: 'image/png', base64: PNG },
  });
  contact.photo = { mime: 'image/png', base64: PNG };
  const text = serializeVCards([contact]);
  assert.match(text, /VERSION:3\.0/);
  assert.match(text, /\\n/);
  assert.match(text, /Work\\, Friends/);
  assert.match(text, /\r\n /);
  const again = parseVCards(text).contacts[0];
  const normalized = normalizeContact({ ...again, photo: undefined, hasPhoto: false, createdAt: contact.createdAt, updatedAt: contact.updatedAt, createdOn: contact.createdOn });
  assert.equal(normalized.displayName, contact.displayName);
  assert.equal(normalized.organization, contact.organization);
  assert.equal(normalized.notes, contact.notes);
  assert.deepEqual(normalized.tags, contact.tags);
  assert.equal(normalized.phones[0].raw, '0300 1112233');
  assert.equal(normalized.phones[0].e164, '+923001112233');
  assert.equal(normalized.phones[1].raw, '021-1234567');
  assert.equal(normalized.phones[1].label, 'work');
  assert.deepEqual(normalized.emails, contact.emails);
  assert.deepEqual(normalized.address, contact.address);
  assert.equal(normalized.birthday, '1991-04-02');
  assert.equal(normalized.favourite, true);
  assert.equal(normalized.cadence, 'weekly');
  assert.equal(normalized.lastContactedAt, '2026-11-01');
  assert.equal(again.photo.base64, PNG);
});

test('a remote photo is ignored', () => {
  const { contacts } = parseVCards('BEGIN:VCARD\nVERSION:3.0\nFN:Ada\nPHOTO;VALUE=URI:https://example.com/a.jpg\nEND:VCARD\n');
  assert.equal(contacts[0].photo, null);
  assert.equal(contacts[0].displayName, 'Ada');
});

test('two cards survive a shared file', () => {
  const { contacts } = parseVCards(SAMPLE);
  const text = serializeVCards(contacts.map((card) => normalizeContact(card)));
  const again = parseVCards(text);
  assert.equal(again.contacts.length, 2);
  assert.equal(again.contacts[1].notes, 'Café');
});
