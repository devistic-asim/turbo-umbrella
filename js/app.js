import { base64Length, bytesToBase64, isLargeBase64 } from './base64.js';
import { buildBackup, buildZipEntries, parseBackup } from './backup.js';
import { buildZip } from './zip.js';
import * as db from './db.js';
import { parseDataUriOrBase64, useSnippets } from './data-uri.js';
import {
  downloadName, formatBytes, formatCount, formatDay, formatMonth, loadToolOptions,
  newId, prettyName, saveToolOptions, sniffImage, startOfDay, startOfMonth, startOfWeek,
  toLocalInput,
} from './format.js';
import { ensureFolderPermission, folderSyncSupported, pickFolder, pullFolder, pushFolder } from './folder-sync.js';
import { pullGitHub, pushGitHub } from './github-sync.js';
import { applyI18n, getLang, initLang, setLang, t } from './i18n.js';
import { prepareImage } from './prepare-image.js';
import { applyTheme, bindSystemTheme, themeChoice } from './theme.js';

const $ = (selector) => document.querySelector(selector);
const state = {
  images: [],
  albums: [],
  view: 'gallery',
  query: '',
  group: 'day',
  selectedId: null,
  albumId: null,
  renaming: null,
  review: [],
  urls: new Map(),
  filling: false,
  tokenSaved: false,
  folderHandle: null,
  pendingImport: null,
  decoded: null,
  decodedUrl: '',
  saving: false,
};

const NOTES = {
  KEPT: 'metadataKept',
  REMOVED: 'metadataRemoved',
  CLEAN: 'metadataClean',
  REENCODED: 'metadataReencoded',
  UNSTRIPPABLE: 'metadataUnstrippable',
};

function h(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = String(value);
      else if (key === 'checked' || key === 'disabled') node[key] = !!value;
      else node.setAttribute(key, value === true ? '' : String(value));
    }
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 3600);
}

function messageFor(error) {
  const code = error && (error.code || error.name || error.message);
  const map = {
    NOT_IMAGE: 'notImage',
    UNREADABLE: 'unreadable',
    ENCODE_FAILED: 'encodeFailed',
    BAD_BACKUP: 'badBackup',
    BAD_BASE64: 'badPayload',
    BAD_DATA_URI: 'badPayload',
    EMPTY: 'badPayload',
    BAD_IMAGE: 'badImageInBackup',
    BAD_LIBRARY: 'badLibrary',
    BAD_TARGET: 'badTarget',
    OFFLINE: 'offline',
    NEED_PASS: 'needPass',
    DECRYPT_FAILED: 'decryptFail',
    NOT_ENCRYPTED: 'decryptFail',
    MISSING_BRANCH: 'githubBranch',
    EMPTY_REMOTE: 'githubEmpty',
    EMPTY_LIBRARY: 'noPicturesSync',
    TOO_BIG: 'tooBig',
    QuotaExceededError: 'quota',
    STORAGE: 'storage',
    NotAllowedError: 'folderPerm',
    NotFoundError: 'badLibrary',
  };
  if (error && error.status === 401) return t('githubAuth');
  if (error && error.status === 403) return /rate limit/i.test(error.message || '') ? t('githubRate') : t('githubAuth');
  if (error && error.status === 404) return t('githubMissing');
  if (map[code]) return t(map[code]);
  if (error && error.message && error.message.length < 160 && !/token|bearer|ghp_|github_pat_/i.test(error.message)) return error.message;
  return t('storage');
}

function optionsFromForm() {
  return {
    format: $('#format').value,
    quality: Number($('#quality').value),
    maxEdge: Number($('#max-edge').value),
    stripExif: $('#strip').checked,
  };
}

function syncOptionLabels() {
  const options = optionsFromForm();
  const resizing = options.maxEdge > 0;
  const lossless = options.format === 'image/png' || (options.format === 'original' && !resizing);
  $('#quality').disabled = lossless;
  $('#quality-out').textContent = lossless ? t('notUsed') : options.quality.toFixed(2);
  $('#edge-out').textContent = options.maxEdge ? String(options.maxEdge) : t('original');
  const labels = { 'image/webp': 'WebP', 'image/jpeg': 'JPEG', 'image/png': 'PNG', original: t('original') };
  for (const option of $('#format').options) option.textContent = labels[option.value] || option.value;
  saveToolOptions(options);
}

