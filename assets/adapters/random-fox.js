import { getJson } from '../http.js';
import { SourceError, imageRecord } from './shared.js';

/** randomfox.ca reported Fox Count 124 on 2026-12-03. Image 124 exists; 125 does not. */
export const FOX_COUNT = 124;

function foxUrl(number) {
  return `https://randomfox.ca/images/${number}.jpg`;
}

function record(url) {
  return imageRecord({
    pet: 'fox',
    url,
    sourceId: 'random-fox',
    sourceName: 'RandomFox',
    credit: 'RandomFox',
    creditUrl: 'https://randomfox.ca/',
    blobOk: true,
  });
}

export const randomFox = {
  id: 'random-fox',
  pet: 'fox',
  name: 'RandomFox',
  credit: 'RandomFox',
  creditUrl: 'https://randomfox.ca/',
  hosts: ['randomfox.ca'],
  blobOk: true,
  summary: 'Random fox via /floof/, or a fixed photo from images/1.jpg through images/124.jpg. JSON and images allow cross-origin reads.',
  async fetchRandom(ctx) {
    const data = await getJson(ctx.fetch, 'https://randomfox.ca/floof/', ctx);
    const url = typeof data?.image === 'string' ? data.image : '';
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new SourceError('RandomFox did not return a picture', { sourceId: 'random-fox' });
    }
    if (parsed.hostname !== 'randomfox.ca' || !/^\/images\/\d+\.jpg$/.test(parsed.pathname)) {
      throw new SourceError('RandomFox returned an unexpected picture address', { sourceId: 'random-fox' });
    }
    return record(parsed.href);
  },
  async fetchStable(ctx) {
    const number = (ctx.hash % FOX_COUNT) + 1;
    return record(foxUrl(number));
  },
};
