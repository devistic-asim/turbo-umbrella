import { displayNameOf } from './model.mjs';

export function searchBlob(contact) {
  const parts = [
    displayNameOf(contact),
    contact.namePrefix,
    contact.givenName,
    contact.additionalName,
    contact.familyName,
    contact.nameSuffix,
    contact.organization,
    contact.role,
    contact.notes,
    ...(contact.tags || []),
    ...(contact.emails || []).map((email) => email.value),
    contact.address?.street,
    contact.address?.city,
    contact.address?.region,
    contact.address?.postalCode,
    contact.address?.country,
  ];
  for (const phone of contact.phones || []) {
    parts.push(phone.raw, phone.e164, phone.digits, phone.extension);
  }
  return parts.filter(Boolean).join(' ').toLowerCase();
}

export function digitBlob(contact) {
  return (contact.phones || [])
    .flatMap((phone) => [phone.digits, String(phone.e164 || '').replace(/\D/g, '')])
    .filter(Boolean)
    .join(' ');
}

/** Every word must match a name, phone, email, tag, company, role, address, or note. */
export function matchesQuery(contact, query) {
  const text = String(query || '').trim().toLowerCase();
  if (!text) return true;
  const hay = searchBlob(contact);
  const digits = digitBlob(contact);
  return text.split(/\s+/).every((token) => {
    if (hay.includes(token)) return true;
    const numeric = token.replace(/\D/g, '');
    return numeric.length >= 3 && digits.includes(numeric);
  });
}
