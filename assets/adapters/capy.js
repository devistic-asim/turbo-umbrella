import { getJson } from '../http.js';
import { SourceError, cleanText, imageRecord } from './shared.js';

export function capyHttps(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new SourceError('capy.lol returned an unusable address', { sourceId: 'capy' });
  }
  if (parsed.hostname !== 'api.capy.lol') {
    throw new SourceError('capy.lol returned an unexpected host', { sourceId: 'capy' });
  }
  if (!/^\/v1\/capybara\/\d+$/.test(parsed.pathname)) {
    throw new SourceError('capy.lol returned an unexpected picture address', { sourceId: 'capy' });
  }
  parsed.protocol = 'https:';
  parsed.search = '';
  parsed.hash = '';
  return parsed.href;
}

function record(item) {
  const alt = cleanText(item?.alt, 'Capybara from capy.lol');
  return imageRecord({
    pet: 'capybara',
    url: capyHttps(item?.url || ''),
    sourceId: 'capy',
    sourceName: 'capy.lol',
    credit: 'capy.lol',
    creditUrl: 'https://capy.lol/',
    alt,
    width: item?.width,
    height: item?.height,
    blobOk: true,
  });
}

async function catalog(ctx) {
  if (ctx.cache?.capys) return ctx.cache.capys;
  const data = await getJson(ctx.fetch, 'https://api.capy.lol/v1/capybaras?json=true', ctx);
  const items = Array.isArray(data?.data) ? data.data.slice() : [];
  items.sort((a, b) => Number(a.index) - Number(b.index));
  if (items.length === 0 || data?.success !== true) {
    throw new SourceError('capy.lol did not return a catalog', { sourceId: 'capy' });
  }
  if (ctx.cache) ctx.cache.capys = items;
  return items;
}

export const capy = {
  id: 'capy',
  pet: 'capybara',
  name: 'capy.lol',
  credit: 'capy.lol',
  creditUrl: 'https://capy.lol/',
  hosts: ['api.capy.lol', 'capy.lol'],
  blobOk: true,
  summary: 'Random capybara, plus a small full catalog for pet of the day. Observed limit: 500 requests per 30 seconds. JSON uses http URLs; this page asks for the same path over https.',
  async fetchRandom(ctx) {
    const data = await getJson(ctx.fetch, 'https://api.capy.lol/v1/capybara?json=true', ctx);
    if (data?.success !== true || !data.data) {
      throw new SourceError('capy.lol did not return a picture', { sourceId: 'capy' });
    }
    return record(data.data);
  },
  async fetchStable(ctx) {
    const items = await catalog(ctx);
    return record(items[ctx.hash % items.length]);
  },
};
