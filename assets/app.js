import { potdPlan } from './potd.js';
import { createStore } from './storage.js';
import { deleteBlob, getBlob, putBlob } from './idb.js';
import {
  ADAPTERS,
  BY_ID,
  PETS,
  PET_IDS,
  assertAllowedUrl,
  failureText,
  fetchNext,
  fetchStablePlan,
  sourceForUrl,
} from './adapters/registry.js';

const store = createStore();
const MAX_BLOB = 2_000_000;
const MAX_BASE64 = 1_500_000;

const state = {
  pet: 'all',
  breed: null,
  breeds: null,
  current: null,
  past: [],
  cache: {},
  preload: null,
  theme: 'system',
  grid: false,
  gridLoading: false,
  gridPaused: false,
  slideshow: false,
  timer: 0,
  status: {},
};

let run = 0;
let gridToken = 0;
const objectUrls = new Map();

const stage = document.querySelector('#stage');
const frame = document.querySelector('#frame');
const photo = document.querySelector('#photo');
const empty = document.querySelector('#empty');
const credit = document.querySelector('#credit');
const note = document.querySelector('#note');
const live = document.querySelector('#live');
const nextButton = document.querySelector('#next');
const prevButton = document.querySelector('#prev');
const saveButton = document.querySelector('#save');
const downloadButton = document.querySelector('#download');
const copyUrlButton = document.querySelector('#copy-url');
const copyB64Button = document.querySelector('#copy-b64');
const shareButton = document.querySelector('#share');
const slideButton = document.querySelector('#slideshow');
const slideInterval = document.querySelector('#interval');
const gridButton = document.querySelector('#grid-toggle');
const gridSection = document.querySelector('#grid');
const gridList = document.querySelector('#grid-list');
const gridNote = document.querySelector('#grid-note');
const sentinel = document.querySelector('#sentinel');
const breedBox = document.querySelector('#breed-box');
const breedInput = document.querySelector('#breed-input');
const breedList = document.querySelector('#breed-list');
const breedClear = document.querySelector('#breed-clear');
const favSection = document.querySelector('#favourites');
const favList = document.querySelector('#fav-list');
const historySection = document.querySelector('#history');
const historyList = document.querySelector('#history-list');
const sourceList = document.querySelector('#source-list');
const installButton = document.querySelector('#install');
const help = document.querySelector('#help');
const helpOpen = document.querySelector('#help-open');
const helpClose = document.querySelector('#help-close');
const motionNote = document.querySelector('#motion-note');
const petButtons = [...document.querySelectorAll('[data-pet]')];
const themeButtons = [...document.querySelectorAll('[data-theme]')];

const gridObserver = new IntersectionObserver((entries) => {
  if (entries.some((entry) => entry.isIntersecting)) void loadGridBatch();
}, { rootMargin: '600px' });

function labelFor(petId) {
  return PETS.find((pet) => pet.id === petId)?.label || 'Pet';
}

function filterKey() {
  return `${state.pet}|${state.breed?.path || ''}`;
}

function setNote(text) {
  note.textContent = text || '';
}

function announce(text) {
  live.textContent = text || '';
}

function setBusyUi(busy) {
  nextButton.disabled = busy;
  nextButton.setAttribute('aria-busy', busy ? 'true' : 'false');
  stage.dataset.loading = busy ? 'true' : 'false';
}

function systemDark() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyTheme(choice) {
  state.theme = choice;
  const dark = choice === 'dark' || (choice === 'system' && systemDark());
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.themeChoice = choice;
  for (const button of themeButtons) {
    button.setAttribute('aria-pressed', button.dataset.theme === choice ? 'true' : 'false');
  }
  store.setTheme(choice);
}

function updatePetButtons() {
  for (const button of petButtons) {
    button.setAttribute('aria-pressed', button.dataset.pet === state.pet ? 'true' : 'false');
  }
  breedBox.hidden = state.pet !== 'dog';
}

function updateStatus(update) {
  state.status[update.id] = update;
  const item = sourceList.querySelector(`[data-source="${CSS.escape(update.id)}"]`);
  if (!item) return;
  const status = item.querySelector('.source-status');
  item.dataset.state = update.state;
  if (update.state === 'ok') status.textContent = 'Up';
  else if (update.state === 'loading') status.textContent = 'Checking';
  else status.textContent = `Down — ${update.message}`;
}

