export class SourceError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'SourceError';
    this.sourceId = options.sourceId || '';
    this.attempts = options.attempts || [];
  }
}

export const ALLOWED_HOSTS = new Set([
  'images.dog.ceo',
  'cdn2.thecatapi.com',
  'cdn2.thedogapi.com',
  'cataas.com',
  'randomfox.ca',
  'random.dog',
  'bunnies.media',
  'api.capy.lol',
  'random-d.uk',
]);

export function assertAllowedUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new SourceError('Source returned an unusable address');
  }
  if (parsed.protocol !== 'https:') {
    throw new SourceError('Source returned a non-https address');
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new SourceError('Source returned an unexpected host');
  }
  return parsed.href;
}

export function titleCase(value) {
  return String(value)
    .replace(/[-_]+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

const PRETTY = {
  germanshepherd: 'German Shepherd',
  mexicanhairless: 'Mexican Hairless',
  stbernard: 'St Bernard',
  shihtzu: 'Shih Tzu',
  cotondetulear: 'Coton de Tulear',
  labradoodle: 'Labradoodle',
  cockapoo: 'Cockapoo',
  bullterrier: 'Bull Terrier',
  cattledog: 'Cattle Dog',
};

const NOUN_BREEDS = new Set([
  'bulldog',
  'bullterrier',
  'cattledog',
  'collie',
  'corgi',
  'dane',
  'deerhound',
  'elkhound',
  'frise',
  'greyhound',
  'hound',
  'mastiff',
  'mountain',
  'ovcharka',
  'pinscher',
  'pointer',
  'poodle',
  'pyrenees',
  'retriever',
  'ridgeback',
  'schnauzer',
  'setter',
  'sheepdog',
  'spaniel',
  'spitz',
  'springer',
  'terrier',
  'waterdog',
  'wolfhound',
]);

export function prettyBreedWord(word) {
  const key = String(word || '').toLowerCase();
  return PRETTY[key] || titleCase(key);
}

export function breedLabel(breed, sub) {
  if (!sub) return prettyBreedWord(breed);
  if (NOUN_BREEDS.has(breed)) {
    return `${prettyBreedWord(sub)} ${prettyBreedWord(breed)}`;
  }
  return `${prettyBreedWord(breed)} ${prettyBreedWord(sub)}`;
}

export function encodeBreedPath(path) {
  const parts = String(path).split('/');
  if (parts.length < 1 || parts.length > 2 || parts.some((part) => !/^[a-z0-9-]+$/i.test(part))) {
    throw new SourceError('Unknown breed');
  }
  return parts.map(encodeURIComponent).join('/');
}

export function cleanText(value, fallback, max = 240) {
  if (typeof value !== 'string') return fallback;
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text) return fallback;
  return text.slice(0, max);
}

export function isRasterImageUrl(url) {
  return /\.(jpe?g|png|gif|webp)(?:[?#]|$)/i.test(url);
}

export function isVideoUrl(url) {
  return /\.(mp4|webm|ogg|mov|m4v)(?:[?#]|$)/i.test(url);
}

export function imageRecord(fields) {
  const url = assertAllowedUrl(fields.url);
  const sourceName = fields.sourceName;
  return {
    pet: fields.pet,
    url,
    sourceId: fields.sourceId,
    sourceName,
    credit: fields.credit,
    creditUrl: fields.creditUrl,
    breed: fields.breed || null,
    alt: cleanText(fields.alt, fields.breed ? `${fields.breed} from ${sourceName}` : `${fields.pet} from ${sourceName}`),
    blobOk: Boolean(fields.blobOk),
    width: Number.isFinite(fields.width) ? fields.width : null,
    height: Number.isFinite(fields.height) ? fields.height : null,
  };
}