function restoreOptions() {
  const options = loadToolOptions();
  $('#format').value = options.format;
  $('#quality').value = String(options.quality);
  $('#max-edge').value = String(options.maxEdge);
  $('#strip').checked = options.stripExif;
  syncOptionLabels();
}

function urlFor(image) {
  let url = state.urls.get(image.id);
  if (!url) {
    url = URL.createObjectURL(image.blob);
    state.urls.set(image.id, url);
  }
  return url;
}

function matches(image) {
  const query = state.query.trim().toLowerCase();
  if (!query) return true;
  const album = state.albums.find((item) => item.id === image.albumId);
  const hay = [image.name, image.notes, album ? album.name : '', ...(image.tags || [])].join('\n').toLowerCase();
  return hay.includes(query);
}

function sorted(images) {
  return [...images].sort((a, b) => b.createdAt - a.createdAt || String(b.id).localeCompare(String(a.id)));
}

function picturesFor(view) {
  return sorted(state.images.filter((image) => (view === 'favourites' ? image.favourite : true) && matches(image)));
}

function exportSet() {
  if (state.view === 'favourites') return picturesFor('favourites');
  if (state.view === 'albums' && state.albumId) {
    return sorted(state.images.filter((image) => image.albumId === state.albumId && matches(image)));
  }
  return picturesFor('gallery');
}

function albumsFor(images) {
  const ids = new Set(images.map((image) => image.albumId).filter(Boolean));
  return state.albums.filter((album) => ids.has(album.id));
}

function card(image) {
  return h('article', { class: 'card' },
    h('button', { class: 'thumb', type: 'button', 'data-open': image.id, 'aria-label': t('openPicture') },
      h('img', { src: urlFor(image), alt: image.name, loading: 'lazy' })),
    h('div', { class: 'card-meta' },
      h('button', {
        class: image.favourite ? 'star on' : 'star',
        type: 'button',
        'data-star': image.id,
        'aria-pressed': image.favourite ? 'true' : 'false',
        'aria-label': t('favourite'),
        text: '★',
      }),
      h('div', {},
        h('h3', { text: image.name }),
        h('p', { text: `${formatDay(image.createdAt)} · ${formatBytes(image.blob.size)}` }))));
}

function renderCards(host, images, emptyKey) {
  host.replaceChildren();
  if (!images.length) {
    host.append(h('p', { class: 'empty', text: t(emptyKey) }));
    return;
  }
  const grid = h('div', { class: 'grid' });
  for (const image of images) grid.append(card(image));
  host.append(grid);
}

function renderTimeline(images) {
  const host = $('#timeline');
  host.replaceChildren();
  if (!images.length) {
    host.append(h('p', { class: 'empty', text: t('empty') }));
    return;
  }
  const groups = new Map();
  for (const image of images) {
    const key = state.group === 'month' ? startOfMonth(image.createdAt) : state.group === 'week' ? startOfWeek(image.createdAt) : startOfDay(image.createdAt);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(image);
  }
  const today = startOfDay(Date.now());
  const yesterdayDate = new Date(today);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = yesterdayDate.getTime();
  for (const key of [...groups.keys()].sort((a, b) => b - a)) {
    let label = formatDay(key);
    if (state.group === 'day' && key === today) label = t('today');
    else if (state.group === 'day' && key === yesterday) label = t('yesterday');
    else if (state.group === 'week') label = t('weekOf', { date: formatDay(key) });
    else if (state.group === 'month') label = formatMonth(key);
    const grid = h('div', { class: 'grid' });
    for (const image of groups.get(key)) grid.append(card(image));
    host.append(h('section', { class: 'group' }, h('h2', { text: label }), grid));
  }
}

function albumButton(id, name, count) {
  const pressed = (id || '') === (state.albumId || '') && state.view === 'albums';
  return h('button', {
    type: 'button',
    class: pressed ? 'album-pick on' : 'album-pick',
    'data-album': id || '',
    'aria-pressed': pressed ? 'true' : 'false',
    text: `${name} · ${count}`,
  });
}