function renderSources() {
  sourceList.replaceChildren();
  for (const adapter of ADAPTERS) {
    const item = document.createElement('li');
    item.dataset.source = adapter.id;
    item.dataset.state = 'unknown';
    const name = document.createElement('a');
    name.href = adapter.creditUrl;
    name.target = '_blank';
    name.rel = 'noopener noreferrer';
    name.textContent = adapter.name;
    const status = document.createElement('span');
    status.className = 'source-status';
    status.textContent = 'Not checked yet';
    const summary = document.createElement('p');
    summary.textContent = adapter.summary;
    item.append(name, status, summary);
    sourceList.append(item);
  }
}

function requestContext() {
  return {
    pet: state.pet,
    breed: state.breed?.path || null,
    breedLabel: state.breed?.label || null,
    fetch: window.fetch.bind(window),
    rng: Math.random,
    cache: state.cache,
    onStatus: updateStatus,
  };
}

function waitForImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      reject(new Error('slow'));
    }, 12000);
    img.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error('load'));
    };
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.src = url;
  });
}

async function pullImage() {
  const breed = state.breed?.path || null;
  const tries = breed ? 1 : 3;
  let lastError = null;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    let result;
    try {
      result = await fetchNext(requestContext());
    } catch (error) {
      lastError = error;
      break;
    }
    try {
      await waitForImage(result.image.url);
      return result.image;
    } catch {
      lastError = new Error(`${result.image.sourceName} sent a picture that did not load`);
      updateStatus({ id: result.image.sourceId, state: 'down', message: 'Picture did not load' });
      if (breed) break;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('No picture');
}

function warmNext() {
  const key = filterKey();
  if (state.preload?.key === key) return;
  const promise = pullImage()
    .then((image) => ({ ok: true, image, key }))
    .catch((error) => ({ ok: false, error, key }));
  state.preload = { key, promise };
}

async function takeOrPull() {
  const key = filterKey();
  const slot = state.preload;
  if (slot?.key === key) {
    state.preload = null;
    const result = await slot.promise;
    if (result.key === key && filterKey() === key) {
      if (!result.ok) throw result.error;
      return result.image;
    }
  }
  return pullImage();
}

function syncUrl(image) {
  const params = new URLSearchParams();
  params.set('pet', state.pet);
  if (state.breed) params.set('breed', state.breed.path);
  params.set('source', image.sourceId);
  params.set('photo', image.url);
  const next = `${location.pathname}?${params.toString()}`;
  history.replaceState(null, '', next);
}

function paint(image) {
  photo.hidden = false;
  empty.hidden = true;
  photo.referrerPolicy = 'no-referrer';
  photo.alt = image.alt;
  photo.src = image.url;
  if (image.width) photo.width = image.width;
  if (image.height) photo.height = image.height;
  credit.replaceChildren();
  const prefix = document.createTextNode(`${image.breed || labelFor(image.pet)} · `);
  const link = document.createElement('a');
  link.href = image.creditUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = image.credit;
  const hint = document.createElement('span');
  hint.className = 'sr-only';
  hint.textContent = ' (opens in a new tab)';
  link.append(hint);
  credit.append(prefix, link);
  stage.dataset.state = 'ready';
  stage.dataset.source = image.sourceId;
  stage.dataset.pet = image.pet;
  document.title = `${labelFor(image.pet)} · Pet Pics`;
  const saved = store.favourites().some((item) => item.url === image.url);
  saveButton.setAttribute('aria-pressed', saved ? 'true' : 'false');
  saveButton.textContent = saved ? 'Saved' : 'Save';
  announce(image.alt);
}

function commit(image) {
  if (state.current && state.current.url !== image.url) state.past.push(state.current);
  if (state.past.length > 40) state.past.shift();
  state.current = image;
  store.remember(image);
  paint(image);
  syncUrl(image);
  renderHistory();
  setNote('');
  if (navigator.onLine !== false) warmNext();
}

function showFailure(error) {
  const label = (state.breed?.label || labelFor(state.pet)).toLowerCase();
  const offline = navigator.onLine === false;
  const text = offline
    ? 'You are offline. New pictures need the network. Saved pets on this device are below.'
    : failureText(label, error);
  setNote(text);
  announce(text);
  if (!state.current) {
    photo.hidden = true;
    empty.hidden = false;
    empty.textContent = offline ? 'You are offline.' : 'No picture yet.';
    stage.dataset.state = 'error';
  }
}

async function showNext() {
  const token = ++run;
  state.busy = true;
  setBusyUi(true);
  try {
    const image = await takeOrPull();
    if (token !== run) return;
    commit(image);
  } catch (error) {
    if (token !== run) return;
    showFailure(error);
  } finally {
    if (token === run) {
      state.busy = false;
      setBusyUi(false);
    }
  }
}

function showPrevious() {
  const image = state.past.pop();
  if (!image) {
    setNote('No earlier picture in this visit.');
    return;
  }
  state.current = image;
  paint(image);
  syncUrl(image);
}

function petNoun() {
  return state.pet === 'all' ? 'pet' : labelFor(state.pet).toLowerCase();
}

function setPet(pet) {
  state.pet = pet;
  if (pet !== 'dog') {
    state.breed = null;
    breedInput.value = '';
    breedList.hidden = true;
  }
  state.preload = null;
  updatePetButtons();
  if (pet === 'dog') void ensureBreeds();
  if (state.grid) resetGrid();
  void showNext();
}

async function ensureBreeds() {
  if (state.breeds) {
    renderBreedOptions();
    return state.breeds;
  }
  try {
    state.breeds = await BY_ID['dog-ceo'].listBreeds(requestContext());
    renderBreedOptions();
    return state.breeds;
  } catch {
    setNote('The breed list did not load. Random dogs still work.');
    state.breeds = [];
    return state.breeds;
  }
}

function renderBreedOptions() {
  const query = breedInput.value.trim().toLowerCase();
  const matches = (state.breeds || [])
    .filter((item) => item.label.toLowerCase().includes(query))
    .slice(0, 40);
  breedList.replaceChildren();
  for (const item of matches) {
    const option = document.createElement('li');
    option.setAttribute('role', 'option');
    option.tabIndex = -1;
    option.textContent = item.label;
    option.dataset.path = item.path;
    if (state.breed?.path === item.path) option.setAttribute('aria-selected', 'true');
    option.addEventListener('mousedown', (event) => event.preventDefault());
    option.addEventListener('click', () => chooseBreed(item));
    breedList.append(option);
  }
  const open = document.activeElement === breedInput && matches.length > 0;
  breedList.hidden = !open;
  breedInput.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function chooseBreed(item) {
  state.breed = item;
  breedInput.value = item.label;
  breedList.hidden = true;
  breedInput.setAttribute('aria-expanded', 'false');
  state.preload = null;
  if (state.grid) resetGrid();
  void showNext();
}

function clearBreed() {
  if (!state.breed && !breedInput.value) return;
  state.breed = null;
  breedInput.value = '';
  breedList.hidden = true;
  state.preload = null;
  if (state.grid) resetGrid();
  void showNext();
}

function objectUrl(key, blob) {
  const previous = objectUrls.get(key);
  if (previous) URL.revokeObjectURL(previous);
  const next = URL.createObjectURL(blob);
  objectUrls.set(key, next);
  return next;
}

function renderHistory() {
  const items = store.history();
  historySection.hidden = items.length === 0;
  historyList.replaceChildren();
  for (const item of items) {
    historyList.append(thumbButton(item, () => commit(item)));
  }
}

async function renderFavourites() {
  const items = store.favourites();
  favSection.hidden = items.length === 0;
  favList.replaceChildren();
  for (const item of items) {
    let src = item.url;
    try {
      const blob = await getBlob(item.url);
      if (blob) src = objectUrl(item.url, blob);
    } catch {
      /* keep the remote address */
    }
    favList.append(thumbButton(item, () => commit(item), src));
  }
}

function thumbButton(item, onClick, src = item.url) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'thumb';
  const img = document.createElement('img');
  img.alt = item.alt || labelFor(item.pet);
  img.loading = 'lazy';
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.src = src;
  img.addEventListener('error', () => {
    img.replaceWith(document.createTextNode('Did not load'));
  });
  const caption = document.createElement('span');
  caption.textContent = item.breed || labelFor(item.pet);
  button.append(img, caption);
  button.addEventListener('click', onClick);
  return button;
}

async function readBlob(image) {
  const response = await fetch(image.url, { mode: 'cors' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('Not an image');
  return blob;
}

function corsMessage(image, action) {
  const what = action === 'base64'
    ? 'copy the file as base64'
    : action === 'save'
      ? 'store a copy for offline viewing'
      : 'download the file from this page';
  return `${image.sourceName} does not let this page read the picture file, so it cannot ${what}. Copy the URL, or open the picture and save it from the browser.`;
}

function fileName(image, type) {
  const ext = type.includes('png') ? 'png' : type.includes('gif') ? 'gif' : type.includes('webp') ? 'webp' : 'jpg';
  const slug = (image.breed || image.pet || 'pet').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `pet-pics-${slug}.${ext}`;
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.className = 'clipboard-sink';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

async function downloadCurrent() {
  const image = state.current;
  if (!image) return;
  try {
    const blob = await readBlob(image);
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = fileName(image, blob.type);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1500);
    setNote('Download started.');
  } catch {
    setNote(corsMessage(image, 'download'));
  }
}

async function copyUrl() {
  if (!state.current) return;
  const ok = await writeClipboard(state.current.url);
  setNote(ok ? 'Picture URL copied.' : 'Could not reach the clipboard. The address is under the picture.');
}

async function copyBase64() {
  const image = state.current;
  if (!image) return;
  try {
    const blob = await readBlob(image);
    if (blob.size > MAX_BASE64) {
      setNote(`This picture is about ${Math.ceil(blob.size / 1_000_000)} MB. Copying it as base64 can freeze the tab, so use Copy URL instead.`);
      return;
    }
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const ok = await writeClipboard(dataUrl);
    setNote(ok ? 'Base64 data URL copied.' : 'The picture was read, but the clipboard blocked the copy.');
  } catch {
    setNote(corsMessage(image, 'base64'));
  }
}

async function shareCurrent() {
  const image = state.current;
  if (!image) return;
  syncUrl(image);
  const url = location.href;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Pet Pics', text: image.alt, url });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  const ok = await writeClipboard(url);
  setNote(ok ? 'Share link copied.' : 'Could not copy the share link.');
}

async function toggleSave() {
  const image = state.current;
  if (!image) return;
  const exists = store.favourites().some((item) => item.url === image.url);
  if (exists) {
    store.removeFavourite(image.url);
    try { await deleteBlob(image.url); } catch { /* the link removal still stands */ }
    setNote('Removed from this device.');
  } else if (!store.saveFavourite(image)) {
    setNote('This browser would not store the favourite.');
    return;
  } else {
    let extra = '';
    try {
      const blob = await readBlob(image);
      if (blob.size > MAX_BLOB) extra = ' The file is large, so only the link was saved.';
      else {
        await putBlob(image.url, blob);
        extra = ' A copy was stored for offline viewing.';
      }
    } catch (error) {
      const name = error?.name || '';
      const blocked = name === 'TypeError' || /fetch|network|cors/i.test(String(error?.message || error));
      extra = blocked
        ? ` ${corsMessage(image, 'save')}`
        : ' The link was saved, but this browser did not keep a copy of the file.';
    }
    setNote(`Saved on this device.${extra}`);
  }
  paint(image);
  await renderFavourites();
}

function setSlideshow(on) {
  if (state.timer) clearInterval(state.timer);
  state.timer = 0;
  state.slideshow = on;
  slideButton.setAttribute('aria-pressed', on ? 'true' : 'false');
  slideButton.textContent = on ? 'Stop slideshow' : 'Start slideshow';
  if (!on) return;
  const ms = Number(slideInterval.value) || 5000;
  store.setSlideshowMs(ms);
  state.timer = window.setInterval(() => {
    if (document.hidden || state.grid) return;
    void showNext();
  }, ms);
}

function appendCell(image) {
  const figure = document.createElement('figure');
  figure.className = 'cell';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cell-open';
  const img = document.createElement('img');
  img.alt = image.alt;
  img.loading = gridList.childElementCount >= 6 ? 'lazy' : 'eager';
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.src = image.url;
  img.addEventListener('error', () => {
    img.replaceWith(document.createTextNode('This picture did not load.'));
  });
  const caption = document.createElement('figcaption');
  caption.textContent = `${labelFor(image.pet)} · ${image.sourceName}`;
  button.append(img);
  button.addEventListener('click', () => {
    setGrid(false);
    commit(image);
  });
  figure.append(button, caption);
  gridList.append(figure);
}

function resetGrid() {
  gridToken += 1;
  state.gridLoading = false;
  state.gridPaused = false;
  gridList.replaceChildren();
  gridNote.hidden = true;
  if (state.grid) void loadGridBatch(gridToken);
}

async function loadGridBatch(token = gridToken) {
  if (token !== gridToken || state.gridLoading || state.gridPaused || !state.grid) return;
  state.gridLoading = true;
  const target = navigator.connection?.saveData ? 3 : 6;
  let added = 0;
  let cursor = 0;
  let failed = false;
  async function worker() {
    while (cursor < target && !failed && token === gridToken) {
      cursor += 1;
      try {
        const { image } = await fetchNext(requestContext());
        if (token !== gridToken) return;
        appendCell(image);
        added += 1;
      } catch {
        failed = true;
      }
    }
  }
  try {
    await Promise.all([worker(), worker()]);
  } finally {
    if (token === gridToken) state.gridLoading = false;
  }
  if (token !== gridToken) return;
  if (added === 0) {
    state.gridPaused = true;
    gridNote.hidden = false;
    gridNote.textContent = navigator.onLine === false
      ? 'You are offline. Saved pets are below.'
      : `No more ${petNoun()} pictures from these sources right now.`;
    return;
  }
  const rect = sentinel.getBoundingClientRect();
  if (rect.top < window.innerHeight + 600) void loadGridBatch(token);
}

function setGrid(on) {
  state.grid = on;
  gridButton.setAttribute('aria-pressed', on ? 'true' : 'false');
  gridSection.hidden = !on;
  if (!on) {
    gridObserver.unobserve(sentinel);
    return;
  }
  if (state.slideshow) setSlideshow(false);
  gridObserver.observe(sentinel);
  if (!gridList.childElementCount) void loadGridBatch();
}

async function loadPotd(plan) {
  const cached = store.readPotd(plan.period, plan.key);
  if (cached?.image?.url) {
    const safe = assertAllowedUrl(cached.image.url);
    return { ...cached.image, url: safe };
  }
  if (navigator.onLine === false) throw new Error('offline');
  const image = await fetchStablePlan(plan, requestContext());
  store.writePotd(plan.period, plan.key, image);
  return image;
}

async function renderPotdCard(period) {
  const card = document.querySelector(`[data-period="${period}"]`);
  const titleText = period === 'daily' ? 'Daily' : period === 'weekly' ? 'Weekly' : 'Monthly';
  card.replaceChildren();
  const title = document.createElement('h3');
  title.textContent = titleText;
  const meta = document.createElement('p');
  meta.textContent = 'Choosing…';
  card.append(title, meta);
  try {
    const plan = potdPlan(new Date(), period, PET_IDS);
    meta.textContent = `${plan.key} UTC`;
    const image = await loadPotd(plan);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'potd-open';
    const img = document.createElement('img');
    img.alt = image.alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.src = image.url;
    img.addEventListener('error', () => {
      img.replaceWith(document.createTextNode('The pinned picture did not load. Nothing is shown in its place.'));
    });
    const caption = document.createElement('span');
    caption.textContent = `${labelFor(image.pet)} · ${image.sourceName}`;
    button.append(img, caption);
    button.addEventListener('click', () => commit(image));
    card.append(button);
  } catch {
    meta.textContent = 'This one did not load. No stand-in picture.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.addEventListener('click', () => { void renderPotdCard(period); });
    card.append(retry);
  }
}

function bindSwipe() {
  let swipe = null;
  frame.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    swipe = { x: event.clientX, y: event.clientY, id: event.pointerId };
  });
  frame.addEventListener('pointerup', (event) => {
    if (!swipe || swipe.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) void showNext();
    else showPrevious();
  });
  frame.addEventListener('pointercancel', () => {
    swipe = null;
  });
}

function bindKeys() {
  window.addEventListener('keydown', (event) => {
    const tag = document.activeElement?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (event.key === '?' && !typing) {
      event.preventDefault();
      help.showModal();
      return;
    }
    if (event.key === '/' && !typing) {
      event.preventDefault();
      if (state.pet !== 'dog') setPet('dog');
      breedInput.focus();
      return;
    }
    if (typing) return;
    if (event.key === ' ' && tag === 'BUTTON') return;
    if (event.key === 'ArrowRight' || event.key === 'n' || event.key === 'N' || event.key === ' ') {
      event.preventDefault();
      void showNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showPrevious();
    } else if (event.key === 'f' || event.key === 'F') {
      event.preventDefault();
      void toggleSave();
    } else if (event.key === 'g' || event.key === 'G') {
      event.preventDefault();
      setGrid(!state.grid);
    } else if (event.key === 's' || event.key === 'S') {
      event.preventDefault();
      setSlideshow(!state.slideshow);
    }
  });
}

function bindEvents() {
  for (const button of petButtons) {
    button.addEventListener('click', () => setPet(button.dataset.pet));
  }
  for (const button of themeButtons) {
    button.addEventListener('click', () => applyTheme(button.dataset.theme));
  }
  nextButton.addEventListener('click', () => { void showNext(); });
  prevButton.addEventListener('click', showPrevious);
  saveButton.addEventListener('click', () => { void toggleSave(); });
  downloadButton.addEventListener('click', () => { void downloadCurrent(); });
  copyUrlButton.addEventListener('click', () => { void copyUrl(); });
  copyB64Button.addEventListener('click', () => { void copyBase64(); });
  shareButton.addEventListener('click', () => { void shareCurrent(); });
  slideButton.addEventListener('click', () => setSlideshow(!state.slideshow));
  slideInterval.addEventListener('change', () => {
    if (state.slideshow) setSlideshow(true);
    else store.setSlideshowMs(Number(slideInterval.value));
  });
  gridButton.addEventListener('click', () => setGrid(!state.grid));
  breedInput.addEventListener('input', renderBreedOptions);
  breedInput.addEventListener('focus', renderBreedOptions);
  breedInput.addEventListener('blur', () => {
    breedList.hidden = true;
    breedInput.setAttribute('aria-expanded', 'false');
  });
  breedInput.addEventListener('keydown', (event) => {
    const options = [...breedList.querySelectorAll('[role="option"]')];
    const current = options.findIndex((node) => node.classList.contains('is-active'));
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const nextIndex = event.key === 'ArrowDown'
        ? Math.min(current + 1, options.length - 1)
        : Math.max(current - 1, 0);
      options.forEach((node) => node.classList.remove('is-active'));
      options[nextIndex]?.classList.add('is-active');
      options[nextIndex]?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const active = options.find((node) => node.classList.contains('is-active')) || options[0];
      const item = (state.breeds || []).find((breed) => breed.path === active?.dataset.path);
      if (item) chooseBreed(item);
    } else if (event.key === 'Escape') {
      breedList.hidden = true;
    }
  });
  breedClear.addEventListener('click', clearBreed);
  helpOpen.addEventListener('click', () => help.showModal());
  helpClose.addEventListener('click', () => help.close());
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.theme === 'system') applyTheme('system');
  });
  window.addEventListener('offline', () => {
    setNote('You are offline. New pictures need the network. Saved pets on this device are below.');
    void renderFavourites();
  });
  window.addEventListener('online', () => {
    setNote('Back online.');
  });
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    state.installEvent = event;
    installButton.hidden = false;
  });
  installButton.addEventListener('click', async () => {
    if (!state.installEvent) return;
    state.installEvent.prompt();
    await state.installEvent.userChoice;
    installButton.hidden = true;
    state.installEvent = null;
  });
  bindSwipe();
  bindKeys();
}

