import { SourceError } from './shared.js';
import { dogCeo } from './dog-ceo.js';
import { theDogApi } from './the-dog-api.js';
import { randomDog } from './random-dog.js';
import { theCatApi } from './the-cat-api.js';
import { cataas } from './cataas.js';
import { randomFox } from './random-fox.js';
import { randomDuck } from './random-duck.js';
import { bunnies } from './bunnies.js';
import { capy } from './capy.js';

export { assertAllowedUrl, ALLOWED_HOSTS } from './shared.js';

export const ADAPTERS = [
  dogCeo,
  theDogApi,
  randomDog,
  theCatApi,
  cataas,
  randomFox,
  randomDuck,
  bunnies,
  capy,
];

export const BY_ID = Object.fromEntries(ADAPTERS.map((adapter) => [adapter.id, adapter]));

export const PETS = [
  { id: 'dog', label: 'Dogs', chain: ['dog-ceo', 'the-dog-api', 'random-dog'], stable: 'dog-ceo' },
  { id: 'cat', label: 'Cats', chain: ['the-cat-api', 'cataas'], stable: 'cataas' },
  { id: 'fox', label: 'Foxes', chain: ['random-fox'], stable: 'random-fox' },
  { id: 'duck', label: 'Ducks', chain: ['random-duck'], stable: 'random-duck' },
  { id: 'bunny', label: 'Bunnies', chain: ['bunnies'], stable: 'bunnies' },
  { id: 'capybara', label: 'Capybaras', chain: ['capy'], stable: 'capy' },
];

export const PET_IDS = PETS.map((pet) => pet.id);

export function petById(id) {
  return PETS.find((pet) => pet.id === id) || null;
}

export function sourceForUrl(url) {
  const host = new URL(url).hostname;
  return ADAPTERS.find((adapter) => adapter.hosts.includes(host)) || null;
}

function chainFor(petId) {
  const pet = petById(petId);
  if (!pet) throw new SourceError('Unknown pet');
  return pet.chain.map((id) => BY_ID[id]);
}

export async function fetchFromChain(chain, ctx) {
  const attempts = [];
  for (const adapter of chain) {
    ctx.onStatus?.({ id: adapter.id, state: 'loading' });
    try {
      const image = await adapter.fetchRandom(ctx);
      ctx.onStatus?.({ id: adapter.id, state: 'ok' });
      return { image, attempts };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed';
      attempts.push({ id: adapter.id, message });
      ctx.onStatus?.({ id: adapter.id, state: 'down', message });
    }
  }
  throw new SourceError('Every source failed', { attempts });
}

export async function fetchNext(ctx) {
  const pet = ctx.pet || 'all';
  if (ctx.breed) {
    if (pet !== 'dog' && pet !== 'all') {
      throw new SourceError('Breeds are a dog filter');
    }
    ctx.onStatus?.({ id: 'dog-ceo', state: 'loading' });
    try {
      const image = await dogCeo.fetchBreed(ctx.breed, ctx);
      ctx.onStatus?.({ id: 'dog-ceo', state: 'ok' });
      return { image, attempts: [] };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed';
      ctx.onStatus?.({ id: 'dog-ceo', state: 'down', message });
      throw new SourceError(message, { sourceId: 'dog-ceo', attempts: [{ id: 'dog-ceo', message }] });
    }
  }
  if (pet === 'all') {
    const rng = ctx.rng || Math.random;
    const pick = PET_IDS[Math.floor(rng() * PET_IDS.length)];
    return fetchFromChain(chainFor(pick), ctx);
  }
  return fetchFromChain(chainFor(pet), ctx);
}

export async function fetchStablePlan(plan, ctx) {
  const pet = petById(plan.pet);
  if (!pet) throw new SourceError('Unknown pet');
  const adapter = BY_ID[pet.stable];
  if (typeof adapter.fetchStable !== 'function') {
    throw new SourceError(`${adapter.name} cannot pin a picture to a date`, { sourceId: adapter.id });
  }
  ctx.onStatus?.({ id: adapter.id, state: 'loading' });
  try {
    const image = await adapter.fetchStable({ ...ctx, hash: plan.hash });
    ctx.onStatus?.({ id: adapter.id, state: 'ok' });
    return image;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'failed';
    ctx.onStatus?.({ id: adapter.id, state: 'down', message });
    throw error;
  }
}

export function failureText(petLabel, error) {
  const attempts = error?.attempts || [];
  if (!attempts.length) {
    return error?.message || `No ${petLabel} picture right now.`;
  }
  const detail = attempts
    .map((attempt) => `${BY_ID[attempt.id]?.name || attempt.id}: ${attempt.message}`)
    .join(' ');
  return `No ${petLabel} picture right now. ${detail} This page does not substitute a different photo.`;
}
