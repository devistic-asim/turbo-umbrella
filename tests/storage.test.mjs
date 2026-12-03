import assert from 'node:assert/strict';
import test from 'node:test';
import { createStore, memoryStorage } from '../assets/storage.js';

const sample = {
  pet: 'fox',
  url: 'https://randomfox.ca/images/1.jpg',
  sourceId: 'random-fox',
  sourceName: 'RandomFox',
  credit: 'RandomFox',
  creditUrl: 'https://randomfox.ca/',
  breed: null,
  alt: 'fox',
  blobOk: true,
  width: null,
  height: null,
};

test('favourites, history, theme, and pet of the day stay on the given storage', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.theme(), 'system');
  store.setTheme('dark');
  assert.equal(store.theme(), 'dark');
  assert.equal(store.saveFavourite(sample), true);
  assert.equal(store.saveFavourite({ ...sample, alt: 'again' }), true);
  assert.equal(store.favourites().length, 1);
  assert.equal(store.favourites()[0].alt, 'again');
  store.removeFavourite(sample.url);
  assert.equal(store.favourites().length, 0);
  assert.equal(store.remember(sample), true);
  assert.equal(store.remember(sample), true);
  assert.equal(store.history().length, 1);
  assert.equal(store.writePotd('daily', '2026-12-03', sample), true);
  assert.equal(store.readPotd('daily', '2026-12-03').image.url, sample.url);
  assert.equal(store.readPotd('daily', '2026-12-04'), null);
});

test('a full storage does not throw', () => {
  const storage = memoryStorage();
  storage.setItem = () => {
    throw new Error('quota');
  };
  const store = createStore(storage);
  assert.equal(store.saveFavourite(sample), false);
  assert.equal(store.setTheme('light'), false);
});

test('broken JSON is treated as empty', () => {
  const storage = memoryStorage();
  storage.setItem('pet-pics-favourites', '{');
  storage.setItem('pet-pics-potd', '{');
  const store = createStore(storage);
  assert.deepEqual(store.favourites(), []);
  assert.equal(store.readPotd('daily', '2026-12-03'), null);
});