function renderAlbums() {
  const list = $('#album-list');
  list.replaceChildren();
  const counts = new Map();
  for (const image of state.images) counts.set(image.albumId || '', (counts.get(image.albumId || '') || 0) + 1);
  list.append(albumButton('', t('allPictures'), state.images.length));
  for (const album of [...state.albums].sort((a, b) => a.name.localeCompare(b.name))) {
    if (state.renaming === album.id) {
      list.append(h('form', { class: 'album-row', 'data-rename-form': album.id },
        h('input', { value: album.name, maxlength: '80', required: 'true', 'aria-label': t('name') }),
        h('button', { type: 'submit', text: t('renameSave') })));
    } else {
      list.append(h('div', { class: 'album-row' },
        albumButton(album.id, album.name, counts.get(album.id) || 0),
        h('button', { type: 'button', 'data-rename': album.id, text: t('rename') }),
        h('button', { type: 'button', 'data-remove-album': album.id, text: t('removeAlbum') })));
    }
  }
  const images = state.albumId
    ? sorted(state.images.filter((image) => image.albumId === state.albumId && matches(image)))
    : [];
  renderCards($('#album-grid'), images, 'emptyAlbum');
}

function renderReview() {
  const box = $('#review');
  const list = $('#review-list');
  list.replaceChildren();
  if (!state.review.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  for (const item of state.review) {
    list.append(h('li', {},
      h('img', { src: item.previewUrl, alt: '' }),
      h('div', {},
        h('strong', { text: prettyName(item.sourceName) }),
        h('p', { text: `${t('before')} ${formatBytes(item.originalBytes)} · ${t('after')} ${formatBytes(item.storedBytes)}` }),
        h('p', { text: t(NOTES[item.note] || 'metadataKept') }))));
  }
}

function renderActive() {
  const count = exportSet().length;
  $('#count-line').textContent = t('count', { n: count });
  if (state.view === 'gallery') renderCards($('#grid'), picturesFor('gallery'), 'empty');
  if (state.view === 'favourites') renderCards($('#fav-grid'), picturesFor('favourites'), 'empty');
  if (state.view === 'timeline') renderTimeline(picturesFor('timeline'));
  if (state.view === 'albums') renderAlbums();
  document.querySelectorAll('[data-group]').forEach((button) => {
    button.setAttribute('aria-pressed', button.dataset.group === state.group ? 'true' : 'false');
  });
}

function showView(view) {
  state.view = view;
  for (const name of ['gallery', 'timeline', 'favourites', 'albums', 'decoder', 'sync']) {
    $(`#view-${name}`).hidden = name !== view;
  }
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.setAttribute('aria-pressed', button.dataset.view === view ? 'true' : 'false');
  });
  renderActive();
}

function selected() {
  return state.images.find((image) => image.id === state.selectedId) || null;
}

function fillAlbumSelect() {
  const select = $('#field-album');
  const current = select.value;
  select.replaceChildren(h('option', { value: '', text: t('noAlbum') }));
  for (const album of [...state.albums].sort((a, b) => a.name.localeCompare(b.name))) {
    select.append(h('option', { value: album.id, text: album.name }));
  }
  if ([...select.options].some((option) => option.value === current)) select.value = current;
}

function fillDrawer() {
  const image = selected();
  if (!image) return;
  state.filling = true;
  $('#drawer-img').src = urlFor(image);
  $('#drawer-img').alt = image.name;
  $('#field-name').value = image.name || '';
  $('#field-notes').value = image.notes || '';
  $('#field-tags').value = (image.tags || []).join(', ');
  fillAlbumSelect();
  $('#field-album').value = image.albumId || '';
  $('#field-date').value = toLocalInput(image.createdAt);
  $('#field-fav').checked = !!image.favourite;
  $('#size-line').textContent = t('sizeLine', {
    edge: image.width && image.height ? `${image.width}×${image.height}` : '—',
    before: formatBytes(image.originalBytes || image.blob.size),
    after: formatBytes(image.blob.size),
  });
  $('#exif-line').textContent = t(image.exifStripped ? 'metadataRemoved' : 'metadataKept');
  const chars = base64Length(image.blob.size);
  $('#base64-size').textContent = t('base64Size', { chars: formatCount(chars) });
  $('#large-warn').hidden = !isLargeBase64(image.blob.size);
  $('#large-warn').textContent = t('largeWarn', { chars: formatCount(chars) });
  $('#delete-confirm').hidden = true;
  state.filling = false;
}

function openDrawer(id) {
  state.selectedId = id;
  $('#drawer').hidden = false;
  $('#scrim').hidden = false;
  fillDrawer();
  $('#field-name').focus();
}

function closeDrawer() {
  $('#drawer').hidden = true;
  $('#scrim').hidden = true;
  state.selectedId = null;
}

