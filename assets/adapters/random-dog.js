import { getJson } from '../http.js';
import { SourceError, imageRecord, isRasterImageUrl, isVideoUrl } from './shared.js';

export const randomDog = {
  id: 'random-dog',
  pet: 'dog',
  name: 'random.dog',
  credit: 'random.dog',
  creditUrl: 'https://random.dog/',
  hosts: ['random.dog'],
  blobOk: true,
  summary: 'Random dog file. Some responses are videos; those are skipped. JSON and images allow cross-origin reads.',
  async fetchRandom(ctx) {
    let last = 'random.dog did not return a still picture';
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const data = await getJson(ctx.fetch, 'https://random.dog/woof.json', ctx);
      const url = data?.url;
      if (typeof url !== 'string') {
        last = 'random.dog returned an unexpected response';
        continue;
      }
      if (isVideoUrl(url) || !isRasterImageUrl(url)) {
        last = 'random.dog returned a video';
        continue;
      }
      return imageRecord({
        pet: 'dog',
        url,
        sourceId: 'random-dog',
        sourceName: 'random.dog',
        credit: 'random.dog',
        creditUrl: 'https://random.dog/',
        blobOk: true,
      });
    }
    throw new SourceError(last, { sourceId: 'random-dog' });
  },
};
