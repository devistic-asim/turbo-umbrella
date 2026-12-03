import { getJson } from '../http.js';
import { mixHash } from '../potd.js';
import {
  SourceError,
  breedLabel,
  encodeBreedPath,
  imageRecord,
} from './shared.js';

const LIST_URL = 'https://dog.ceo/api/breeds/list/all';

async function readDog(fetchImpl, url, options) {
  const data = await getJson(fetchImpl, url, options);
  if (!data || data.status !== 'success') {
    const detail = typeof data?.message === 'string' ? data.message : 'Dog CEO did not return a picture';
    throw new SourceError(detail, { sourceId: 'dog-ceo' });
  }
  return data;
}

export function flattenBreeds(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    throw new SourceError('Dog CEO breed list was unusable', { sourceId: 'dog-ceo' });
  }
  const breeds = [];
  for (const breed of Object.keys(message).sort()) {
    if (!/^[a-z0-9-]+$/i.test(breed)) continue;
    const subs = Array.isArray(message[breed]) ? message[breed] : [];
    const cleanSubs = subs.filter((sub) => /^[a-z0-9-]+$/i.test(sub)).sort();
    if (cleanSubs.length === 0) {
      breeds.push({ path: breed, label: breedLabel(breed, null) });
    } else {
      for (const sub of cleanSubs) {
        breeds.push({ path: `${breed}/${sub}`, label: breedLabel(breed, sub) });
      }
    }
  }
  if (breeds.length === 0) {
    throw new SourceError('Dog CEO breed list was empty', { sourceId: 'dog-ceo' });
  }
  return breeds;
}

async function breedCatalog(ctx) {
  if (ctx.cache?.dogBreeds) return ctx.cache.dogBreeds;
  const data = await readDog(ctx.fetch, LIST_URL, ctx);
  const breeds = flattenBreeds(data.message);
  if (ctx.cache) ctx.cache.dogBreeds = breeds;
  return breeds;
}

function record(url, breed) {
  return imageRecord({
    pet: 'dog',
    url,
    sourceId: 'dog-ceo',
    sourceName: 'Dog CEO',
    credit: 'Dog CEO',
    creditUrl: 'https://dog.ceo/dog-api/',
    breed,
    blobOk: true,
  });
}

export const dogCeo = {
  id: 'dog-ceo',
  pet: 'dog',
  name: 'Dog CEO',
  credit: 'Dog CEO',
  creditUrl: 'https://dog.ceo/dog-api/',
  hosts: ['dog.ceo', 'images.dog.ceo'],
  blobOk: true,
  summary: 'Random dog, full breed list, and one breed at a time. No key. JSON and images allow cross-origin reads.',
  async listBreeds(ctx) {
    return breedCatalog(ctx);
  },
  async fetchRandom(ctx) {
    const data = await readDog(ctx.fetch, 'https://dog.ceo/api/breeds/image/random', ctx);
    if (typeof data.message !== 'string') {
      throw new SourceError('Dog CEO did not return a picture', { sourceId: 'dog-ceo' });
    }
    return record(data.message, null);
  },
  async fetchBreed(path, ctx) {
    const encoded = encodeBreedPath(path);
    const data = await readDog(ctx.fetch, `https://dog.ceo/api/breed/${encoded}/images/random`, ctx);
    if (typeof data.message !== 'string') {
      throw new SourceError('Dog CEO did not return a picture', { sourceId: 'dog-ceo' });
    }
    const known = ctx.cache?.dogBreeds?.find((item) => item.path === path);
    return record(data.message, known?.label || ctx.breedLabel || null);
  },
  async fetchStable(ctx) {
    const breeds = await breedCatalog(ctx);
    const breed = breeds[ctx.hash % breeds.length];
    const encoded = encodeBreedPath(breed.path);
    const data = await readDog(ctx.fetch, `https://dog.ceo/api/breed/${encoded}/images`, ctx);
    if (!Array.isArray(data.message) || data.message.length === 0) {
      throw new SourceError(`${breed.label} has no pictures`, { sourceId: 'dog-ceo' });
    }
    const urls = data.message.filter((url) => typeof url === 'string').sort();
    if (urls.length === 0) {
      throw new SourceError(`${breed.label} has no pictures`, { sourceId: 'dog-ceo' });
    }
    return record(urls[mixHash(ctx.hash) % urls.length], breed.label);
  },
};