async function saveDrawer() {
  const image = selected();
  if (!image || state.filling) return;
  image.name = $('#field-name').value.trim().slice(0, 180) || image.name;
  image.notes = $('#field-notes').value.slice(0, 4000);
  image.tags = $('#field-tags').value.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 24);
  image.albumId = $('#field-album').value || null;
  image.favourite = $('#field-fav').checked;
  const parsed = Date.parse($('#field-date').value);
  if (!Number.isNaN(parsed)) image.createdAt = parsed;
  image.updatedAt = Date.now();
  try { await db.putImage(image); }
  catch (error) { toast(messageFor(error)); return; }
  renderActive();
}

function scheduleSave() {
  if (state.filling) return;
  clearTimeout(scheduleSave.timer);
  scheduleSave.timer = setTimeout(saveDrawer, 250);
}

async function toggleFavourite(id) {
  const image = state.images.find((item) => item.id === id);
  if (!image) return;
  image.favourite = !image.favourite;
  image.updatedAt = Date.now();
  try { await db.putImage(image); }
  catch (error) { toast(messageFor(error)); return; }
  if (state.selectedId === id) $('#field-fav').checked = image.favourite;
  renderActive();
}

async function addFiles(files) {
  showView('gallery');
  const options = optionsFromForm();
  let added = 0;
  for (const file of files) {
    try {
      const prepared = await prepareImage(file, options);
      prepared.sourceName = file.name || 'Picture';
      prepared.previewUrl = URL.createObjectURL(prepared.blob);
      state.review.push(prepared);
      added += 1;
    } catch (error) {
      toast(messageFor(error));
    }
  }
  if (!added) return;
  renderReview();
  $('#review').scrollIntoView({ block: 'nearest' });
}

async function saveReview() {
  if (state.saving || !state.review.length) return;
  state.saving = true;
  $('#save-review').disabled = true;
  const pending = state.review.slice();
  state.review = [];
  const base = Date.now();
  const total = pending.length;
  let saved = 0;
  try {
    for (let i = 0; i < pending.length; i += 1) {
      const item = pending[i];
      const record = {
        id: newId('img'),
        name: prettyName(item.sourceName),
        notes: '',
        tags: [],
        albumId: null,
        favourite: false,
        createdAt: base + (total - i),
        updatedAt: base,
        width: item.width,
        height: item.height,
        mime: item.mime,
        originalBytes: item.originalBytes,
        storedBytes: item.storedBytes,
        exifStripped: !!item.exifStripped,
        blob: item.blob,
      };
      await db.putImage(record);
      state.images.push(record);
      URL.revokeObjectURL(item.previewUrl);
      saved += 1;
    }
    renderReview();
    renderActive();
    toast(t('savedN', { n: total }));
  } catch (error) {
    state.review = pending.slice(saved);
    toast(messageFor(error));
    renderReview();
    renderActive();
  } finally {
    state.saving = false;
    $('#save-review').disabled = false;
  }
}

function cancelReview() {
  for (const item of state.review) URL.revokeObjectURL(item.previewUrl);
  state.review = [];
  renderReview();
}

async function removeSelected() {
  const image = selected();
  if (!image) return;
  try { await db.deleteImage(image.id); }
  catch (error) { toast(messageFor(error)); return; }
  const url = state.urls.get(image.id);
  if (url) URL.revokeObjectURL(url);
  state.urls.delete(image.id);
  state.images = state.images.filter((item) => item.id !== image.id);
  closeDrawer();
  renderActive();
  toast(t('deleted'));
}

