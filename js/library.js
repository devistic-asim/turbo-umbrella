import { extForMime, isId, normalizeTags, utf8 } from './format.js';

export const LIBRARY_FORMAT = 'devistic-pictures-library';

const FILE_RE = /^images\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

export function aboutText(encrypted) {
  if (encrypted) {
    return [
      'Devistic Pictures library',
      'Every file except this note is encrypted with AES-256-GCM.',
      'The passphrase is not stored here.',
      'Open Pictures and load this library with the same passphrase.',
      '',
    ].join('\n');
  }
  return [
    'Devistic Pictures library',
    'These files were written by the Pictures app.',
    'The app did not encrypt them.',
    'They stay private only if this folder or repository is private.',
    '',
  ].join('\n');
}

function meta(image) {
  if (!image || !isId(image.id)) throw new Error('BAD_LIBRARY');
  const mime = String(image.mime || '');
  if (!mime.startsWith('image/')) throw new Error('BAD_LIBRARY');
  const albumId = image.albumId || null;
  if (albumId && !isId(albumId)) throw new Error('BAD_LIBRARY');
  return {
    id: image.id,
    name: String(image.name || 'Picture').slice(0, 180),
    notes: String(image.notes || '').slice(0, 4000),
    tags: normalizeTags(image.tags),
    albumId,
    favourite: !!image.favourite,
    createdAt: Number(image.createdAt) || 0,
    updatedAt: Number(image.updatedAt) || Number(image.createdAt) || 0,
    width: Number(image.width) || 0,
    height: Number(image.height) || 0,
    mime,
    originalBytes: Number(image.originalBytes) || 0,
    exifStripped: !!image.exifStripped,
  };
}

export function imageFileName(image, encrypted) {
  return `images/${image.id}.${extForMime(image.mime)}${encrypted ? '.enc' : ''}`;
}

export function buildLibraryPackage(albums, images, { encrypted = false, exportedAt = new Date().toISOString() } = {}) {
  const files = images.map((image) => ({ ...meta(image), file: imageFileName(image, encrypted) }));
  const manifest = {
    format: LIBRARY_FORMAT,
    version: 1,
    exportedAt,
    encrypted: !!encrypted,
    albums: (albums || []).map((album) => {
      if (!album || !isId(album.id)) throw new Error('BAD_LIBRARY');
      const name = String(album.name || '').trim().slice(0, 80);
      if (!name) throw new Error('BAD_LIBRARY');
      return { id: album.id, name, createdAt: Number(album.createdAt) || 0 };
    }),
    images: files.map(({ file, ...fields }) => ({ ...fields, file })),
  };
  return {
    manifest,
    manifestName: encrypted ? 'manifest.json.enc' : 'manifest.json',
    manifestBytes: utf8(JSON.stringify(manifest)),
    aboutName: 'ABOUT.txt',
    aboutBytes: utf8(aboutText(encrypted)),
    images: files,
  };
}

export function parseLibraryManifest(input) {
  let data = input;
  if (typeof input === 'string') {
    try { data = JSON.parse(input); }
    catch { throw new Error('BAD_LIBRARY'); }
  }
  if (!data || data.format !== LIBRARY_FORMAT || data.version !== 1) throw new Error('BAD_LIBRARY');
  if (!Array.isArray(data.albums) || !Array.isArray(data.images)) throw new Error('BAD_LIBRARY');
  const albums = data.albums.map((album) => {
    if (!album || !isId(album.id)) throw new Error('BAD_LIBRARY');
    const name = String(album.name || '').trim().slice(0, 80);
    if (!name) throw new Error('BAD_LIBRARY');
    return { id: album.id, name, createdAt: Number(album.createdAt) || 0 };
  });
  const seen = new Set(albums.map((album) => album.id));
  const images = data.images.map((image) => {
    const fields = meta(image);
    if (seen.has(fields.id)) throw new Error('BAD_LIBRARY');
    seen.add(fields.id);
    if (typeof image.file !== 'string' || !FILE_RE.test(image.file) || image.file.includes('..')) throw new Error('BAD_LIBRARY');
    return { ...fields, file: image.file };
  });
  return { encrypted: !!data.encrypted, exportedAt: String(data.exportedAt || ''), albums, images };
}

export function safeSyncTarget(value) {
  const owner = String(value.owner || '').trim();
  const repo = String(value.repo || '').trim();
  const branch = String(value.branch || '').trim();
  const name = /^[A-Za-z0-9_.-]+$/;
  if (!name.test(owner) || !name.test(repo)) throw new Error('BAD_TARGET');
  if (!branch || branch.length > 120 || branch.startsWith('/') || branch.includes('..')) throw new Error('BAD_TARGET');
  if (!/^[A-Za-z0-9._/-]+$/.test(branch)) throw new Error('BAD_TARGET');
  return { owner, repo, branch };
}
