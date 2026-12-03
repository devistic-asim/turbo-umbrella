import { getJson } from '../http.js';
import { SourceError, imageRecord } from './shared.js';

/** Last filled catalog index on 2026-12-03 was skip 2211 (2212 cats). */
export const CATAAS_COUNT = 2212;

function catUrl(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(id)) {
    throw new SourceError('CATAAS returned an unexpected id', { sourceId: 'cataas' });
  }
  return `https://cataas.com/cat/${id}`;
}

function fromItem(item, alt) {
  if (item?.mimetype && !String(item.mimetype).startsWith('image/')) {
    throw new SourceError('CATAAS did not return a picture', { sourceId: 'cataas' });
  }
  return imageRecord({
    pet: 'cat',
    url: catUrl(item?.id),
    sourceId: 'cataas',
    sourceName: 'CATAAS',
    credit: 'CATAAS',
    creditUrl: 'https://cataas.com/',
    alt,
    blobOk: true,
  });
}

export const cataas = {
  id: 'cataas',
  pet: 'cat',
  name: 'CATAAS',
  credit: 'CATAAS',
  creditUrl: 'https://cataas.com/',
  hosts: ['cataas.com'],
  blobOk: true,
  summary: 'Random cat and a stable catalog (skip/limit) used for pet of the day. No key. JSON and images allow cross-origin reads.',
  async fetchRandom(ctx) {
    const data = await getJson(ctx.fetch, 'https://cataas.com/cat?json=true', ctx);
    const tags = Array.isArray(data?.tags) ? data.tags.slice(0, 3).join(', ') : '';
    return fromItem(data, tags ? `Cat from CATAAS (${tags})` : 'Cat from CATAAS');
  },
  async fetchStable(ctx) {
    const skip = ctx.hash % CATAAS_COUNT;
    const data = await getJson(ctx.fetch, `https://cataas.com/api/cats?limit=1&skip=${skip}`, ctx);
    const item = Array.isArray(data) ? data[0] : null;
    if (!item) {
      throw new SourceError('CATAAS catalog had no cat at that position', { sourceId: 'cataas' });
    }
    return fromItem(item, 'Cat from CATAAS');
  },
};
