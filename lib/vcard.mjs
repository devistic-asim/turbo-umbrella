/**
 * vCard 3.0 reader and writer.
 * Folded lines, backslash escapes, and repeated TEL/EMAIL/CATEGORIES are supported.
 * Export is always VERSION:3.0. Import also accepts 2.1 and 4.0 for the same fields.
 * Remote PHOTO urls are ignored so a file cannot make the app fetch them.
 */

const TEXT_PROPS = new Set(['FN', 'N', 'ORG', 'TITLE', 'NOTE', 'ADR', 'CATEGORIES', 'BDAY', 'UID']);

export function parseVCards(text) {
  const warnings = [];
  const source = String(text ?? '').replace(/^\uFEFF/, '');
  if (!source.trim()) return { contacts: [], warnings };
  const unfolded = unfold(source);
  const blocks = splitCards(unfolded);
  if (!blocks.length && /BEGIN:VCARD/i.test(source)) {
    warnings.push('No complete vCard was found.');
  }
  const contacts = [];
  for (const block of blocks) {
    try {
      contacts.push(parseCard(block));
    } catch (error) {
      warnings.push(error.message || 'A vCard could not be read.');
    }
  }
  if (!contacts.length && !warnings.length && source.trim()) {
    warnings.push('No vCard contacts were found.');
  }
  return { contacts, warnings };
}

export function serializeVCards(contacts) {
  return (contacts || []).map(serializeCard).filter(Boolean).join('');
}

function unfold(text) {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // vCard folds are a line break plus one space or tab. Do that before
  // quoted-printable soft breaks, or base64 padding ("=") eats the next line.
  const unfolded = normalized.replace(/\n[ \t]/g, '');
  return unfolded.replace(/=\n(?![A-Za-z0-9.-]+[;:])/g, '');
}

function splitCards(text) {
  const lines = text.split('\n');
  const blocks = [];
  let current = [];
  let inside = false;
  for (const line of lines) {
    if (/^BEGIN:VCARD$/i.test(line.trim())) {
      inside = true;
      current = [];
      continue;
    }
    if (/^END:VCARD$/i.test(line.trim())) {
      if (inside) blocks.push(current);
      inside = false;
      current = [];
      continue;
    }
    if (inside && line.trim()) current.push(line);
  }
  return blocks;
}

function parseCard(lines) {
  const grouped = new Map();
  const loose = [];
  for (const line of lines) {
    const parsed = parseLine(line);
    if (!parsed) continue;
    const bucketKey = parsed.group || '';
    if (!grouped.has(bucketKey)) grouped.set(bucketKey, []);
    grouped.get(bucketKey).push(parsed);
    loose.push(parsed);
  }
  const take = (name) => loose.find((item) => item.name === name);
  const takeAll = (name) => loose.filter((item) => item.name === name);

  const version = take('VERSION')?.value || '';
  if (version && !/^2\.1$|^3\.0$|^4\.0$/.test(version.trim())) {
    throw new Error(`Unsupported vCard version ${version.trim()}.`);
  }

  const n = splitStructured(take('N')?.value || '');
  const org = splitStructured(take('ORG')?.value || '');
  const fn = decodeValue(take('FN'));
  const phones = collectPhones(grouped);
  const emails = takeAll('EMAIL').map((item) => ({
    label: emailLabel(item.params),
    value: decodeValue(item).replace(/^mailto:/i, ''),
  })).filter((item) => item.value);
  const adr = chooseAddress(takeAll('ADR'));
  const categories = splitList(take('CATEGORIES')?.value || '').map(unescapeText);
  const photo = readPhoto(takeAll('PHOTO'));
  const uid = decodeValue(take('UID')).replace(/^urn:uuid:/i, '');
  const favourite = /^(1|true|yes)$/i.test(decodeValue(take('X-DEVISTIC-FAVOURITE')));
  const cadence = decodeValue(take('X-DEVISTIC-CADENCE')).toLowerCase();
  const lastContactedAt = decodeValue(take('X-DEVISTIC-LAST-CONTACT'));

  return {
    id: uid,
    namePrefix: n[3] || '',
    givenName: n[1] || '',
    additionalName: n[2] || '',
    familyName: n[0] || '',
    nameSuffix: n[4] || '',
    displayName: fn,
    organization: org[0] || '',
    role: decodeValue(take('TITLE')),
    phones,
    emails,
    address: adr,
    birthday: normalizeImportedBirthday(decodeValue(take('BDAY'))),
    notes: decodeValue(take('NOTE')),
    tags: categories.filter((tag) => tag && tag !== 'myContacts'),
    favourite,
    cadence,
    lastContactedAt,
    photo,
  };
}

