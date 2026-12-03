import { base64ToBytes, bytesToBase64 } from './base64.js';
import { extForMime, isId, normalizeTags } from './format.js';

export const BACKUP_FORMAT = 'devistic-pictures-backup';
export const ZIP_FORMAT = 'devistic-pictures-zip';

function albumRecord(album) {
  if (!album || !isId(album.id)) throw new Error('BAD_BACKUP');
  const name = String(album.name || '').trim().slice(0, 80);
  if (!name) throw new Error('BAD_BACKUP');
  return { id: album.id, name, createdAt: Number(album.createdAt) || 0 };
}

function imageFields(image) {
  if (!image || !isId(image.id)) throw new Error('BAD_BACKUP');
  const mime = String(image.mime || '');
  if (!mime.startsWith('image/')) throw new Error('BAD_BACKUP');
  const albumId = image.albumId || null;
  if (albumId && !isId(albumId)) throw new Error('BAD_BACKUP');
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

export function buildBackup(albums, images, exportedAt = new Date().toISOString()) {
  return {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt,
    albums: albums.map(albumRecord),
    images: images.map((image) => ({
      ...imageFields(image),
      dataBase64: bytesToBase64(image.bytes),
    })),
  };
}

export function parseBackup(input) {
  let data = input;
  if (typeof input === 'string') {
    try { data = JSON.parse(input); }
    catch { throw new Error('BAD_BACKUP'); }
  }
  if (!data || data.format !== BACKUP_FORMAT || data.version !== 1) throw new Error('BAD_BACKUP');
  if (!Array.isArray(data.albums) || !Array.isArray(data.images)) throw new Error('BAD_BACKUP');
  const albums = data.albums.map(albumRecord);
  const seen = new Set(albums.map((album) => album.id));
  if (seen.size !== albums.length) throw new Error('BAD_BACKUP');
  const images = data.images.map((image) => {
    const fields = imageFields(image);
    if (seen.has(fields.id)) throw new Error('BAD_BACKUP');
    seen.add(fields.id);
    if (typeof image.dataBase64 !== 'string') throw new Error('BAD_BACKUP');
    let bytes;
    try { bytes = base64ToBytes(image.dataBase64); }
    catch { throw new Error('BAD_BACKUP'); }
    return { ...fields, bytes };
  });
  return { exportedAt: String(data.exportedAt || ''), albums, images };
}

export function buildZipEntries(albums, images, exportedAt = new Date().toISOString()) {
  const listed = images.map((image) => {
    const fields = imageFields(image);
    const file = `images/${fields.id}.${extForMime(fields.mime)}`;
    return { fields, file, bytes: image.bytes };
  });
  const manifest = {
    format: ZIP_FORMAT,
    version: 1,
    exportedAt,
    albums: albums.map(albumRecord),
    images: listed.map(({ fields, file }) => ({ ...fields, file })),
  };
  return [
    { name: 'manifest.json', bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) },
    ...listed.map(({ file, bytes }) => ({ name: file, bytes })),
  ];
}