async function copyKind(kind) {
  const image = selected();
  if (!image) return;
  const bytes = new Uint8Array(await image.blob.arrayBuffer());
  const snippets = useSnippets(image.name, image.mime, bytesToBase64(bytes));
  const text = snippets[kind];
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok) { toast(t('copyFailed')); return; }
  }
  toast(isLargeBase64(bytes.length) ? t('copiedLarge') : t('copied'));
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function stamp() {
  const date = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

async function withBytes(images) {
  const out = [];
  for (const image of images) out.push({ ...image, bytes: new Uint8Array(await image.blob.arrayBuffer()) });
  return out;
}

async function exportZip() {
  const images = exportSet();
  if (!images.length) { toast(t('nothingToExport')); return; }
  const entries = buildZipEntries(albumsFor(images), await withBytes(images));
  downloadBlob(new Blob([buildZip(entries)], { type: 'application/zip' }), `pictures-${stamp()}.zip`);
}

async function exportJson() {
  const images = exportSet();
  if (!images.length) { toast(t('nothingToExport')); return; }
  const estimate = images.reduce((sum, image) => sum + image.blob.size, 0);
  $('#export-warn').hidden = !isLargeBase64(estimate);
  $('#export-warn').textContent = t('largeWarn', { chars: formatCount(base64Length(estimate)) });
  const payload = buildBackup(albumsFor(images), await withBytes(images));
  downloadBlob(new Blob([JSON.stringify(payload)], { type: 'application/json' }), `pictures-${stamp()}.json`);
}

function toRecords(parsed) {
  const images = parsed.images.map((image) => {
    const mime = sniffImage(image.bytes);
    if (!mime) throw Object.assign(new Error('BAD_IMAGE'), { code: 'BAD_IMAGE' });
    return {
      id: image.id,
      name: image.name,
      notes: image.notes,
      tags: image.tags,
      albumId: image.albumId,
      favourite: image.favourite,
      createdAt: image.createdAt,
      updatedAt: image.updatedAt,
      width: image.width,
      height: image.height,
      mime,
      originalBytes: image.originalBytes || image.bytes.length,
      storedBytes: image.bytes.length,
      exifStripped: image.exifStripped,
      blob: new Blob([image.bytes], { type: mime }),
    };
  });
  return { albums: parsed.albums, images };
}

async function commitImport(mode) {
  if (!state.pendingImport) return;
  try {
    const records = toRecords(state.pendingImport);
    await db.writeLibrary(records.albums, records.images, mode);
    state.pendingImport = null;
    $('#import-summary').hidden = true;
    await reload();
    toast(t('imported', { n: records.images.length }));
  } catch (error) {
    toast(messageFor(error));
  }
}

async function reload() {
  for (const url of state.urls.values()) URL.revokeObjectURL(url);
  state.urls.clear();
  state.images = await db.allImages();
  state.albums = await db.allAlbums();
  if (state.selectedId && !state.images.some((image) => image.id === state.selectedId)) closeDrawer();
  else if (state.selectedId) fillDrawer();
  renderActive();
}

function passphrase() {
  const value = $('#passphrase').value;
  return value.trim() ? value : '';
}

function loadMode() {
  return document.querySelector('input[name="load-mode"]:checked')?.value === 'replace' ? 'replace' : 'merge';
}

async function rememberTarget() {
  const target = {
    owner: $('#gh-owner').value.trim(),
    repo: $('#gh-repo').value.trim(),
    branch: $('#gh-branch').value.trim() || 'main',
  };
  await db.putSetting('githubTarget', target);
  return target;
}

function progress(kind) {
  return (update) => {
    const el = kind === 'folder' ? $('#folder-status') : $('#github-status');
    el.textContent = update.name
      ? `${t('working')} ${t('progress', update)} · ${update.name}`
      : t('working');
  };
}

async function syncFolder(direction) {
  if (!state.folderHandle) { toast(t('chooseFolder')); return; }
  try {
    const allowed = await ensureFolderPermission(state.folderHandle);
    if (!allowed) { toast(t('folderPerm')); return; }
    if (direction === 'push') {
      const images = await withBytes(state.images);
      await pushFolder(state.folderHandle, state.albums, images, passphrase(), progress('folder'));
      $('#folder-status').textContent = t('folderDone');
    } else {
      const loaded = await pullFolder(state.folderHandle, passphrase(), progress('folder'));
      const records = toRecords(loaded);
      await db.writeLibrary(records.albums, records.images, loadMode());
      await reload();
      $('#folder-status').textContent = t('loaded');
    }
  } catch (error) {
    if (error.name === 'AbortError') return;
    $('#folder-status').textContent = messageFor(error);
  }
}

async function syncGit(direction) {
  try {
    const token = $('#gh-token').value.trim() || await db.getSetting('githubToken');
    if (!token) { toast(t('noToken')); return; }
    const target = await rememberTarget();
    if (direction === 'push') {
      const images = await withBytes(state.images);
      await pushGitHub(token, target, state.albums, images, passphrase(), progress('github'));
      $('#github-status').textContent = t('githubDone');
    } else {
      const loaded = await pullGitHub(token, target, passphrase(), progress('github'));
      const records = toRecords(loaded);
      await db.writeLibrary(records.albums, records.images, loadMode());
      await reload();
      $('#github-status').textContent = t('loaded');
    }
  } catch (error) {
    $('#github-status').textContent = messageFor(error);
  }
}

function updateTokenNote() {
  $('#token-note').textContent = state.tokenSaved ? t('tokenSaved') : t('noToken');
}

function filesFromList(list) {
  return [...(list || [])].filter(Boolean);
}

function bind() {
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => showView(button.dataset.view));
  });
  document.querySelectorAll('[data-lang]').forEach((button) => {
    button.addEventListener('click', () => {
      setLang(button.dataset.lang);
      applyI18n();
      document.querySelectorAll('[data-lang]').forEach((item) => {
        item.setAttribute('aria-pressed', item.dataset.lang === getLang() ? 'true' : 'false');
      });
      syncOptionLabels();
      updateTokenNote();
      if (state.selectedId) fillDrawer();
      renderActive();
    });
  });
  document.querySelectorAll('[data-theme-choice]').forEach((button) => {
    button.addEventListener('click', () => {
      applyTheme(button.dataset.themeChoice);
      markTheme();
    });
  });
  document.querySelectorAll('[data-group]').forEach((button) => {
    button.addEventListener('click', () => {
      state.group = button.dataset.group;
      renderActive();
    });
  });
  $('#search').addEventListener('input', () => {
    state.query = $('#search').value;
    renderActive();
  });
  $('#format').addEventListener('change', syncOptionLabels);
  $('#quality').addEventListener('input', syncOptionLabels);
  $('#max-edge').addEventListener('input', syncOptionLabels);
  $('#strip').addEventListener('change', syncOptionLabels);
  $('#pick').addEventListener('click', () => $('#file-input').click());
  $('#camera').addEventListener('click', () => $('#camera-input').click());
  $('#file-input').addEventListener('change', () => {
    const files = filesFromList($('#file-input').files);
    $('#file-input').value = '';
    if (files.length) addFiles(files);
  });
  $('#camera-input').addEventListener('change', () => {
    const files = filesFromList($('#camera-input').files);
    $('#camera-input').value = '';
    if (files.length) addFiles(files);
  });
  let dragDepth = 0;
  document.addEventListener('dragenter', (event) => {
    if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
    event.preventDefault();
    dragDepth += 1;
    $('#drop').classList.add('hot');
  });
  document.addEventListener('dragover', (event) => {
    if ([...(event.dataTransfer?.types || [])].includes('Files')) event.preventDefault();
  });
  document.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) $('#drop').classList.remove('hot');
  });
  document.addEventListener('drop', (event) => {
    if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
    event.preventDefault();
    dragDepth = 0;
    $('#drop').classList.remove('hot');
    const files = filesFromList(event.dataTransfer.files);
    if (files.length) addFiles(files);
  });
  document.addEventListener('paste', (event) => {
    if (event.target.closest('input, textarea')) return;
    const found = [];
    const data = event.clipboardData;
    if (!data) return;
    if (data.files && data.files.length) found.push(...data.files);
    else if (data.items) {
      for (const item of data.items) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) found.push(file);
        }
      }
    }
    if (!found.length) return;
    event.preventDefault();
    addFiles(found);
  });
  $('#save-review').addEventListener('click', saveReview);
  $('#cancel-review').addEventListener('click', cancelReview);
  document.addEventListener('click', (event) => {
    const star = event.target.closest('[data-star]');
    if (star) { toggleFavourite(star.dataset.star); return; }
    const open = event.target.closest('[data-open]');
    if (open) { openDrawer(open.dataset.open); return; }
    const rename = event.target.closest('[data-rename]');
    if (rename) { state.renaming = rename.dataset.rename; renderAlbums(); return; }
    const removeAlbum = event.target.closest('[data-remove-album]');
    if (removeAlbum) { dropAlbum(removeAlbum.dataset.removeAlbum); return; }
    const pick = event.target.closest('[data-album]');
    if (pick && event.target.closest('#album-list')) {
      state.albumId = pick.dataset.album || null;
      renderAlbums();
    }
  });
  $('#album-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = $('#album-name').value.trim();
    if (!name) return;
    const album = { id: newId('alb'), name: name.slice(0, 80), createdAt: Date.now() };
    try { await db.putAlbum(album); }
    catch (error) { toast(messageFor(error)); return; }
    state.albums.push(album);
    state.albumId = album.id;
    $('#album-name').value = '';
    showView('albums');
  });
  $('#album-list').addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-rename-form]');
    if (!form) return;
    event.preventDefault();
    const album = state.albums.find((item) => item.id === form.dataset.renameForm);
    const name = form.querySelector('input').value.trim().slice(0, 80);
    if (!album || !name) return;
    album.name = name;
    try { await db.putAlbum(album); }
    catch (error) { toast(messageFor(error)); return; }
    state.renaming = null;
    if (state.selectedId) fillAlbumSelect();
    renderAlbums();
  });
  $('#drawer-close').addEventListener('click', closeDrawer);
  $('#scrim').addEventListener('click', closeDrawer);
  for (const id of ['field-name', 'field-notes', 'field-tags']) $(`#${id}`).addEventListener('input', scheduleSave);
  $('#field-album').addEventListener('change', saveDrawer);
  $('#field-date').addEventListener('change', saveDrawer);
  $('#field-fav').addEventListener('change', saveDrawer);
  document.querySelectorAll('[data-copy]').forEach((button) => {
    button.addEventListener('click', () => copyKind(button.dataset.copy));
  });
  $('#download').addEventListener('click', () => {
    const image = selected();
    if (!image) return;
    downloadBlob(image.blob, downloadName(image.name, image.mime));
  });
  $('#delete').addEventListener('click', () => { $('#delete-confirm').hidden = false; });
  $('#delete-no').addEventListener('click', () => { $('#delete-confirm').hidden = true; });
  $('#delete-yes').addEventListener('click', removeSelected);
  $('#decoder-preview').addEventListener('click', previewDecoded);
  $('#decoder-save').addEventListener('click', saveDecoded);
  $('#export-zip').addEventListener('click', exportZip);
  $('#export-json').addEventListener('click', exportJson);
  $('#import-file').addEventListener('change', readImport);
  $('#load-merge').addEventListener('click', () => commitImport('merge'));
  $('#load-replace').addEventListener('click', () => commitImport('replace'));
  $('#pick-folder').addEventListener('click', chooseFolder);
  $('#sync-folder').addEventListener('click', () => syncFolder('push'));
  $('#pull-folder').addEventListener('click', () => syncFolder('pull'));
  $('#gh-save-token').addEventListener('click', saveToken);
  $('#gh-clear-token').addEventListener('click', forgetToken);
  $('#gh-push').addEventListener('click', () => syncGit('push'));
  $('#gh-pull').addEventListener('click', () => syncGit('pull'));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeDrawer();
    if (event.key === '/' && !event.target.closest('input, textarea')) {
      event.preventDefault();
      $('#search').focus();
    }
  });
  let installEvent = null;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event;
    $('#install').hidden = false;
  });
  $('#install').addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    $('#install').hidden = true;
  });
}

