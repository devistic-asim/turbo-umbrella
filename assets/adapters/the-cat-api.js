import { getJson } from '../http.js';
import { SourceError, imageRecord } from './shared.js';

export const theCatApi = {
  id: 'the-cat-api',
  pet: 'cat',
  name: 'The Cat API',
  credit: 'The Cat API',
  creditUrl: 'https://thecatapi.com/',
  hosts: ['api.thecatapi.com', 'cdn2.thecatapi.com'],
  blobOk: false,
  summary: 'Random cat without a key, at the publisher’s low anonymous limit. Search order is not stable, so it is not used for pet of the day. Image bytes are not readable from the page.',
  async fetchRandom(ctx) {
    const data = await getJson(ctx.fetch, 'https://api.thecatapi.com/v1/images/search?limit=1', ctx);
    const item = Array.isArray(data) ? data[0] : null;
    if (!item || typeof item.url !== 'string') {
      throw new SourceError('The Cat API did not return a picture', { sourceId: 'the-cat-api' });
    }
    return imageRecord({
      pet: 'cat',
      url: item.url,
      sourceId: 'the-cat-api',
      sourceName: 'The Cat API',
      credit: 'The Cat API',
      creditUrl: 'https://thecatapi.com/',
      width: item.width,
      height: item.height,
      blobOk: false,
    });
  },
};
