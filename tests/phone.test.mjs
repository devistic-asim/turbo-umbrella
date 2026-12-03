import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizePhone, telHref, whatsappHref } from '../lib/phone.mjs';

test('Pakistan mobile keeps the typed text and gains +92', () => {
  const phone = normalizePhone('0300 5550101');
  assert.equal(phone.raw, '0300 5550101');
  assert.equal(phone.e164, '+923005550101');
  assert.equal(phone.digits, '03005550101');
});

test('plus, 00, and trunkless mobiles reach the same E.164', () => {
  assert.equal(normalizePhone('+92 300 555 0101').e164, '+923005550101');
  assert.equal(normalizePhone('0092-300-5550101').e164, '+923005550101');
  assert.equal(normalizePhone('3005550101').e164, '+923005550101');
  assert.equal(normalizePhone('923005550101').e164, '+923005550101');
});

test('a Karachi landline uses +92 and drops the trunk 0', () => {
  const phone = normalizePhone('021-5550142');
  assert.equal(phone.raw, '021-5550142');
  assert.equal(phone.e164, '+92215550142');
  assert.equal(whatsappHref({ ...phone, label: 'work' }), '');
  assert.equal(telHref(phone), 'tel:+92215550142');
});

test('international numbers are not forced into +92', () => {
  assert.equal(normalizePhone('+1 (202) 555-0148').e164, '+12025550148');
  assert.equal(normalizePhone('+1 (202) 555-0148').raw, '+1 (202) 555-0148');
});

test('extensions stay attached and the typed line is kept', () => {
  const phone = normalizePhone('0300-5550101 ext 12');
  assert.equal(phone.raw, '0300-5550101 ext 12');
  assert.equal(phone.e164, '+923005550101');
  assert.equal(phone.extension, '12');
  assert.equal(telHref(phone), 'tel:+923005550101;ext=12');
});

test('text that is not a number is kept and not invented into E.164', () => {
  const phone = normalizePhone('ask Aisha');
  assert.equal(phone.raw, 'ask Aisha');
  assert.equal(phone.e164, '');
  assert.equal(normalizePhone('123').e164, '');
  assert.equal(normalizePhone('').raw, '');
});

test('WhatsApp is offered for a Pakistani mobile', () => {
  const phone = normalizePhone('0300 5550101');
  assert.equal(whatsappHref({ ...phone, label: 'mobile' }), 'https://wa.me/923005550101');
});
