/**
 * CSV import understands Google Contacts and Outlook header names.
 * Export uses Google-style headers plus a few Devistic columns so a file
 * can round-trip favourite, tags, and stay-in-touch fields.
 * Ambiguous numeric dates: Outlook files are read as month/day/year.
 * Other files are read as day/month/year, which matches Pakistan and most of the world.
 * ISO dates (YYYY-MM-DD) are unambiguous and always preferred.
 */

const GOOGLE_HINTS = ['given name', 'e-mail 1 - value', 'phone 1 - value', 'organization 1 - name', 'group membership'];
const OUTLOOK_HINTS = ['first name', 'last name', 'e-mail address', 'mobile phone', 'business phone', 'job title'];

export function parseCsv(text) {
  const table = parseTable(String(text ?? '').replace(/^\uFEFF/, ''));
  if (!table.length) return { contacts: [], warnings: ['The CSV file is empty.'] };
  const headers = table[0].map((cell) => cell.trim());
  const kind = detectKind(headers);
  const warnings = [];
  const contacts = [];
  for (let rowIndex = 1; rowIndex < table.length; rowIndex += 1) {
    const row = table[rowIndex];
    if (row.every((cell) => !String(cell || '').trim())) continue;
    const record = Object.fromEntries(headers.map((header, index) => [header, row[index] ?? '']));
    const contact = kind === 'outlook' ? fromOutlook(record, headers) : fromGoogle(record, headers);
    if (!contact) {
      warnings.push(`Row ${rowIndex + 1} had no name, phone, or email.`);
      continue;
    }
    contacts.push(contact);
  }
  if (!contacts.length && !warnings.length) warnings.push('No contacts were found in the CSV file.');
  return { contacts, warnings, kind };
}