async function dropAlbum(id) {
  try {
    await db.deleteAlbum(id);
    for (const image of state.images) {
      if (image.albumId !== id) continue;
      image.albumId = null;
      image.updatedAt = Date.now();
      await db.putImage(image);
    }
  } catch (error) {
    toast(messageFor(error));
    return;
  }
  state.albums = state.albums.filter((album) => album.id !== id);
  if (state.albumId === id) state.albumId = null;
  if (state.selectedId) fillDrawer();
  renderActive();
  toast(t('removeAlbumNote'));
}

function previewDecoded() {
  let parsed;
  try { parsed = parseDataUriOrBase64($('#decoder-input').value); }
  catch (error) { toast(messageFor(error)); return; }
  const mime = sniffImage(parsed.bytes);
  if (!mime) { toast(t('notImage')); return; }
  state.decoded = { bytes: parsed.bytes, mime };
  if (state.decodedUrl) URL.revokeObjectURL(state.decodedUrl);
  state.decodedUrl = URL.createObjectURL(new Blob([parsed.bytes], { type: mime }));
  $('#decoder-img').src = state.decodedUrl;
  $('#decoder-result').hidden = false;
  const chars = base64Length(parsed.bytes.length);
  $('#decoder-meta').textContent = `${mime} · ${formatBytes(parsed.bytes.length)} · ${t('base64Size', { chars: formatCount(chars) })}`;
  $('#decoder-warn').hidden = !isLargeBase64(parsed.bytes.length);
  $('#decoder-warn').textContent = t('largeWarn', { chars: formatCount(chars) });
}

