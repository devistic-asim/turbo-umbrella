import { getJson } from '../http.js';
import { SourceError, imageRecord } from './shared.js';

/** Poster 163 existed on 2026-12-03; poster 164 did not. */
export const BUNNY_COUNT = 163;

function posterUrl(number) {
  return `https://bunnies.media/poster/${number}.png`;
}

function record(url) {
  return imageRecord({
    pet: 'bunny',
    url,
    sourceId: 'bunnies',
    sourceName: 'bunnies.io',
    credit: 'bunnies.io',
    creditUrl: 'https://www.bunnies.io/',
    alt: 'Bunny still from bunnies.io',
    blobOk: true,
  });
}

export const bunnies = {
  id: 'bunnies',
  pet: 'bunny',
  name: 'bunnies.io',
  credit: 'bunnies.io',
  creditUrl: 'https://www.bunnies.io/',
  hosts: ['api.bunnies.io', 'bunnies.media', 'www.bunnies.io'],
  blobOk: true,
  summary: 'Random bunny still. The API reflects the page origin. Posters allow cross-origin reads. GIFs are skipped because they are very large.',
  async fetchRandom(ctx) {
    const data = await getJson(ctx.fetch, 'https://api.bunnies.io/v2/loop/random/?media=gif,png', ctx);
    const poster = data?.media?.poster;
    if (typeof poster !== 'string' || !/^https:\/\/bunnies\.media\/poster\/\d+\.png$/.test(poster)) {
      throw new SourceError('bunnies.io did not return a still picture', { sourceId: 'bunnies' });
    }
    return record(poster);
  },
  async fetchStable(ctx) {
    const number = (ctx.hash % BUNNY_COUNT) + 1;
    return record(posterUrl(number));
  },
};
