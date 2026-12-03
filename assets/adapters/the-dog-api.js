import { getJson } from '../http.js';
import { SourceError, imageRecord } from './shared.js';

export const theDogApi = {
  id: 'the-dog-api',
  pet: 'dog',
  name: 'The Dog API',
  credit: 'The Dog API',
  creditUrl: 'https://www.thedogapi.com/',
  hosts: ['api.thedogapi.com', 'cdn2.thedogapi.com'],
  blobOk: false,
  summary: 'Random dog without a key. The picture can be shown, but the image host does not allow this page to read the file bytes.',
  async fetchRandom(ctx) {
    const data = await getJson(ctx.fetch, 'https://api.thedogapi.com/v1/images/search?limit=1', ctx);
    const item = Array.isArray(data) ? data[0] : null;
    if (!item || typeof item.url !== 'string') {
      throw new SourceError('The Dog API did not return a picture', { sourceId: 'the-dog-api' });
    }
    return imageRecord({
      pet: 'dog',
      url: item.url,
      sourceId: 'the-dog-api',
      sourceName: 'The Dog API',
      credit: 'The Dog API',
      creditUrl: 'https://www.thedogapi.com/',
      width: item.width,
      height: item.height,
      blobOk: false,
    });
  },
};