async function saveDecoded() {
  if (!state.decoded) return;
  const now = Date.now();
  const record = {
    id: newId('img'),
    name: t('pastedName'),
    notes: '',
    tags: [],
    albumId: null,
    favourite: false,
    createdAt: now,
    updatedAt: now,
    width: $('#decoder-img').naturalWidth || 0,
    height: $('#decoder-img').naturalHeight || 0,
    mime: state.decoded.mime,
    originalBytes: state.decoded.bytes.length,
    storedBytes: state.decoded.bytes.length,
    exifStripped: false,
    blob: new Blob([state.decoded.bytes], { type: state.decoded.mime }),
  };
  try { await db.putImage(record); }
  catch (error) { toast(messageFor(error)); return; }
  state.images.push(record);
  toast(t('decoderExact'));
  showView('gallery');
}

async function readImport() {
  const file = $('#import-file').files && $('#import-file').files[0];
  $('#import-file').value = '';
  if (!file) return;
  if (file.size > 80 * 1024 * 1024) { toast(t('tooBig')); return; }
  let parsed;
  try { parsed = parseBackup(await file.text()); }
  catch (error) { toast(messageFor(error)); return; }
  state.pendingImport = parsed;
  $('#import-summary').hidden = false;
  $('#import-summary-text').textContent = t('importSummary', {
    images: parsed.images.length,
    albums: parsed.albums.length,
    size: formatBytes(file.size),
  });
  const estimate = parsed.images.reduce((sum, image) => sum + image.bytes.length, 0);
  $('#import-warn').hidden = !isLargeBase64(estimate);
  $('#import-warn').textContent = t('largeWarn', { chars: formatCount(base64Length(estimate)) });
}