async function showShared(url) {
  const safe = assertAllowedUrl(url);
  const source = sourceForUrl(safe);
  const image = {
    pet: source?.pet || 'dog',
    url: safe,
    sourceId: source?.id || 'shared',
    sourceName: source?.name || 'Shared link',
    credit: source?.credit || 'Shared link',
    creditUrl: source?.creditUrl || safe,
    breed: null,
    alt: source ? `${labelFor(source.pet)} from ${source.name}` : 'Shared pet picture',
    blobOk: Boolean(source?.blobOk),
    width: null,
    height: null,
  };
  await waitForImage(safe);
  commit(image);
}

function registerSw() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
}

async function init() {
  applyTheme(store.theme());
  slideInterval.value = String(store.slideshowMs());
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) motionNote.hidden = false;
  renderSources();
  renderFavourites();
  renderHistory();
  bindEvents();
  registerSw();
  const params = new URLSearchParams(location.search);
  const requested = params.get('pet');
  if (requested === 'all' || PET_IDS.includes(requested)) state.pet = requested;
  const breedParam = params.get('breed');
  if (breedParam) state.pet = 'dog';
  updatePetButtons();
  if (state.pet === 'dog') {
    await ensureBreeds();
    const item = (state.breeds || []).find((breed) => breed.path === breedParam);
    if (item) {
      state.breed = item;
      breedInput.value = item.label;
    }
  }
  void renderPotdCard('daily');
  void renderPotdCard('weekly');
  void renderPotdCard('monthly');
  const photoParam = params.get('photo');
  if (photoParam) {
    try {
      await showShared(photoParam);
      return;
    } catch {
      setNote('That share link is not a picture this page could load from a trusted source.');
    }
  }
  if (navigator.onLine === false) {
    photo.hidden = true;
    empty.hidden = false;
    empty.textContent = 'You are offline.';
    stage.dataset.state = 'error';
    setNote('You are offline. New pictures need the network. Saved pets on this device are below.');
    return;
  }
  await showNext();
}

void init();
