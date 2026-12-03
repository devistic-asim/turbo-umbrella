import { openDatabase } from './db.js';
import { daysInMonth, parseIsoDate, todayLocal } from '../lib/dates.mjs';
import { phoneDisplay, telHref, whatsappHref } from '../lib/phone.mjs';
import { displayNameOf, hasIdentity, letterOf, normalizeContact, touch } from '../lib/model.mjs';
import { dueSortKey, reminderStatus } from '../lib/reminders.mjs';
import { matchesQuery } from '../lib/search.mjs';
import { findDuplicates, mergeMany } from '../lib/dedupe.mjs';
import { parseVCards, serializeVCards } from '../lib/vcard.mjs';
import { parseCsv, serializeCsv } from '../lib/csv.mjs';
import {
  backupToJson,
  buildBackup,
  decryptBackup,
  encryptBackup,
  isEncryptedEnvelope,
  jsonToBackup,
  mergeBackups,
  replaceBackup,
} from '../lib/backup.mjs';
import { assertBackupSize, assertRepoPath, contentsUrl, githubHeaders, putBody } from '../lib/github.mjs';
import { base64ToBytes, base64ToUtf8, bytesToBase64, utf8ToBase64 } from '../lib/codec.mjs';
import { exampleContacts } from '../lib/examples.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const PHONE_LABELS = [['mobile', 'Mobile'], ['home', 'Home'], ['work', 'Work'], ['other', 'Other'], ['fax', 'Fax']];
const EMAIL_LABELS = [['home', 'Home'], ['work', 'Work'], ['other', 'Other']];

const state = {
  contacts: [],
  tombstones: [],
  photos: new Map(),
  settings: { github: {} },
  filter: 'all',
  query: '',
  selectedId: null,
  mode: 'view',
  editingNew: false,
  today: todayLocal(),
  formSnapshot: '',
  pendingPhoto: undefined,
  pendingPhotoUrl: '',
  removePhoto: false,
  merge: null,
};

let db;
let statusTimer;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

function byId(id) {
  return state.contacts.find((contact) => contact.id === id) || null;
}

function setStatus(message, isError = false) {
  const el = document.getElementById('status');
  el.textContent = message || '';
  el.classList.toggle('is-error', Boolean(isError && message));
  clearTimeout(statusTimer);
  if (message && !isError) statusTimer = setTimeout(() => { el.textContent = ''; }, 4500);
}

function ask(message, okLabel = 'Continue') {
  const dialog = document.getElementById('confirm-dialog');
  document.getElementById('confirm-text').textContent = message;
  document.getElementById('confirm-ok').textContent = okLabel;
  if (dialog.open) dialog.close();
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  });
}

function toneOf(name) {
  let hash = 0;
  for (const char of name) hash = (hash + char.charCodeAt(0)) % 4;
  return String(hash);
}

function photoUrl(id) {
  return state.photos.get(id)?.url || '';
}

function avatarHtml(contact, large = false) {
  const url = photoUrl(contact.id);
  const cls = large ? 'avatar-lg' : 'avatar';
  if (url) return `<span class="${cls}"><img src="${esc(url)}" alt=""></span>`;
  return `<span class="${cls}" data-tone="${toneOf(displayNameOf(contact))}">${esc(letterOf(contact))}</span>`;
}

function prettyDate(iso) {
  if (!parseIsoDate(iso)) return '';
  const [year, month, day] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)));
}

function dueBits(contact) {
  const status = reminderStatus(contact, state.today);
  const bits = [];
  if (status.reasons.includes('birthday')) {
    const days = status.birthday.daysUntil;
    bits.push({
      className: 'badge badge-bday',
      text: days === 0 ? 'Birthday today' : days === 1 ? 'Birthday tomorrow' : `Birthday in ${days} days`,
    });
  }
  if (status.followUp && status.followUp.daysUntil <= 7) {
    const days = status.followUp.daysUntil;
    let text = `Stay in touch in ${days} days`;
    if (days < 0) text = 'Overdue';
    else if (days === 0) text = 'Stay in touch today';
    else if (days === 1) text = 'Stay in touch tomorrow';
    bits.push({ className: 'badge', text });
  }
  return bits;
}

function mailHref(email) {
  const value = String(email || '').trim();
  if (!/^[^\s<>"]+@[^\s<>"]+$/.test(value)) return '';
  return `mailto:${value}`;
}