async function chooseFolder() {
  try {
    state.folderHandle = await pickFolder();
    try { await db.putSetting('folderHandle', state.folderHandle); } catch { /* keep it for this visit */ }
    $('#folder-status').textContent = t('folderReady');
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    toast(messageFor(error));
  }
}

async function saveToken() {
  const value = $('#gh-token').value.trim();
  if (!value || /\s/.test(value)) { toast(t('badTarget')); return; }
  try { await db.putSetting('githubToken', value); }
  catch (error) { toast(messageFor(error)); return; }
  $('#gh-token').value = '';
  state.tokenSaved = true;
  updateTokenNote();
  toast(t('tokenStored'));
}

async function forgetToken() {
  try { await db.deleteSetting('githubToken'); }
  catch (error) { toast(messageFor(error)); return; }
  state.tokenSaved = false;
  $('#gh-token').value = '';
  updateTokenNote();
  toast(t('tokenForgotten'));
}

function markTheme() {
  const choice = themeChoice();
  document.querySelectorAll('[data-theme-choice]').forEach((button) => {
    button.setAttribute('aria-pressed', button.dataset.themeChoice === choice ? 'true' : 'false');
  });
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {});
}

async function boot() {
  initLang();
  applyTheme();
  bindSystemTheme();
  markTheme();
  document.querySelectorAll('[data-lang]').forEach((item) => {
    item.setAttribute('aria-pressed', item.dataset.lang === getLang() ? 'true' : 'false');
  });
  bind();
  applyI18n();
  restoreOptions();
  if (!folderSyncSupported()) {
    $('#folder-actions').hidden = true;
    $('#folder-unsupported').hidden = false;
  }
  state.images = await db.allImages();
  state.albums = await db.allAlbums();
  state.tokenSaved = !!(await db.getSetting('githubToken'));
  const target = await db.getSetting('githubTarget');
  if (target) {
    $('#gh-owner').value = target.owner || '';
    $('#gh-repo').value = target.repo || '';
    $('#gh-branch').value = target.branch || 'main';
  }
  try { state.folderHandle = await db.getSetting('folderHandle'); }
  catch { state.folderHandle = null; }
  if (state.folderHandle) $('#folder-status').textContent = t('folderReady');
  updateTokenNote();
  showView('gallery');
  document.documentElement.dataset.ready = '1';
  registerSW();
}

boot().catch(() => {
  const note = document.createElement('p');
  note.className = 'empty';
  note.textContent = 'Could not open storage in this browser.';
  document.body.prepend(note);
  document.documentElement.dataset.ready = '1';
});
