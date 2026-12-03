import { imageRecord } from './shared.js';

/**
 * JSON at random-d.uk does not send Access-Control-Allow-Origin, so a page
 * cannot read it. Numbered HTTPS images do load in an img tag.
 * 559.jpg existed on 2026-12-03; 560.jpg did not. Image bytes are not readable.
 */
export const DUCK_COUNT = 559;

function duckUrl(number) {
  return `https://random-d.uk/api/${number}.jpg`;
}

function record(url) {
  return imageRecord({
    pet: 'duck',
    url,
    sourceId: 'random-duck',
    sourceName: 'random-d.uk',
    credit: 'Powered by random-d.uk. Pictures belong to their owners.',
    creditUrl: 'https://random-d.uk/',
    blobOk: false,
  });
}

function pick(hashOrRng) {
  const number = (hashOrRng % DUCK_COUNT) + 1;
  return record(duckUrl(number));
}

export const randomDuck = {
  id: 'random-duck',
  pet: 'duck',
  name: 'random-d.uk',
  credit: 'Powered by random-d.uk. Pictures belong to their owners.',
  creditUrl: 'https://random-d.uk/',
  hosts: ['random-d.uk'],
  blobOk: false,
  summary: 'Numbered duck pictures over HTTPS. The JSON API and the image files both omit CORS, so download, base64, and offline copies are unavailable.',
  async fetchRandom(ctx) {
    const rng = ctx.rng || Math.random;
    const index = Math.floor(rng() * DUCK_COUNT);
    return pick(index);
  },
  async fetchStable(ctx) {
    return pick(ctx.hash);
  },
};