async function init() {
  bindStatic();
  applyTheme(localStorage.getItem('devistic-contacts-theme') || 'system', false);
  try {
    db = await openDatabase();
    state.settings.github = (await db.get('settings', 'github')) || {};
    await reload();
  } catch (error) {
    setStatus('This browser could not open local storage.', true);
    renderDetail();
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  window.addEventListener('focus', () => {
    const today = todayLocal();
    if (today !== state.today) {
      state.today = today;
      render();
    }
  });
}

async function reload() {
  for (const entry of state.photos.values()) URL.revokeObjectURL(entry.url);
  state.photos.clear();
  state.contacts = await db.getAll('contacts');
  state.tombstones = await db.getAll('tombstones');
  for (const [id, blob] of await db.entries('photos')) {
    if (blob instanceof Blob) state.photos.set(id, { blob, url: URL.createObjectURL(blob) });
  }
  if (state.selectedId && !byId(state.selectedId)) state.selectedId = null;
  render();
}

function render() {
  renderFilters();
  renderList();
  if (state.mode !== 'edit') renderDetail();
}

function counts() {
  const due = state.contacts.filter((contact) => reminderStatus(contact, state.today).dueThisWeek).length;
  const birthdays = state.contacts.filter((contact) => {
    const birthday = reminderStatus(contact, state.today).birthday;
    return birthday && birthday.daysUntil >= 0 && birthday.daysUntil <= 30;
  }).length;
  const dupes = findDuplicates(state.contacts);
  return {
    all: state.contacts.length,
    favourites: state.contacts.filter((contact) => contact.favourite).length,
    due,
    birthdays,
    duplicates: dupes.groups.length + dupes.possible.length,
  };
}

function renderFilters() {
  const tally = counts();
  for (const [key, value] of Object.entries(tally)) {
    const slot = document.querySelector(`[data-count="${key}"]`);
    if (slot) slot.textContent = String(value);
  }
  document.querySelectorAll('.filter').forEach((button) => {
    button.setAttribute('aria-pressed', button.dataset.filter === state.filter ? 'true' : 'false');
  });
  const host = document.getElementById('tag-list');
  host.replaceChildren();
  const tags = new Map();
  for (const contact of state.contacts) {
    for (const tag of contact.tags || []) tags.set(tag, (tags.get(tag) || 0) + 1);
  }
  for (const [tag, count] of [...tags.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tag-btn';
    button.dataset.filter = `tag:${tag}`;
    button.setAttribute('aria-pressed', state.filter === `tag:${tag}` ? 'true' : 'false');
    button.append(document.createTextNode(tag));
    const span = document.createElement('span');
    span.textContent = String(count);
    button.append(span);
    host.append(button);
  }
  const tools = document.getElementById('group-tools');
  const active = state.filter.startsWith('tag:') ? state.filter.slice(4) : '';
  tools.hidden = !active;
  if (active && tools.dataset.tag !== active) {
    tools.dataset.tag = active;
    document.getElementById('rename-group').value = active;
  }
  if (!active) delete tools.dataset.tag;
}

function visibleContacts() {
  let list = state.contacts.slice();
  if (state.filter === 'favourites') list = list.filter((contact) => contact.favourite);
  else if (state.filter === 'due') list = list.filter((contact) => reminderStatus(contact, state.today).dueThisWeek);
  else if (state.filter === 'birthdays') {
    list = list.filter((contact) => {
      const birthday = reminderStatus(contact, state.today).birthday;
      return birthday && birthday.daysUntil >= 0 && birthday.daysUntil <= 30;
    });
  } else if (state.filter.startsWith('tag:')) {
    const tag = state.filter.slice(4).toLowerCase();
    list = list.filter((contact) => (contact.tags || []).some((item) => item.toLowerCase() === tag));
  }
  list = list.filter((contact) => matchesQuery(contact, state.query));
  const byName = (a, b) => displayNameOf(a).localeCompare(displayNameOf(b), undefined, { sensitivity: 'base' });
  if (state.filter === 'due') list.sort((a, b) => dueSortKey(a, state.today) - dueSortKey(b, state.today) || byName(a, b));
  else list.sort(byName);
  return list;
}

function renderList() {
  const list = document.getElementById('contact-list');
  const dupes = document.getElementById('duplicate-list');
  const count = document.getElementById('list-count');
  if (state.filter === 'duplicates') {
    const found = findDuplicates(state.contacts);
    count.textContent = `${found.groups.length + found.possible.length} duplicate groups`;
    list.hidden = true;
    dupes.hidden = false;
    dupes.innerHTML = duplicateHtml(found);
    renderPrint(state.contacts.slice().sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b))));
    return;
  }
  const people = visibleContacts();
  count.textContent = `${people.length} ${people.length === 1 ? 'contact' : 'contacts'}`;
  list.hidden = false;
  dupes.hidden = true;
  if (!people.length) {
    list.innerHTML = `<p class="empty">${state.contacts.length ? 'No contacts match.' : 'No contacts yet. Create one, import a file, or load examples.'}</p>`;
  } else {
    list.innerHTML = people.map(personHtml).join('');
  }
  renderPrint(people);
}

function personHtml(contact) {
  const secondary = [contact.role, contact.organization].filter(Boolean).join(', ')
    || phoneDisplay(contact.phones?.[0])
    || contact.emails?.[0]?.value
    || '';
  const badges = dueBits(contact).map((bit) => `<span class="${bit.className}">${esc(bit.text)}</span>`).join('');
  const star = contact.favourite ? '★' : '☆';
  return `<div class="person${contact.id === state.selectedId ? ' is-selected' : ''}" data-id="${esc(contact.id)}">
    <button type="button" class="person-open" data-open="${esc(contact.id)}">
      ${avatarHtml(contact)}
      <span class="person-copy"><strong>${esc(displayNameOf(contact))}</strong><span>${esc(secondary)}</span>${badges ? `<span class="badges">${badges}</span>` : ''}</span>
    </button>
    <button type="button" class="star" data-star="${esc(contact.id)}" aria-pressed="${contact.favourite ? 'true' : 'false'}" aria-label="Favourite">${star}</button>
  </div>`;
}

function reasonText(reason) {
  if (reason === 'phone') return 'Same phone';
  if (reason === 'email') return 'Same email';
  if (reason === 'name-organization') return 'Same name and company';
  return 'Similar name';
}

function duplicateHtml(found) {
  const blocks = [];
  for (const group of found.groups) blocks.push(groupCard(group, false));
  for (const group of found.possible) blocks.push(groupCard(group, true));
  if (!blocks.length) return '<p class="empty">No duplicates found.</p>';
  return blocks.join('');
}

function groupCard(group, possible) {
  const reasons = [...new Set((group.links || []).map((link) => reasonText(link.reason)))];
  const people = group.ids.map((id) => byId(id)).filter(Boolean);
  const names = people.map((contact) => `<li><button type="button" class="btn" data-open="${esc(contact.id)}">${esc(displayNameOf(contact))}</button> <button type="button" class="btn btn-primary" data-keep="${esc(contact.id)}" data-ids="${esc(group.ids.join(','))}">Keep ${esc(displayNameOf(contact))}</button></li>`).join('');
  return `<article class="dup-card${possible ? ' possible' : ''}"><p><strong>${esc(reasons.join(' · ') || 'Possible duplicate')}</strong></p><ul class="contact-lines">${names}</ul></article>`;
}

function renderDetail() {
  const pane = document.getElementById('detail');
  if (state.mode === 'edit') {
    pane.innerHTML = editorHtml(state.draft);
    state.formSnapshot = snapshotForm();
    const field = document.getElementById('given-name');
    if (field && !state.pendingPhotoUrl) field.focus();
    return;
  }
  const contact = byId(state.selectedId);
  pane.innerHTML = contact ? viewHtml(contact) : '<p class="empty">Select a contact, or create one.</p>';
}

