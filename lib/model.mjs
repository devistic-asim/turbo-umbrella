import { normalizePhone } from './phone.mjs';
import { isIsoDate, todayLocal } from './dates.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_LABELS = new Set(['mobile', 'home', 'work', 'other', 'fax']);
const EMAIL_LABELS = new Set(['home', 'work', 'other']);
const CADENCE = new Set(['daily', 'weekly', 'monthly']);

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function blankContact(now = new Date()) {
  return normalizeContact({
    givenName: '',
    familyName: '',
    phones: [],
    emails: [],
  }, now);
}

export function displayNameOf(contact) {
  const explicit = cleanText(contact?.displayName);
  if (explicit) return explicit;
  const joined = [
    contact?.namePrefix,
    contact?.givenName,
    contact?.additionalName,
    contact?.familyName,
    contact?.nameSuffix,
  ].map(cleanText).filter(Boolean).join(' ');
  if (joined) return joined;
  const email = contact?.emails?.find((item) => cleanText(item.value));
  if (email) return cleanText(email.value);
  const phone = contact?.phones?.find((item) => cleanText(item.raw));
  if (phone) return cleanText(phone.raw);
  return 'Unnamed';
}

export function letterOf(contact) {
  const name = displayNameOf(contact);
  const match = name.match(/\p{L}|\p{N}/u);
  return (match ? match[0] : '?').toUpperCase();
}

export function normalizeContact(input = {}, now = new Date()) {
  const createdAt = typeof input.createdAt === 'string' && input.createdAt
    ? input.createdAt
    : now.toISOString();
  const updatedAt = typeof input.updatedAt === 'string' && input.updatedAt
    ? input.updatedAt
    : createdAt;
  const createdOn = isIsoDate(input.createdOn) ? input.createdOn : createdAt.slice(0, 10);
  const phones = (Array.isArray(input.phones) ? input.phones : [])
    .map((phone) => normalizeStoredPhone(phone))
    .filter(Boolean);
  const emails = (Array.isArray(input.emails) ? input.emails : [])
    .map((email) => normalizeStoredEmail(email))
    .filter(Boolean);
  const tags = normalizeTags(input.tags);
  const address = normalizeAddress(input.address);
  const birthday = normalizeBirthday(input.birthday);
  const cadence = CADENCE.has(input.cadence) ? input.cadence : '';
  const lastContactedAt = isIsoDate(input.lastContactedAt) ? input.lastContactedAt : '';
  const contact = {
    id: isUuid(input.id) ? input.id.toLowerCase() : crypto.randomUUID(),
    namePrefix: cleanText(input.namePrefix),
    givenName: cleanText(input.givenName),
    additionalName: cleanText(input.additionalName),
    familyName: cleanText(input.familyName),
    nameSuffix: cleanText(input.nameSuffix),
    displayName: cleanText(input.displayName),
    organization: cleanText(input.organization),
    role: cleanText(input.role),
    phones,
    emails,
    address,
    birthday,
    notes: String(input.notes ?? '').replace(/\r\n/g, '\n').trim(),
    tags,
    favourite: Boolean(input.favourite),
    hasPhoto: Boolean(input.hasPhoto),
    cadence,
    lastContactedAt,
    createdAt,
    createdOn: isIsoDate(createdOn) ? createdOn : todayLocal(now),
    updatedAt,
  };
  if (!contact.displayName) contact.displayName = displayNameOf({ ...contact, displayName: '' }) === 'Unnamed'
    ? ''
    : displayNameOf({ ...contact, displayName: '' });
  return contact;
}

function normalizeStoredPhone(phone) {
  const source = typeof phone === 'string' ? phone : (phone?.raw ?? phone?.value ?? phone?.number ?? '');
  const normalized = normalizePhone(source);
  if (!normalized.raw) return null;
  const label = String(phone?.label || 'mobile').toLowerCase();
  const extension = normalized.extension || cleanText(phone?.extension);
  return {
    label: PHONE_LABELS.has(label) ? label : 'other',
    raw: normalized.raw,
    e164: normalized.e164,
    digits: normalized.digits,
    extension,
  };
}

function normalizeStoredEmail(email) {
  const value = cleanText(typeof email === 'string' ? email : email?.value);
  if (!value) return null;
  const label = String(email?.label || 'home').toLowerCase();
  return {
    label: EMAIL_LABELS.has(label) ? label : 'other',
    value,
  };
}

export function normalizeTags(tags) {
  const source = Array.isArray(tags)
    ? tags
    : String(tags ?? '').split(',');
  const seen = new Set();
  const out = [];
  for (const tag of source) {
    const text = cleanText(tag).replace(/^#+/, '');
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

export function normalizeAddress(address) {
  const source = address && typeof address === 'object' ? address : {};
  return {
    street: cleanText(source.street),
    city: cleanText(source.city),
    region: cleanText(source.region),
    postalCode: cleanText(source.postalCode),
    country: cleanText(source.country),
  };
}

export function normalizeBirthday(value) {
  if (!value) return '';
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text) && isIsoDate(text)) return text;
  const monthDay = text.match(/^(?:--)?(\d{2})-(\d{2})$/);
  if (monthDay) {
    const month = Number(monthDay[1]);
    const day = Number(monthDay[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `--${monthDay[1]}-${monthDay[2]}`;
    }
  }
  return '';
}

export function hasIdentity(contact) {
  return Boolean(
    cleanText(contact.displayName)
    || cleanText(contact.givenName)
    || cleanText(contact.familyName)
    || contact.phones?.length
    || contact.emails?.length
    || cleanText(contact.organization),
  );
}

export function touch(contact, now = new Date()) {
  return { ...contact, updatedAt: now.toISOString() };
}