function collectPhones(grouped) {
  const phones = [];
  for (const [, items] of grouped) {
    const tels = items.filter((item) => item.name === 'TEL');
    const raws = items.filter((item) => item.name === 'X-DEVISTIC-RAW');
    const exts = items.filter((item) => item.name === 'X-DEVISTIC-EXT');
    tels.forEach((tel, index) => {
      const number = decodeValue(tel).replace(/^tel:/i, '');
      phones.push({
        label: phoneLabel(tel.params),
        raw: raws[index] ? decodeValue(raws[index]) : number,
        extension: exts[index] ? decodeValue(exts[index]) : '',
      });
    });
  }
  return phones.filter((phone) => phone.raw);
}

function chooseAddress(items) {
  const preferred = items.find((item) => /HOME/i.test(item.params.TYPE || '')) || items[0];
  const parts = splitStructured(preferred?.value || '');
  return {
    street: parts[2] || '',
    city: parts[3] || '',
    region: parts[4] || '',
    postalCode: parts[5] || '',
    country: parts[6] || '',
  };
}

function readPhoto(items) {
  for (const item of items) {
    const value = item.value || '';
    if (/^https?:/i.test(value.trim())) continue;
    const encoding = String(item.params.ENCODING || '').toLowerCase();
    const type = String(item.params.TYPE || 'JPEG').split(',')[0].trim();
    if (encoding === 'b' || encoding === 'base64' || /^[A-Za-z0-9+/=\s]+$/.test(value)) {
      const base64 = value.replace(/\s/g, '');
      if (base64.length < 16) continue;
      try {
        atob(base64.slice(0, 64));
      } catch {
        continue;
      }
      return { mime: mimeFromType(type), base64 };
    }
  }
  return null;
}

function mimeFromType(type) {
  const upper = type.toUpperCase();
  if (upper.includes('PNG')) return 'image/png';
  if (upper.includes('GIF')) return 'image/gif';
  if (upper.includes('WEBP')) return 'image/webp';
  return 'image/jpeg';
}

function parseLine(line) {
  const colon = indexOfValueColon(line);
  if (colon <= 0) return null;
  const left = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const parts = splitSemi(left);
  let namePart = parts[0];
  let group = '';
  if (namePart.includes('.')) {
    const bits = namePart.split('.');
    group = bits.slice(0, -1).join('.');
    namePart = bits.at(-1);
  }
  const params = {};
  for (const part of parts.slice(1)) {
    const eq = part.indexOf('=');
    if (eq === -1) {
      addParam(params, 'TYPE', part);
      continue;
    }
    addParam(params, part.slice(0, eq), stripQuotes(part.slice(eq + 1)));
  }
  return { group, name: namePart.toUpperCase(), params, value };
}

function addParam(params, key, value) {
  const name = key.toUpperCase();
  params[name] = params[name] ? `${params[name]},${value}` : value;
}

function stripQuotes(value) {
  const text = String(value ?? '');
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) return text.slice(1, -1);
  return text;
}

function indexOfValueColon(line) {
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === ':' && !quoted) return i;
  }
  return -1;
}

function splitSemi(value) {
  return splitUnescaped(value, ';');
}

function splitList(value) {
  return splitUnescaped(value, ',');
}

function splitStructured(value) {
  return splitUnescaped(value || '', ';').map(unescapeText);
}

function splitUnescaped(value, separator) {
  const out = [];
  let current = '';
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === '\\' && i + 1 < value.length) {
      current += value[i] + value[i + 1];
      i += 1;
    } else if (value[i] === separator) {
      out.push(current);
      current = '';
    } else current += value[i];
  }
  out.push(current);
  return out;
}

function decodeValue(prop) {
  if (!prop) return '';
  const encoding = String(prop.params?.ENCODING || '').toUpperCase();
  if (encoding === 'QUOTED-PRINTABLE') return decodeQuotedPrintable(prop.value || '');
  if (TEXT_PROPS.has(prop.name) || prop.name.startsWith('X-')) return unescapeText(prop.value || '');
  return prop.value || '';
}

function unescapeText(value) {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === '\\' && i + 1 < value.length) {
      const next = value[i + 1];
      if (next === 'n' || next === 'N') out += '\n';
      else out += next;
      i += 1;
    } else out += value[i];
  }
  return out;
}

