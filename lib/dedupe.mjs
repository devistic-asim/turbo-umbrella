import { displayNameOf } from './model.mjs';
import { phoneKey } from './phone.mjs';

export function nameKey(contact) {
  return String(displayNameOf(contact) || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function organizationKey(contact) {
  return String(contact?.organization || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strong groups share an email, a normalized phone, or the same multi-word name and company.
 * Same name alone is returned as `possible` and is not merged automatically.
 */
export function findDuplicates(contacts) {
  const items = (contacts || []).filter((contact) => contact && contact.id);
  const parent = new Map(items.map((contact) => [contact.id, contact.id]));
  const links = [];

  function find(id) {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root);
    let cursor = id;
    while (parent.get(cursor) !== root) {
      const next = parent.get(cursor);
      parent.set(cursor, root);
      cursor = next;
    }
    return root;
  }

  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  }

  indexLinks(items, emailKeys, 'email', union, links);
  indexLinks(items, phoneKeys, 'phone', union, links);
  indexLinks(items, nameOrgKeys, 'name-organization', union, links);

  const members = new Map();
  for (const contact of items) {
    const root = find(contact.id);
    if (!members.has(root)) members.set(root, []);
    members.get(root).push(contact.id);
  }
  const groups = [];
  for (const ids of members.values()) {
    if (ids.length < 2) continue;
    const idSet = new Set(ids);
    groups.push({
      ids,
      links: links.filter((link) => idSet.has(link.a) && idSet.has(link.b)),
    });
  }

  const strongTogether = (a, b) => find(a) === find(b);
  const possible = [];
  const byName = new Map();
  for (const contact of items) {
    const key = nameKey(contact);
    if (!key.includes(' ')) continue;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(contact.id);
  }
  for (const [key, ids] of byName) {
    const unique = [...new Set(ids)];
    if (unique.length < 2) continue;
    const roots = new Set(unique.map((id) => find(id)));
    if (roots.size < 2) continue;
    possible.push({
      ids: unique,
      links: pairIds(unique)
        .filter(([a, b]) => !strongTogether(a, b))
        .map(([a, b]) => ({ a, b, reason: 'name', detail: key })),
    });
  }

  return { groups, possible };
}

function indexLinks(items, keyFn, reason, union, links) {
  const seen = new Map();
  for (const contact of items) {
    for (const key of keyFn(contact)) {
      if (!seen.has(key)) {
        seen.set(key, contact.id);
        continue;
      }
      const other = seen.get(key);
      if (other === contact.id) continue;
      union(other, contact.id);
      links.push({ a: other, b: contact.id, reason, detail: key });
    }
  }
}

function emailKeys(contact) {
  return (contact.emails || [])
    .map((email) => String(email.value || '').trim().toLowerCase())
    .filter(Boolean);
}

function phoneKeys(contact) {
  return (contact.phones || []).map(phoneKey).filter(Boolean);
}

function nameOrgKeys(contact) {
  const name = nameKey(contact);
  const org = organizationKey(contact);
  if (!name.includes(' ') || !org) return [];
  return [`${name}|${org}`];
}

function pairIds(ids) {
  const pairs = [];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) pairs.push([ids[i], ids[j]]);
  }
  return pairs;
}

const CADENCE_RANK = { daily: 0, weekly: 1, monthly: 2 };

function preferText(primary, secondary) {
  return String(primary || '').trim() ? primary : (secondary || '');
}

function unionBy(primaryItems, secondaryItems, keyFn) {
  const out = [];
  const seen = new Set();
  for (const item of [...(primaryItems || []), ...(secondaryItems || [])]) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Single-value fields stay with the contact the user chose to keep when both are filled.
 * Phones, emails, and tags are combined. The more frequent stay-in-touch cadence is kept.
 */
export function mergeContacts(primary, secondary, now = new Date().toISOString()) {
  const a = structuredClone(primary);
  const b = structuredClone(secondary);
  const contact = {
    ...a,
    namePrefix: preferText(a.namePrefix, b.namePrefix),
    givenName: preferText(a.givenName, b.givenName),
    additionalName: preferText(a.additionalName, b.additionalName),
    familyName: preferText(a.familyName, b.familyName),
    nameSuffix: preferText(a.nameSuffix, b.nameSuffix),
    displayName: preferText(a.displayName, b.displayName),
    organization: preferText(a.organization, b.organization),
    role: preferText(a.role, b.role),
    phones: unionBy(a.phones, b.phones, (phone) => phoneKey(phone) || String(phone.raw || '').trim().toLowerCase()),
    emails: unionBy(a.emails, b.emails, (email) => String(email.value || '').trim().toLowerCase()),
    address: {
      street: preferText(a.address?.street, b.address?.street),
      city: preferText(a.address?.city, b.address?.city),
      region: preferText(a.address?.region, b.address?.region),
      postalCode: preferText(a.address?.postalCode, b.address?.postalCode),
      country: preferText(a.address?.country, b.address?.country),
    },
    birthday: preferText(a.birthday, b.birthday),
    notes: mergeNotes(a.notes, b.notes),
    tags: unionBy(
      (a.tags || []).map((tag) => ({ tag })),
      (b.tags || []).map((tag) => ({ tag })),
      (item) => item.tag.toLowerCase(),
    ).map((item) => item.tag),
    favourite: Boolean(a.favourite || b.favourite),
    hasPhoto: Boolean(a.hasPhoto || b.hasPhoto),
    cadence: pickCadence(a.cadence, b.cadence),
    lastContactedAt: laterDate(a.lastContactedAt, b.lastContactedAt),
    createdAt: earlierTimestamp(a.createdAt, b.createdAt),
    createdOn: earlierDate(a.createdOn, b.createdOn) || a.createdOn || b.createdOn || '',
    updatedAt: now,
    id: a.id,
  };
  let photoFrom = null;
  if (a.hasPhoto) photoFrom = 'primary';
  else if (b.hasPhoto) photoFrom = 'secondary';
  return { contact, removedId: b.id, photoFrom };
}

export function mergeMany(primary, others, now = new Date().toISOString()) {
  let current = primary;
  const removedIds = [];
  let photoFromId = null;
  for (const other of others) {
    const result = mergeContacts(current, other, now);
    if (result.photoFrom === 'secondary' && !photoFromId) photoFromId = other.id;
    current = result.contact;
    removedIds.push(other.id);
  }
  return { contact: current, removedIds, photoFromId };
}

function pickCadence(a, b) {
  if (!a) return b || '';
  if (!b) return a || '';
  if (!(a in CADENCE_RANK)) return b;
  if (!(b in CADENCE_RANK)) return a;
  return CADENCE_RANK[a] <= CADENCE_RANK[b] ? a : b;
}

function mergeNotes(a, b) {
  const left = String(a || '').trim();
  const right = String(b || '').trim();
  if (!left) return right;
  if (!right) return left;
  if (left.includes(right)) return left;
  if (right.includes(left)) return right;
  return `${left}\n\n${right}`;
}

function laterDate(a, b) {
  if (!a) return b || '';
  if (!b) return a || '';
  return a >= b ? a : b;
}

function earlierDate(a, b) {
  if (!a) return b || '';
  if (!b) return a || '';
  return a <= b ? a : b;
}

function earlierTimestamp(a, b) {
  if (!a) return b || '';
  if (!b) return a || '';
  return a <= b ? a : b;
}
