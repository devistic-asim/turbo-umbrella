import { decryptBytes, encryptBytes } from './crypto-box.js';
import { utf8Text } from './format.js';
import { buildLibraryPackage, parseLibraryManifest } from './library.js';

async function readNamed(dir, name) {
  const handle = await dir.getFileHandle(name);
  const file = await handle.getFile();
  return new Uint8Array(await file.arrayBuffer());
}

async function writeNamed(dir, name, bytes) {
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await writable.write(bytes);
  await writable.close();
}

export function folderSyncSupported() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export async function pickFolder() {
  return window.showDirectoryPicker({ id: 'devistic-pictures', mode: 'readwrite' });
}

export async function ensureFolderPermission(handle) {
  const options = { mode: 'readwrite' };
  if ((await handle.queryPermission(options)) === 'granted') return true;
  return (await handle.requestPermission(options)) === 'granted';
}

export async function pushFolder(handle, albums, images, passphrase, onProgress) {
  if (!images.length) throw Object.assign(new Error('EMPTY_LIBRARY'), { code: 'EMPTY_LIBRARY' });
  const encrypted = !!passphrase;
  const pack = buildLibraryPackage(albums, images, { encrypted });
  const root = await handle.getDirectoryHandle('devistic-pictures', { create: true });
  const imageDir = await root.getDirectoryHandle('images', { create: true });
  const total = pack.images.length + 2;
  let index = 0;
  const manifestBytes = encrypted ? await encryptBytes(pack.manifestBytes, passphrase) : pack.manifestBytes;
  await writeNamed(root, pack.manifestName, manifestBytes);
  await writeNamed(root, pack.aboutName, pack.aboutBytes);
  const otherManifest = encrypted ? 'manifest.json' : 'manifest.json.enc';
  try { await root.removeEntry(otherManifest); } catch { /* not there */ }
  const keep = new Set();
  for (const image of pack.images) {
    index += 1;
    if (onProgress) onProgress({ index, total, name: image.name });
    const source = images.find((item) => item.id === image.id);
    const plain = source.bytes;
    const bytes = encrypted ? await encryptBytes(plain, passphrase) : plain;
    const base = image.file.split('/').pop();
    keep.add(base);
    await writeNamed(imageDir, base, bytes);
  }
  for await (const [name, entry] of imageDir.entries()) {
    if (entry.kind === 'file' && !keep.has(name) && /^img_[a-f0-9]{32}\./.test(name)) {
      await imageDir.removeEntry(name);
    }
  }
  if (onProgress) onProgress({ index: total, total, name: '' });
}

export async function pullFolder(handle, passphrase, onProgress) {
  const root = await handle.getDirectoryHandle('devistic-pictures');
  let manifestBytes;
  let sealed = false;
  try {
    manifestBytes = await readNamed(root, 'manifest.json');
  } catch {
    manifestBytes = await readNamed(root, 'manifest.json.enc');
    sealed = true;
  }
  if (sealed) {
    if (!passphrase) throw new Error('NEED_PASS');
    manifestBytes = await decryptBytes(manifestBytes, passphrase);
  }
  const manifest = parseLibraryManifest(utf8Text(manifestBytes));
  const imageDir = await root.getDirectoryHandle('images');
  const images = [];
  let index = 0;
  for (const image of manifest.images) {
    index += 1;
    if (onProgress) onProgress({ index, total: manifest.images.length, name: image.name });
    const base = image.file.split('/').pop();
    let bytes = await readNamed(imageDir, base);
    if (base.endsWith('.enc')) {
      if (!passphrase) throw new Error('NEED_PASS');
      bytes = await decryptBytes(bytes, passphrase);
    }
    images.push({ ...image, bytes });
  }
  return { albums: manifest.albums, images };
}