export function escapeText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\n|\r/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function decodeQuotedPrintable(value) {
  const bytes = [];
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === '=' && /[0-9A-Fa-f]{2}/.test(value.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(value.slice(i + 1, i + 3), 16));
      i += 2;
    } else if (value[i] === '_') {
      bytes.push(0x20);
    } else {
      const code = value.charCodeAt(i);
      if (code < 256) bytes.push(code);
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

function phoneLabel(params) {
  const type = String(params.TYPE || '').toUpperCase();
  if (type.includes('CELL') || type.includes('MOBILE')) return 'mobile';
  if (type.includes('FAX')) return 'fax';
  if (type.includes('WORK')) return 'work';
  if (type.includes('HOME')) return 'home';
  return 'other';
}

function emailLabel(params) {
  const type = String(params.TYPE || '').toUpperCase();
  if (type.includes('WORK')) return 'work';
  if (type.includes('HOME')) return 'home';
  return 'other';
}

function normalizeImportedBirthday(value) {
  const text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const compact = text.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  const monthDay = text.match(/^(?:--)?(\d{2})(\d{2})$/);
  if (monthDay) return `--${monthDay[1]}-${monthDay[2]}`;
  const dashed = text.match(/^(?:--)?(\d{2})-(\d{2})$/);
  if (dashed) return `--${dashed[1]}-${dashed[2]}`;
  return text;
}

function serializeCard(contact) {
  if (!contact) return '';
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'PRODID:-//Devistic//Contacts//EN'];
  if (contact.id) lines.push(`UID:urn:uuid:${contact.id}`);
  const family = contact.familyName || '';
  const given = contact.givenName || '';
  const additional = contact.additionalName || '';
  const prefix = contact.namePrefix || '';
  const suffix = contact.nameSuffix || '';
  lines.push(fold(`N:${[family, given, additional, prefix, suffix].map(escapeText).join(';')}`));
  const fn = contact.displayName
    || [prefix, given, additional, family, suffix].filter(Boolean).join(' ')
    || 'Unnamed';
  lines.push(fold(`FN:${escapeText(fn)}`));
  if (contact.organization) lines.push(fold(`ORG:${escapeText(contact.organization)}`));
  if (contact.role) lines.push(fold(`TITLE:${escapeText(contact.role)}`));
  (contact.phones || []).forEach((phone, index) => {
    const group = `tel${index + 1}`;
    const type = vcardPhoneType(phone.label);
    const number = phone.e164 || phone.raw || '';
    if (!number && !phone.raw) return;
    lines.push(fold(`${group}.TEL;TYPE=${type}:${escapeText(number)}`));
    if (phone.raw && phone.raw !== number) {
      lines.push(fold(`${group}.X-DEVISTIC-RAW:${escapeText(phone.raw)}`));
    }
    if (phone.extension) lines.push(fold(`${group}.X-DEVISTIC-EXT:${escapeText(phone.extension)}`));
  });
  (contact.emails || []).forEach((email, index) => {
    if (!email.value) return;
    const type = email.label === 'work' ? 'WORK' : email.label === 'home' ? 'HOME' : 'INTERNET';
    lines.push(fold(`item${index + 1}.EMAIL;TYPE=${type}:${escapeText(email.value)}`));
  });
  const address = contact.address || {};
  if (address.street || address.city || address.region || address.postalCode || address.country) {
    const value = ['', '', address.street, address.city, address.region, address.postalCode, address.country]
      .map((part) => escapeText(part || ''))
      .join(';');
    lines.push(fold(`ADR;TYPE=HOME:${value}`));
  }
  if (contact.birthday) lines.push(`BDAY:${contact.birthday}`);
  if (contact.notes) lines.push(fold(`NOTE:${escapeText(contact.notes)}`));
  if (contact.tags?.length) {
    lines.push(fold(`CATEGORIES:${contact.tags.map(escapeText).join(',')}`));
  }
  if (contact.favourite) lines.push('X-DEVISTIC-FAVOURITE:yes');
  if (contact.cadence) lines.push(`X-DEVISTIC-CADENCE:${contact.cadence}`);
  if (contact.lastContactedAt) lines.push(`X-DEVISTIC-LAST-CONTACT:${contact.lastContactedAt}`);
  if (contact.photo?.base64) {
    const type = String(contact.photo.mime || '').includes('png') ? 'PNG' : 'JPEG';
    lines.push(fold(`PHOTO;ENCODING=b;TYPE=${type}:${contact.photo.base64}`));
  }
  lines.push('END:VCARD');
  return `${lines.join('\r\n')}\r\n`;
}

function vcardPhoneType(label) {
  if (label === 'mobile') return 'CELL';
  if (label === 'work') return 'WORK';
  if (label === 'home') return 'HOME';
  if (label === 'fax') return 'FAX';
  return 'VOICE';
}

export function fold(line) {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  let out = '';
  let used = 0;
  let first = true;
  for (const char of line) {
    const width = encoder.encode(char).length;
    const limit = first ? 75 : 74;
    if (used + width > limit) {
      out += '\r\n ';
      first = false;
      used = 1;
    }
    out += char;
    used += width;
  }
  return out;
}