function viewHtml(contact) {
  const phones = (contact.phones || []).map((phone) => {
    const shown = phoneDisplay(phone) || phone.raw;
    const typed = phone.raw && phone.raw.replace(/\s+/g, '') !== shown.replace(/\s+/g, '')
      ? `<span class="as-typed">As typed: ${esc(phone.raw)}</span>` : '';
    const tel = telHref(phone);
    const wa = whatsappHref(phone);
    return `<li><strong>${esc(labelName(phone.label))}</strong> ${esc(shown)}${typed}
      <span class="row-actions">
        ${tel ? `<a class="btn btn-call" href="${esc(tel)}">Call</a>` : ''}
        ${wa ? `<a class="btn btn-wa" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}
      </span></li>`;
  }).join('');
  const emails = (contact.emails || []).map((email) => {
    const href = mailHref(email.value);
    return `<li><strong>${esc(labelName(email.label))}</strong> ${href ? `<a href="${esc(href)}">${esc(email.value)}</a>` : esc(email.value)}</li>`;
  }).join('');
  const address = formatAddress(contact.address);
  const bits = dueBits(contact).map((bit) => `<span class="${bit.className}">${esc(bit.text)}</span>`).join('');
  const tags = (contact.tags || []).map((tag) => `<span class="badge badge-tag">${esc(tag)}</span>`).join('');
  const mail = contact.emails?.[0] ? mailHref(contact.emails[0].value) : '';
  const call = telHref(contact.phones?.find((phone) => telHref(phone)) || null);
  return `<div class="detail-top">
      <button type="button" class="btn back" id="back-to-list">Back</button>
      <div class="identity">${avatarHtml(contact, true)}<div><h2 id="detail-name">${esc(displayNameOf(contact))}</h2><p class="meta">${esc([contact.role, contact.organization].filter(Boolean).join(', '))}</p></div></div>
    </div>
    <div class="badges">${bits}${tags}</div>
    <div class="actions">
      ${call ? `<a class="btn btn-call" href="${esc(call)}">Call</a>` : ''}
      ${mail ? `<a class="btn btn-mail" href="${esc(mail)}">Email</a>` : ''}
      <button type="button" class="btn" id="edit-contact">Edit</button>
      ${contact.cadence ? '<button type="button" class="btn" id="mark-contacted">Mark contacted</button>' : ''}
      <button type="button" class="btn" id="delete-contact">Delete</button>
    </div>
    ${phones ? `<h3>Phones</h3><ul class="contact-lines">${phones}</ul>` : ''}
    ${emails ? `<h3>Email</h3><ul class="contact-lines">${emails}</ul>` : ''}
    ${address ? `<h3>Address</h3><p>${esc(address)}</p>` : ''}
    ${contact.birthday ? `<h3>Birthday</h3><p>${esc(birthdayLabel(contact.birthday))}</p>` : ''}
    ${contact.cadence ? `<h3>Stay in touch</h3><p>${esc(contact.cadence)}. ${contact.lastContactedAt ? `Last contacted ${prettyDate(contact.lastContactedAt)}.` : 'Not marked yet.'}</p>` : ''}
    ${contact.notes ? `<h3>Notes</h3><p>${esc(contact.notes).replace(/\n/g, '<br>')}</p>` : ''}`;
}

function labelName(label) {
  const found = [...PHONE_LABELS, ...EMAIL_LABELS].find(([value]) => value === label);
  return found ? found[1] : 'Other';
}

function formatAddress(address) {
  if (!address) return '';
  return [address.street, address.city, address.region, address.postalCode, address.country].filter(Boolean).join(', ');
}

function birthdayLabel(value) {
  const full = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (full) return prettyDate(value);
  const monthDay = String(value).match(/^--(\d{2})-(\d{2})$/);
  if (!monthDay) return value;
  return `${Number(monthDay[2])} ${MONTHS[Number(monthDay[1]) - 1]}`;
}

function editorHtml(draft) {
  const contact = draft || normalizeContact({});
  const parts = birthdayParts(contact.birthday);
  const preview = state.removePhoto ? '' : (state.pendingPhotoUrl || photoUrl(contact.id));
  const avatar = preview
    ? `<span class="avatar-lg"><img src="${esc(preview)}" alt=""></span>`
    : `<span class="avatar-lg" data-tone="${toneOf(displayNameOf(contact) || 'A')}">${esc(letterOf(contact))}</span>`;
  return `<form id="contact-form" autocomplete="off">
    <div class="detail-top"><button type="button" class="btn back" id="back-to-list">Back</button><h2>${state.editingNew ? 'New contact' : 'Edit contact'}</h2></div>
    <div class="identity">${avatar}
      <div>
        <label for="photo-file">Photo</label>
        <input id="photo-file" name="photo" type="file" accept="image/*">
        <button type="button" class="btn" id="remove-photo">Remove photo</button>
      </div>
    </div>
    <div class="field-grid stack">
      ${field('given-name', 'givenName', 'Given name', contact.givenName)}
      ${field('family-name', 'familyName', 'Family name', contact.familyName)}
    </div>
    <div class="stack">${field('display-name', 'displayName', 'Name on card', contact.displayName)}</div>
    <details>
      <summary>More name details</summary>
      <div class="field-grid stack">
        ${field('', 'namePrefix', 'Prefix', contact.namePrefix)}
        ${field('', 'additionalName', 'Additional name', contact.additionalName)}
        ${field('', 'nameSuffix', 'Suffix', contact.nameSuffix)}
      </div>
    </details>
    <div class="field-grid stack">
      ${field('', 'organization', 'Company', contact.organization)}
      ${field('', 'role', 'Role', contact.role)}
    </div>
    <h3>Phones</h3>
    <div id="phone-rows">${(contact.phones || []).map((phone) => multiRow('phone', phone.label, phone.raw)).join('')}</div>
    <button type="button" class="btn" id="add-phone">Add phone</button>
    <h3>Email</h3>
    <div id="email-rows">${(contact.emails || []).map((email) => multiRow('email', email.label, email.value)).join('')}</div>
    <button type="button" class="btn" id="add-email">Add email</button>
    <details ${formatAddress(contact.address) ? 'open' : ''}>
      <summary>Address</summary>
      <div class="stack">
        ${field('', 'street', 'Street', contact.address?.street)}
        <div class="field-grid">
          ${field('', 'city', 'City', contact.address?.city)}
          ${field('', 'region', 'Region', contact.address?.region)}
          ${field('', 'postalCode', 'Postal code', contact.address?.postalCode)}
          ${field('', 'country', 'Country', contact.address?.country)}
        </div>
      </div>
    </details>
    <fieldset class="stack">
      <legend>Birthday</legend>
      <div class="field-grid">
        <label>Month <select name="bmonth"><option value="">—</option>${MONTHS.map((name, index) => `<option value="${String(index + 1).padStart(2, '0')}"${parts.month === String(index + 1).padStart(2, '0') ? ' selected' : ''}>${name}</option>`).join('')}</select></label>
        <label>Day <select name="bday"><option value="">—</option>${Array.from({ length: 31 }, (_, i) => {
          const day = String(i + 1).padStart(2, '0');
          return `<option value="${day}"${parts.day === day ? ' selected' : ''}>${i + 1}</option>`;
        }).join('')}</select></label>
        <label>Year <input name="byear" inputmode="numeric" maxlength="4" placeholder="Optional" value="${esc(parts.year)}"></label>
      </div>
    </fieldset>
    <label>Tags <input name="tags" value="${esc((contact.tags || []).join(', '))}" placeholder="Family, Work"></label>
    <label>Stay in touch
      <select name="cadence">
        <option value="">No reminder</option>
        ${['daily', 'weekly', 'monthly'].map((item) => `<option value="${item}"${contact.cadence === item ? ' selected' : ''}>${item[0].toUpperCase()}${item.slice(1)}</option>`).join('')}
      </select>
    </label>
    <p class="meta">${contact.lastContactedAt ? `Last contacted ${esc(prettyDate(contact.lastContactedAt))}.` : 'Not marked yet.'}</p>
    <label class="check"><input type="checkbox" name="favourite"${contact.favourite ? ' checked' : ''}> Favourite</label>
    <label>Notes <textarea name="notes">${esc(contact.notes || '')}</textarea></label>
    <div class="editor-actions">
      <button type="submit" class="btn btn-primary" id="save-contact">Save</button>
      <button type="button" class="btn" id="cancel-edit">Cancel</button>
    </div>
  </form>`;
}

function field(id, name, label, value) {
  const idAttr = id ? ` id="${id}"` : '';
  return `<label>${esc(label)} <input${idAttr} name="${name}" value="${esc(value || '')}"></label>`;
}

function multiRow(kind, label, value) {
  const labels = kind === 'phone' ? PHONE_LABELS : EMAIL_LABELS;
  const options = labels.map(([item, text]) => `<option value="${item}"${item === label ? ' selected' : ''}>${text}</option>`).join('');
  return `<div class="multi-row ${kind}-row"><select aria-label="${kind} type">${options}</select><input aria-label="${kind}" value="${esc(value || '')}" ${kind === 'phone' ? 'inputmode="tel"' : 'inputmode="email"'}><button type="button" class="btn" data-remove-row>Remove</button></div>`;
}

function birthdayParts(value) {
  const full = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (full) return { year: full[1], month: full[2], day: full[3] };
  const monthDay = String(value || '').match(/^--(\d{2})-(\d{2})$/);
  if (monthDay) return { year: '', month: monthDay[1], day: monthDay[2] };
  return { year: '', month: '', day: '' };
}

function formEl() {
  return document.getElementById('contact-form');
}

function readForm() {
  const form = formEl();
  if (!form) return null;
  const value = (name) => form.elements[name]?.value ?? '';
  const birthday = collectBirthday(form);
  const base = state.draft || {};
  return normalizeContact({
    ...base,
    namePrefix: value('namePrefix'),
    givenName: value('givenName'),
    additionalName: value('additionalName'),
    familyName: value('familyName'),
    nameSuffix: value('nameSuffix'),
    displayName: value('displayName'),
    organization: value('organization'),
    role: value('role'),
    phones: [...form.querySelectorAll('.phone-row')].map((row) => ({
      label: row.querySelector('select').value,
      raw: row.querySelector('input').value,
    })),
    emails: [...form.querySelectorAll('.email-row')].map((row) => ({
      label: row.querySelector('select').value,
      value: row.querySelector('input').value,
    })),
    address: {
      street: value('street'),
      city: value('city'),
      region: value('region'),
      postalCode: value('postalCode'),
      country: value('country'),
    },
    birthday: birthday.birthday,
    birthdayError: birthday.error,
    notes: value('notes'),
    tags: value('tags'),
    favourite: Boolean(form.elements.favourite?.checked),
    cadence: value('cadence'),
    hasPhoto: photoIntent(base),
  }, new Date());
}

function photoIntent(base) {
  if (state.removePhoto) return false;
  if (state.pendingPhoto) return true;
  return Boolean(base.hasPhoto);
}

function collectBirthday(form) {
  const month = form.elements.bmonth.value;
  const day = form.elements.bday.value;
  const year = form.elements.byear.value.trim();
  if (!month && !day && !year) return { birthday: '', error: '' };
  if (!month || !day) return { birthday: '', error: 'Choose both a month and a day.' };
  if (year && !/^\d{4}$/.test(year)) return { birthday: '', error: 'Enter a four-digit year, or leave it blank.' };
  const y = year ? Number(year) : 2024;
  if (Number(day) > daysInMonth(y, Number(month))) {
    return { birthday: '', error: year ? `${year} has no ${Number(day)} ${MONTHS[Number(month) - 1]}.` : 'That day is not in that month.' };
  }
  if (!year) return { birthday: `--${month}-${day}`, error: '' };
  return { birthday: `${year}-${month}-${day}`, error: '' };
}

function snapshotForm() {
  const data = readForm();
  if (!data) return '';
  const { updatedAt, createdAt, birthdayError, ...rest } = data;
  return JSON.stringify(rest);
}

function formDirty() {
  if (state.mode !== 'edit') return false;
  return snapshotForm() !== state.formSnapshot || state.pendingPhoto || state.removePhoto;
}

async function selectContact(id) {
  if (state.mode === 'edit' && state.draft?.id !== id && formDirty()) {
    const ok = await ask('Discard unsaved changes?');
    if (!ok) return;
  }
  state.selectedId = id;
  state.mode = 'view';
  state.editingNew = false;
  clearPhotoDraft();
  document.body.classList.add('show-detail');
  document.querySelectorAll('.person').forEach((el) => el.classList.toggle('is-selected', el.dataset.id === id));
  renderDetail();
}

function startCreate() {
  clearPhotoDraft();
  state.draft = normalizeContact({ createdOn: state.today });
  state.selectedId = state.draft.id;
  state.mode = 'edit';
  state.editingNew = true;
  document.body.classList.add('show-detail');
  renderDetail();
}

function startEdit() {
  const contact = byId(state.selectedId);
  if (!contact) return;
  clearPhotoDraft();
  state.draft = structuredClone(contact);
  state.mode = 'edit';
  state.editingNew = false;
  renderDetail();
}

async function cancelEdit() {
  if (formDirty()) {
    const ok = await ask('Discard unsaved changes?');
    if (!ok) return;
  }
  clearPhotoDraft();
  state.mode = 'view';
  if (state.editingNew) state.selectedId = null;
  state.editingNew = false;
  renderDetail();
}

async function saveEditor() {
  const form = formEl();
  const birthday = collectBirthday(form);
  if (birthday.error) {
    setStatus(birthday.error, true);
    return;
  }
  const contact = touch(readForm(), new Date());
  if (!hasIdentity(contact)) {
    setStatus('Add a name, company, phone, or email.', true);
    return;
  }
  contact.createdOn = state.draft.createdOn || state.today;
  contact.createdAt = state.draft.createdAt || contact.createdAt;
  if (state.removePhoto) {
    await db.del('photos', contact.id);
    const existing = state.photos.get(contact.id);
    if (existing) URL.revokeObjectURL(existing.url);
    state.photos.delete(contact.id);
    contact.hasPhoto = false;
  } else if (state.pendingPhoto) {
    await db.put('photos', state.pendingPhoto, contact.id);
    const existing = state.photos.get(contact.id);
    if (existing) URL.revokeObjectURL(existing.url);
    state.photos.set(contact.id, { blob: state.pendingPhoto, url: URL.createObjectURL(state.pendingPhoto) });
    contact.hasPhoto = true;
  }
  await db.put('contacts', contact);
  const index = state.contacts.findIndex((item) => item.id === contact.id);
  if (index === -1) state.contacts.push(contact);
  else state.contacts[index] = contact;
  state.selectedId = contact.id;
  state.mode = 'view';
  state.editingNew = false;
  clearPhotoDraft();
  setStatus('Saved.');
  render();
}

function clearPhotoDraft() {
  if (state.pendingPhotoUrl) URL.revokeObjectURL(state.pendingPhotoUrl);
  state.pendingPhoto = undefined;
  state.pendingPhotoUrl = '';
  state.removePhoto = false;
}

async function toggleStar(id) {
  const contact = byId(id);
  if (!contact) return;
  contact.favourite = !contact.favourite;
  const saved = touch(contact);
  await db.put('contacts', saved);
  const index = state.contacts.findIndex((item) => item.id === id);
  state.contacts[index] = saved;
  render();
}

async function markContacted() {
  const contact = byId(state.selectedId);
  if (!contact) return;
  const saved = touch({ ...contact, lastContactedAt: state.today });
  await db.put('contacts', saved);
  const index = state.contacts.findIndex((item) => item.id === contact.id);
  state.contacts[index] = saved;
  setStatus('Marked as contacted today.');
  render();
}

async function deleteContact(id) {
  const contact = byId(id);
  if (!contact) return;
  const ok = await ask(`Delete ${displayNameOf(contact)} from this device?`, 'Delete');
  if (!ok) return;
  await db.del('contacts', id);
  await db.del('photos', id);
  const photo = state.photos.get(id);
  if (photo) URL.revokeObjectURL(photo.url);
  state.photos.delete(id);
  state.contacts = state.contacts.filter((item) => item.id !== id);
  const tombstone = { id, deletedAt: new Date().toISOString() };
  state.tombstones.push(tombstone);
  await db.put('tombstones', tombstone);
  state.selectedId = null;
  state.mode = 'view';
  document.body.classList.remove('show-detail');
  setStatus('Deleted.');
  render();
}

async function renameGroup() {
  const from = state.filter.startsWith('tag:') ? state.filter.slice(4) : '';
  const to = document.getElementById('rename-group').value.trim();
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) return;
  for (const contact of state.contacts) {
    if (!(contact.tags || []).some((tag) => tag.toLowerCase() === from.toLowerCase())) continue;
    const tags = contact.tags.filter((tag) => tag.toLowerCase() !== from.toLowerCase() && tag.toLowerCase() !== to.toLowerCase());
    tags.push(to);
    const saved = touch({ ...contact, tags });
    await db.put('contacts', saved);
    const index = state.contacts.findIndex((item) => item.id === contact.id);
    state.contacts[index] = saved;
  }
  state.filter = `tag:${to}`;
  setStatus(`Renamed ${from} to ${to}.`);
  render();
}

async function removeGroup() {
  const tag = state.filter.startsWith('tag:') ? state.filter.slice(4) : '';
  if (!tag) return;
  const ok = await ask(`Remove the group “${tag}” from every contact?`, 'Remove');
  if (!ok) return;
  for (const contact of state.contacts) {
    if (!(contact.tags || []).some((item) => item.toLowerCase() === tag.toLowerCase())) continue;
    const saved = touch({ ...contact, tags: contact.tags.filter((item) => item.toLowerCase() !== tag.toLowerCase()) });
    await db.put('contacts', saved);
    const index = state.contacts.findIndex((item) => item.id === contact.id);
    state.contacts[index] = saved;
  }
  state.filter = 'all';
  setStatus(`Removed ${tag}.`);
  render();
}

function renderPrint(people) {
  const sheet = document.getElementById('print-sheet');
  const rows = (people || []).map((contact) => `<article class="print-person"><h2>${esc(displayNameOf(contact))}${contact.favourite ? ' ★' : ''}</h2><p>${esc([contact.role, contact.organization].filter(Boolean).join(', '))}</p><p>${esc((contact.phones || []).map((phone) => `${phone.raw}${phone.e164 ? ` (${phone.e164})` : ''}`).join(' · '))}</p><p>${esc((contact.emails || []).map((email) => email.value).join(' · '))}</p><p>${esc(formatAddress(contact.address))}</p><p>${esc((contact.tags || []).join(', '))}</p></article>`).join('');
  sheet.innerHTML = `<h1>Contacts</h1><p>${esc(state.today)}</p>${rows}`;
}

function downloadFile(filename, mime, text) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type || 'image/jpeg'};base64,${bytesToBase64(bytes)}`;
}

function dataUrlToBlob(dataUrl) {
  const match = String(dataUrl).match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
  if (!match) throw new Error('A photo in the backup could not be read.');
  const mime = match[1] || 'image/jpeg';
  const bytes = match[2] ? base64ToBytes(match[3]) : new TextEncoder().encode(decodeURIComponent(match[3]));
  return new Blob([bytes], { type: mime });
}

async function collectBackup() {
  const contacts = [];
  for (const contact of state.contacts) {
    const copy = structuredClone(contact);
    const photo = state.photos.get(contact.id);
    if (photo?.blob) {
      copy.photo = { mime: photo.blob.type || 'image/jpeg', dataUrl: await blobToDataUrl(photo.blob) };
      copy.hasPhoto = true;
    }
    contacts.push(copy);
  }
  return buildBackup(contacts, state.tombstones);
}

async function exportJson(passphrase) {
  const backup = await collectBackup();
  const payload = passphrase ? await encryptBackup(backup, passphrase) : backup;
  downloadFile('contacts-backup.json', 'application/json', backupToJson(payload));
  setStatus(passphrase ? 'Downloaded an encrypted JSON backup.' : 'Downloaded a JSON backup.');
}

async function exportVcard() {
  const cards = [];
  for (const contact of state.contacts) {
    const card = structuredClone(contact);
    const photo = state.photos.get(contact.id);
    if (photo?.blob) {
      const url = await blobToDataUrl(photo.blob);
      const match = String(url).match(/^data:([^;]+);base64,(.+)$/);
      if (match) card.photo = { mime: match[1], base64: match[2] };
    }
    cards.push(card);
  }
  downloadFile('contacts.vcf', 'text/vcard', serializeVCards(cards));
  setStatus('Downloaded a vCard file.');
}

function exportCsv() {
  downloadFile('contacts.csv', 'text/csv', serializeCsv(state.contacts));
  setStatus('Downloaded a CSV file.');
}

function detectKind(name, text) {
  const trimmed = text.trimStart();
  const lower = name.toLowerCase();
  if (lower.endsWith('.vcf') || lower.endsWith('.vcard') || trimmed.startsWith('BEGIN:VCARD')) return 'vcard';
  if (lower.endsWith('.json') || trimmed.startsWith('{')) return 'json';
  return 'csv';
}

async function importFile(mode) {
  const file = document.getElementById('import-file').files?.[0];
  if (!file) throw new Error('Choose a file.');
  const text = await file.text();
  const kind = detectKind(file.name, text);
  if (kind === 'json') {
    let value = jsonToBackup(text);
    if (isEncryptedEnvelope(value)) value = await decryptBackup(value, document.getElementById('import-pass').value);
    if (mode === 'replace') {
      const ok = await ask('Replace every contact on this device with this file?', 'Replace');
      if (!ok) return;
    }
    await applyBackup(value, mode);
    document.getElementById('import-dialog').close();
    setStatus(mode === 'replace' ? 'Replaced contacts from the file.' : 'Merged the JSON backup.');
    return;
  }
  if (mode === 'replace') throw new Error('Replace all is for a JSON backup. vCard and CSV add contacts.');
  if (kind === 'vcard') {
    const parsed = parseVCards(text);
    const photos = new Map();
    const contacts = parsed.contacts.map((card) => {
      const contact = normalizeContact({ ...card, hasPhoto: Boolean(card.photo) });
      if (card.photo?.base64) photos.set(contact.id, new Blob([base64ToBytes(card.photo.base64)], { type: card.photo.mime || 'image/jpeg' }));
      return contact;
    }).filter(hasIdentity);
    await applyBackup({ contacts: contactsWithPhotos(contacts, photos), tombstones: [] }, 'merge');
    document.getElementById('import-dialog').close();
    setStatus(`Imported ${contacts.length} vCard contacts.${parsed.warnings.length ? ` ${parsed.warnings[0]}` : ''}`);
    return;
  }
  const parsed = parseCsv(text);
  const contacts = parsed.contacts.map((card) => normalizeContact(card)).filter(hasIdentity);
  await applyBackup({ contacts, tombstones: [] }, 'merge');
  document.getElementById('import-dialog').close();
  setStatus(`Imported ${contacts.length} CSV contacts.`);
}

function contactsWithPhotos(contacts, photos) {
  return contacts.map((contact) => {
    const blob = photos.get(contact.id);
    if (!blob) return contact;
    return { ...contact, _blob: blob };
  });
}

async function applyBackup(backup, mode) {
  const photos = new Map();
  const contacts = [];
  for (const raw of backup.contacts || []) {
    let blob = raw._blob || null;
    const photo = raw.photo;
    const contact = normalizeContact({ ...raw, hasPhoto: Boolean(raw.hasPhoto || blob || photo?.dataUrl || photo?.base64) });
    if (!hasIdentity(contact)) continue;
    if (!blob && photo?.dataUrl) blob = dataUrlToBlob(photo.dataUrl);
    else if (!blob && photo?.base64 && photo.base64.length > 16) blob = new Blob([base64ToBytes(photo.base64)], { type: photo.mime || 'image/jpeg' });
    if (blob) photos.set(contact.id, blob);
    contacts.push(contact);
  }
  const tombstones = (backup.tombstones || []).filter((item) => item?.id);
  if (mode === 'replace') {
    const replaced = replaceBackup({ contacts, tombstones });
    await db.clear('contacts');
    await db.clear('photos');
    await db.clear('tombstones');
    for (const contact of replaced.contacts) await db.put('contacts', contact);
    for (const item of replaced.tombstones) await db.put('tombstones', item);
    for (const contact of replaced.contacts) {
      if (contact.hasPhoto && photos.has(contact.id)) await db.put('photos', photos.get(contact.id), contact.id);
    }
  } else {
    const merged = mergeBackups(state.contacts, state.tombstones, { contacts, tombstones });
    const previous = new Map(state.contacts.map((contact) => [contact.id, contact]));
    const incoming = new Map(contacts.map((contact) => [contact.id, contact]));
    const alive = new Set(merged.contacts.map((contact) => contact.id));
    for (const prior of state.contacts) {
      if (!alive.has(prior.id)) {
        await db.del('contacts', prior.id);
        await db.del('photos', prior.id);
      }
    }
    for (const contact of merged.contacts) {
      await db.put('contacts', contact);
      const prior = previous.get(contact.id);
      const next = incoming.get(contact.id);
      const incomingWins = next && String(next.updatedAt || '') >= String(prior?.updatedAt || '');
      if (!incomingWins) continue;
      if (photos.has(contact.id)) await db.put('photos', photos.get(contact.id), contact.id);
      else if (!contact.hasPhoto) await db.del('photos', contact.id);
    }
    await db.clear('tombstones');
    for (const item of merged.tombstones) await db.put('tombstones', item);
  }
  await reload();
}

async function filePayload(passphrase) {
  const backup = await collectBackup();
  const payload = passphrase ? await encryptBackup(backup, passphrase) : backup;
  return backupToJson(payload);
}

async function chooseSyncFile() {
  if (!window.showSaveFilePicker) throw new Error('This browser cannot keep a chosen file. Download the JSON instead.');
  const handle = await window.showSaveFilePicker({
    suggestedName: 'contacts-backup.json',
    types: [{ description: 'JSON backup', accept: { 'application/json': ['.json'] } }],
  });
  await db.put('handles', handle, 'backup');
  await refreshFileLabel();
  setStatus(`Sync file set to ${handle.name}.`);
}

async function withHandle() {
  const handle = await db.get('handles', 'backup');
  if (!handle) throw new Error('Choose a sync file first.');
  if (handle.requestPermission) {
    const perm = await handle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error('File permission was not granted.');
  }
  return handle;
}

async function writeSyncFile() {
  const handle = await withHandle();
  const text = await filePayload(document.getElementById('file-pass').value);
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
  setStatus(`Wrote ${handle.name}.`);
}

async function readSyncFile() {
  const handle = await withHandle();
  const file = await handle.getFile();
  let value = jsonToBackup(await file.text());
  if (isEncryptedEnvelope(value)) value = await decryptBackup(value, document.getElementById('file-pass').value);
  await applyBackup(value, 'merge');
  setStatus(`Merged ${handle.name}.`);
}

async function refreshFileLabel() {
  const handle = db ? await db.get('handles', 'backup') : null;
  const el = document.getElementById('file-handle-name');
  el.textContent = handle?.name ? `Sync file: ${handle.name}` : 'No sync file chosen.';
  document.getElementById('choose-sync-file').hidden = !window.showSaveFilePicker;
}

function githubFromForm() {
  const saved = state.settings.github || {};
  const typed = document.getElementById('gh-token').value.trim();
  const token = typed || saved.token || '';
  const target = assertRepoPath({
    owner: document.getElementById('gh-owner').value,
    repo: document.getElementById('gh-repo').value,
    branch: document.getElementById('gh-branch').value,
    path: document.getElementById('gh-path').value,
  });
  return { token, ...target, passphrase: document.getElementById('gh-pass').value };
}

async function saveGithubSettings() {
  const github = githubFromForm();
  state.settings.github = {
    token: github.token,
    owner: github.owner,
    repo: github.repo,
    branch: github.branch,
    path: github.path,
  };
  await db.put('settings', state.settings.github, 'github');
  fillGithubForm();
}

function fillGithubForm() {
  const github = state.settings.github || {};
  document.getElementById('gh-owner').value = github.owner || '';
  document.getElementById('gh-repo').value = github.repo || '';
  document.getElementById('gh-branch').value = github.branch || 'main';
  document.getElementById('gh-path').value = github.path || 'contacts/backup.json';
  document.getElementById('gh-token').value = '';
  document.getElementById('gh-token-state').textContent = github.token
    ? 'A token is saved in this browser. It is not encrypted. Leave the token box empty to keep it.'
    : 'No token saved.';
}

async function githubError(response) {
  if (response.status === 401 || response.status === 403) return 'GitHub refused the token.';
  try {
    const body = await response.json();
    if (body?.message) return body.message;
  } catch { /* status only */ }
  return `GitHub returned ${response.status}.`;
}

async function pushGithub() {
  const github = githubFromForm();
  if (!github.token) throw new Error('Enter a GitHub token.');
  await saveGithubSettings();
  const backup = await collectBackup();
  const payload = github.passphrase ? await encryptBackup(backup, github.passphrase) : backup;
  const text = backupToJson(payload);
  assertBackupSize(text);
  const headers = githubHeaders(github.token);
  const existing = await fetch(contentsUrl(github), { headers });
  let sha = '';
  if (existing.status === 200) sha = (await existing.json()).sha;
  else if (existing.status !== 404) throw new Error(await githubError(existing));
  const put = await fetch(contentsUrl(github), {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(putBody({
      message: 'Update contacts backup',
      contentBase64: utf8ToBase64(text),
      sha,
      branch: github.branch,
    })),
  });
  if (!put.ok) throw new Error(await githubError(put));
  setStatus('Pushed to GitHub.');
}

async function pullGithub(mode) {
  const github = githubFromForm();
  if (!github.token) throw new Error('Enter a GitHub token.');
  if (mode === 'replace') {
    const ok = await ask('Replace every contact on this device with the GitHub file?', 'Replace');
    if (!ok) return;
  }
  await saveGithubSettings();
  const response = await fetch(contentsUrl(github), { headers: githubHeaders(github.token) });
  if (response.status === 404) throw new Error('No backup file was found at that path.');
  if (!response.ok) throw new Error(await githubError(response));
  const body = await response.json();
  let value = jsonToBackup(base64ToUtf8(body.content));
  if (isEncryptedEnvelope(value)) value = await decryptBackup(value, github.passphrase);
  await applyBackup(value, mode);
  setStatus(mode === 'replace' ? 'Replaced contacts from GitHub.' : 'Merged contacts from GitHub.');
}

async function loadExamples() {
  if (state.contacts.length) {
    const ok = await ask('Load the example people? Matching example ids are replaced. Your other contacts stay.');
    if (!ok) return;
  }
  const examples = exampleContacts(state.today);
  for (const contact of examples) await db.put('contacts', contact);
  await reload();
  setStatus('Loaded example contacts. They are fictional.');
}

async function wipeData() {
  const ok = await ask('Delete all contacts on this device? A GitHub or file backup is not deleted.', 'Delete all');
  if (!ok) return;
  await db.clear('contacts');
  await db.clear('photos');
  await db.clear('tombstones');
  state.selectedId = null;
  state.mode = 'view';
  await reload();
  setStatus('Deleted all contacts on this device.');
}

function openMerge(keepId, ids) {
  const keep = byId(keepId);
  const others = ids.filter((id) => id !== keepId).map(byId).filter(Boolean);
  if (!keep || !others.length) return;
  state.merge = { keepId, ids };
  const { contact } = mergeMany(keep, others);
  const preview = document.getElementById('merge-preview');
  preview.replaceChildren();
  const intro = document.createElement('p');
  intro.textContent = `Keep ${displayNameOf(keep)} and fold in ${others.map((item) => displayNameOf(item)).join(', ')}.`;
  const detail = document.createElement('p');
  detail.textContent = [
    displayNameOf(contact),
    contact.organization,
    (contact.phones || []).map((phone) => phone.raw).join(', '),
    (contact.emails || []).map((email) => email.value).join(', '),
    (contact.tags || []).join(', '),
  ].filter(Boolean).join(' · ');
  preview.append(intro, detail);
  document.getElementById('merge-dialog').showModal();
}

async function confirmMerge() {
  if (!state.merge) return;
  const { keepId, ids } = state.merge;
  const keep = byId(keepId);
  const others = ids.filter((id) => id !== keepId).map(byId).filter(Boolean);
  const { contact, removedIds, photoFromId } = mergeMany(keep, others, new Date().toISOString());
  if (!keep.hasPhoto && photoFromId && state.photos.get(photoFromId)?.blob) {
    const blob = state.photos.get(photoFromId).blob;
    await db.put('photos', blob, keepId);
    contact.hasPhoto = true;
  }
  await db.put('contacts', contact);
  for (const id of removedIds) {
    await db.del('contacts', id);
    await db.del('photos', id);
    const tombstone = { id, deletedAt: new Date().toISOString() };
    await db.put('tombstones', tombstone);
  }
  document.getElementById('merge-dialog').close();
  state.merge = null;
  state.selectedId = keepId;
  state.mode = 'view';
  await reload();
  setStatus('Merged contacts.');
}

function applyTheme(choice, persist = true) {
  const dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.themeChoice = choice;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = dark ? '#0F172A' : '#1E293B';
  for (const button of document.querySelectorAll('.theme button')) {
    button.setAttribute('aria-pressed', button.dataset.theme === choice ? 'true' : 'false');
  }
  if (persist) localStorage.setItem('devistic-contacts-theme', choice);
}

function bindStatic() {
  document.getElementById('search').addEventListener('input', (event) => {
    state.query = event.target.value;
    renderList();
  });
  document.querySelector('.theme').addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme]');
    if (button) applyTheme(button.dataset.theme);
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if ((localStorage.getItem('devistic-contacts-theme') || 'system') === 'system') applyTheme('system', false);
  });
  document.getElementById('filters-toggle').addEventListener('click', () => {
    const open = document.body.classList.toggle('nav-open');
    document.getElementById('filters-toggle').setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.getElementById('sidebar').addEventListener('click', (event) => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    state.filter = button.dataset.filter;
    renderFilters();
    renderList();
  });
  document.getElementById('new-contact').addEventListener('click', startCreate);
  document.getElementById('load-examples').addEventListener('click', () => guard(loadExamples));
  document.getElementById('rename-group-btn').addEventListener('click', () => guard(renameGroup));
  document.getElementById('remove-group-btn').addEventListener('click', () => guard(removeGroup));
  document.getElementById('print-list').addEventListener('click', () => window.print());
  document.querySelector('.menu').addEventListener('click', (event) => {
    if (event.target.closest('button')) document.querySelector('.menu').open = false;
  });
  document.getElementById('contact-list').addEventListener('click', (event) => {
    const star = event.target.closest('[data-star]');
    if (star) {
      guard(() => toggleStar(star.dataset.star));
      return;
    }
    const open = event.target.closest('[data-open]');
    if (open) guard(() => selectContact(open.dataset.open));
  });
  document.getElementById('duplicate-list').addEventListener('click', (event) => {
    const keep = event.target.closest('[data-keep]');
    if (keep) {
      openMerge(keep.dataset.keep, keep.dataset.ids.split(','));
      return;
    }
    const open = event.target.closest('[data-open]');
    if (open) guard(() => selectContact(open.dataset.open));
  });
  document.getElementById('detail').addEventListener('click', (event) => {
    const target = event.target;
    if (target.id === 'back-to-list') {
      if (state.mode === 'edit') guard(cancelEdit);
      else document.body.classList.remove('show-detail');
    } else if (target.id === 'cancel-edit') guard(cancelEdit);
    else if (target.id === 'edit-contact') startEdit();
    else if (target.id === 'delete-contact') guard(() => deleteContact(state.selectedId));
    else if (target.id === 'mark-contacted') guard(markContacted);
    else if (target.id === 'add-phone') document.getElementById('phone-rows').insertAdjacentHTML('beforeend', multiRow('phone', 'mobile', ''));
    else if (target.id === 'add-email') document.getElementById('email-rows').insertAdjacentHTML('beforeend', multiRow('email', 'home', ''));
    else if (target.id === 'remove-photo') {
      const snapshot = state.formSnapshot;
      state.draft = readForm();
      state.removePhoto = true;
      state.pendingPhoto = undefined;
      if (state.pendingPhotoUrl) URL.revokeObjectURL(state.pendingPhotoUrl);
      state.pendingPhotoUrl = '';
      renderDetail();
      state.formSnapshot = snapshot;
    } else if (target.dataset?.removeRow) target.closest('.multi-row')?.remove();
  });
  document.getElementById('detail').addEventListener('change', (event) => {
    if (event.target.id !== 'photo-file' || !event.target.files?.[0]) return;
    guard(async () => {
      const blob = await compressImage(event.target.files[0]);
      if (state.pendingPhotoUrl) URL.revokeObjectURL(state.pendingPhotoUrl);
      state.pendingPhoto = blob;
      state.pendingPhotoUrl = URL.createObjectURL(blob);
      state.removePhoto = false;
      const snapshot = state.formSnapshot;
      const draft = readForm();
      state.draft = draft;
      state.formSnapshot = snapshot;
      renderDetail();
      state.formSnapshot = snapshot;
    });
  });
  document.getElementById('detail').addEventListener('submit', (event) => {
    if (event.target.id !== 'contact-form') return;
    event.preventDefault();
    guard(saveEditor);
  });
  document.getElementById('import-open').addEventListener('click', () => document.getElementById('import-dialog').showModal());
  document.getElementById('export-open').addEventListener('click', () => document.getElementById('export-dialog').showModal());
  document.getElementById('sync-open').addEventListener('click', () => {
    fillGithubForm();
    guard(refreshFileLabel);
    document.getElementById('sync-dialog').showModal();
  });
  document.getElementById('import-merge').addEventListener('click', () => guard(() => importFile('merge')));
  document.getElementById('import-replace').addEventListener('click', () => guard(() => importFile('replace')));
  document.getElementById('export-vcf').addEventListener('click', () => guard(exportVcard));
  document.getElementById('export-csv').addEventListener('click', () => guard(exportCsv));
  document.getElementById('export-json').addEventListener('click', () => guard(() => exportJson(document.getElementById('export-pass').value)));
  document.getElementById('download-json').addEventListener('click', () => guard(() => exportJson(document.getElementById('file-pass').value)));
  document.getElementById('choose-sync-file').addEventListener('click', () => guard(chooseSyncFile));
  document.getElementById('write-sync-file').addEventListener('click', () => guard(writeSyncFile));
  document.getElementById('read-sync-file').addEventListener('click', () => guard(readSyncFile));
  document.getElementById('gh-save').addEventListener('click', () => guard(async () => { await saveGithubSettings(); setStatus('Saved GitHub settings on this device.'); }));
  document.getElementById('gh-forget').addEventListener('click', () => guard(async () => {
    state.settings.github = { ...(state.settings.github || {}), token: '' };
    await db.put('settings', state.settings.github, 'github');
    fillGithubForm();
    setStatus('Forgot the GitHub token.');
  }));
  document.getElementById('gh-push').addEventListener('click', () => guard(pushGithub));
  document.getElementById('gh-pull').addEventListener('click', () => guard(() => pullGithub('merge')));
  document.getElementById('gh-replace').addEventListener('click', () => guard(() => pullGithub('replace')));
  document.getElementById('wipe-data').addEventListener('click', () => guard(wipeData));
  document.getElementById('merge-confirm').addEventListener('click', () => guard(confirmMerge));
  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && !/input|textarea|select/i.test(event.target.tagName)) {
      event.preventDefault();
      document.getElementById('search').focus();
    }
  });
}

async function compressImage(file) {
  if (!String(file.type || '').startsWith('image/')) throw new Error('Use a JPEG, PNG, or WebP photo.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This photo format is not supported. Use JPEG or PNG.');
  }
  const max = 512;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72));
  if (!blob) throw new Error('The photo could not be compressed.');
  return blob;
}

function guard(fn) {
  Promise.resolve().then(fn).catch((error) => {
    setStatus(error?.message || 'Something went wrong.', true);
  });
}

init();