export function serializeCsv(contacts) {
  const maxPhones = Math.max(1, ...((contacts || []).map((contact) => contact.phones?.length || 0)));
  const maxEmails = Math.max(1, ...((contacts || []).map((contact) => contact.emails?.length || 0)));
  const headers = [
    'Name',
    'Given Name',
    'Additional Name',
    'Family Name',
    'Name Prefix',
    'Name Suffix',
    'Birthday',
    'Notes',
    'Group Membership',
    'Organization 1 - Name',
    'Organization 1 - Title',
    'Address 1 - Street',
    'Address 1 - City',
    'Address 1 - Region',
    'Address 1 - Postal Code',
    'Address 1 - Country',
    'Favourite',
    'Cadence',
    'Last Contacted',
  ];
  for (let i = 1; i <= maxEmails; i += 1) {
    headers.push(`E-mail ${i} - Type`, `E-mail ${i} - Value`);
  }
  for (let i = 1; i <= maxPhones; i += 1) {
    headers.push(`Phone ${i} - Type`, `Phone ${i} - Value`);
  }
  const lines = [headers.map(escapeCell).join(',')];
  for (const contact of contacts || []) {
    const cells = [
      contact.displayName || '',
      contact.givenName || '',
      contact.additionalName || '',
      contact.familyName || '',
      contact.namePrefix || '',
      contact.nameSuffix || '',
      contact.birthday || '',
      contact.notes || '',
      (contact.tags || []).join(' ::: '),
      contact.organization || '',
      contact.role || '',
      contact.address?.street || '',
      contact.address?.city || '',
      contact.address?.region || '',
      contact.address?.postalCode || '',
      contact.address?.country || '',
      contact.favourite ? 'yes' : '',
      contact.cadence || '',
      contact.lastContactedAt || '',
    ];
    for (let i = 0; i < maxEmails; i += 1) {
      const email = contact.emails?.[i];
      cells.push(email ? labelOut(email.label) : '', email?.value || '');
    }
    for (let i = 0; i < maxPhones; i += 1) {
      const phone = contact.phones?.[i];
      cells.push(phone ? labelOut(phone.label) : '', phone?.raw || '');
    }
    lines.push(cells.map(escapeCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

function labelOut(label) {
  if (label === 'mobile') return 'Mobile';
  if (label === 'work') return 'Work';
  if (label === 'home') return 'Home';
  if (label === 'fax') return 'Fax';
  return 'Other';
}

export function parseTable(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = String(text ?? '');
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((item, index) => item.some((value) => value.trim()) || index === 0);
}

function escapeCell(value) {
  const text = String(value ?? '');
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function detectKind(headers) {
  const lowered = headers.map((header) => header.toLowerCase());
  const outlook = OUTLOOK_HINTS.filter((hint) => lowered.includes(hint)).length;
  const google = GOOGLE_HINTS.filter((hint) => lowered.includes(hint)).length;
  if (outlook > google) return 'outlook';
  return 'google';
}

function headerMap(headers) {
  const map = new Map();
  headers.forEach((header, index) => map.set(header.toLowerCase(), header));
  return map;
}

function value(record, map, names) {
  for (const name of names) {
    const original = map.get(name.toLowerCase());
    if (original && String(record[original] ?? '').trim()) return String(record[original]).trim();
  }
  return '';
}

function fromGoogle(record, headers) {
  const map = headerMap(headers);
  const phones = numbered(record, headers, /^phone\s+(\d+)\s+-\s+(value|type|label)$/i, 'phone');
  const emails = numbered(record, headers, /^e-?mail\s+(\d+)\s+-\s+(value|type|label)$/i, 'email');
  addPlain(phones, value(record, map, ['phone', 'mobile', 'primary phone']), 'mobile');
  const contact = baseContact(record, map, phones, emails, 'google');
  if (!contact) return null;
  contact.tags = splitGroups(value(record, map, ['group membership', 'labels', 'categories']));
  return contact;
}

function fromOutlook(record, headers) {
  const map = headerMap(headers);
  const phones = [];
  const phoneColumns = [
    ['mobile phone', 'mobile'],
    ['home phone', 'home'],
    ['business phone', 'work'],
    ['business phone 2', 'work'],
    ['other phone', 'other'],
    ['company main phone', 'work'],
    ['primary phone', 'mobile'],
  ];
  for (const [column, label] of phoneColumns) {
    addPlain(phones, value(record, map, [column]), label);
  }
  const emails = [];
  for (const [column, label] of [
    ['e-mail address', 'home'],
    ['e-mail 2 address', 'other'],
    ['e-mail 3 address', 'other'],
  ]) {
    const email = value(record, map, [column]);
    if (email) emails.push({ label, value: email });
  }
  const contact = baseContact(record, map, phones, emails, 'outlook');
  if (!contact) return null;
  contact.givenName = value(record, map, ['first name', 'given name']) || contact.givenName;
  contact.familyName = value(record, map, ['last name', 'family name', 'surname']) || contact.familyName;
  contact.additionalName = value(record, map, ['middle name', 'additional name']) || contact.additionalName;
  contact.organization = value(record, map, ['company', 'organization', 'organization 1 - name']) || contact.organization;
  contact.role = value(record, map, ['job title', 'organization 1 - title']) || contact.role;
  contact.address = {
    street: value(record, map, ['business street', 'home street', 'address 1 - street']),
    city: value(record, map, ['business city', 'home city', 'address 1 - city']),
    region: value(record, map, ['business state', 'home state', 'address 1 - region']),
    postalCode: value(record, map, ['business postal code', 'home postal code', 'address 1 - postal code']),
    country: value(record, map, ['business country/region', 'home country/region', 'address 1 - country']),
  };
  if (!contact.address.country) {
    contact.address.country = value(record, map, ['country', 'country/region']);
  }
  contact.tags = splitCommaTags(value(record, map, ['categories', 'labels']));
  contact.birthday = parseLooseDate(value(record, map, ['birthday']), 'outlook');
  return empty(contact) ? null : contact;
}

function baseContact(record, map, phones, emails, kind) {
  const contact = {
    namePrefix: value(record, map, ['name prefix', 'title']),
    givenName: value(record, map, ['given name', 'first name']),
    additionalName: value(record, map, ['additional name', 'middle name']),
    familyName: value(record, map, ['family name', 'last name', 'surname']),
    nameSuffix: value(record, map, ['name suffix', 'suffix']),
    displayName: value(record, map, ['name', 'display name']),
    organization: value(record, map, ['organization 1 - name', 'organization name', 'company']),
    role: value(record, map, ['organization 1 - title', 'organization title', 'job title']),
    phones,
    emails,
    address: {
      street: value(record, map, ['address 1 - street', 'street']),
      city: value(record, map, ['address 1 - city', 'city']),
      region: value(record, map, ['address 1 - region', 'region', 'state']),
      postalCode: value(record, map, ['address 1 - postal code', 'postal code']),
      country: value(record, map, ['address 1 - country', 'country']),
    },
    birthday: parseLooseDate(value(record, map, ['birthday']), kind),
    notes: value(record, map, ['notes', 'note']),
    tags: [],
    favourite: /^(1|true|yes|y)$/i.test(value(record, map, ['favourite', 'favorite', 'starred'])),
    cadence: value(record, map, ['cadence']).toLowerCase(),
    lastContactedAt: parseLooseDate(value(record, map, ['last contacted', 'last contacted at']), kind),
  };
  if (contact.displayName && contact.displayName === [contact.givenName, contact.familyName].filter(Boolean).join(' ')) {
    /* keep both; display matches the parts */
  }
  if (!contact.givenName && !contact.familyName && contact.displayName && !contact.displayName.includes('@')) {
    const bits = contact.displayName.split(/\s+/);
    if (bits.length > 1) {
      contact.givenName = bits.slice(0, -1).join(' ');
      contact.familyName = bits.at(-1);
    }
  }
  return empty(contact) ? null : contact;
}

function empty(contact) {
  return !contact.displayName
    && !contact.givenName
    && !contact.familyName
    && !contact.organization
    && !contact.phones.length
    && !contact.emails.length;
}

function numbered(record, headers, pattern, kind) {
  const slots = new Map();
  for (const header of headers) {
    const match = header.match(pattern);
    if (!match) continue;
    const index = Number(match[1]);
    const slot = match[2].toLowerCase();
    if (!slots.has(index)) slots.set(index, {});
    slots.get(index)[slot] = record[header] ?? '';
  }
  const items = [];
  for (const index of [...slots.keys()].sort((a, b) => a - b)) {
    const slot = slots.get(index);
    const raw = String(slot.value || '').trim();
    if (!raw) continue;
    const label = normalizeLabel(slot.type || slot.label || (kind === 'phone' ? 'mobile' : 'home'), kind);
    if (kind === 'phone') items.push({ label, raw });
    else items.push({ label, value: raw });
  }
  return items;
}

function addPlain(phones, raw, label) {
  if (!raw) return;
  phones.push({ label, raw });
}

function normalizeLabel(value, kind) {
  const text = String(value || '').toLowerCase();
  if (kind === 'email') {
    if (text.includes('work')) return 'work';
    if (text.includes('home')) return 'home';
    return 'other';
  }
  if (text.includes('mobile') || text.includes('cell')) return 'mobile';
  if (text.includes('fax')) return 'fax';
  if (text.includes('work') || text.includes('business')) return 'work';
  if (text.includes('home')) return 'home';
  return 'other';
}

function splitGroups(value) {
  if (!value) return [];
  return value.split(' ::: ').map((part) => part.trim()).filter((part) => part && part !== '* myContacts' && part !== 'myContacts');
}

function splitCommaTags(value) {
  if (!value) return [];
  const separator = value.includes(';') ? ';' : ',';
  return value.split(separator).map((part) => part.trim()).filter(Boolean);
}

export function parseLooseDate(value, kind) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const isoSlash = text.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (isoSlash) return pack(isoSlash[1], isoSlash[2], isoSlash[3]);
  const parts = text.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
  if (!parts) return '';
  const first = Number(parts[1]);
  const second = Number(parts[2]);
  let month = first;
  let day = second;
  if (first > 12 && second <= 12) {
    day = first;
    month = second;
  } else if (second > 12 && first <= 12) {
    month = first;
    day = second;
  } else if (kind === 'outlook') {
    month = first;
    day = second;
  } else {
    day = first;
    month = second;
  }
  return pack(parts[3], month, day);
}

function pack(year, month, day) {
  const y = String(year);
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  const candidate = `${y}-${m}-${d}`;
  const date = new Date(`${candidate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  if (date.getUTCFullYear() !== Number(y) || date.getUTCMonth() + 1 !== Number(m) || date.getUTCDate() !== Number(d)) {
    return '';
  }
  return candidate;
}
