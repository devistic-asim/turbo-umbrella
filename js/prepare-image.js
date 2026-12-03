import { sniffImage } from './format.js';
import { stripMetadata } from './metadata.js';

function scaleTo(width, height, maxEdge) {
  if (!maxEdge || Math.max(width, height) <= maxEdge) return { width, height, resized: false };
  const ratio = maxEdge / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
    resized: true,
  };
}

function outputMime(sourceMime, format) {
  if (format === 'image/webp' || format === 'image/jpeg' || format === 'image/png') return format;
  if (sourceMime === 'image/png' || sourceMime === 'image/jpeg' || sourceMime === 'image/webp') return sourceMime;
  return 'image/webp';
}

function canvasBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(Object.assign(new Error('ENCODE_FAILED'), { code: 'ENCODE_FAILED' }));
      else resolve(blob);
    }, mime, quality);
  });
}

/**
 * Keep the original bytes when the person asked for the original and no resize.
 * Any redraw drops metadata, because a canvas only has pixels.
 */
export async function prepareImage(file, options) {
  const source = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImage(source);
  if (!mime) throw Object.assign(new Error('NOT_IMAGE'), { code: 'NOT_IMAGE' });
  let bitmap;
  try {
    bitmap = await createImageBitmap(new Blob([source], { type: mime }));
  } catch {
    throw Object.assign(new Error('UNREADABLE'), { code: 'UNREADABLE' });
  }
  const sourceWidth = bitmap.width;
  const sourceHeight = bitmap.height;
  const sized = scaleTo(sourceWidth, sourceHeight, Number(options.maxEdge) || 0);
  const mimeOut = outputMime(mime, options.format || 'original');
  const mustRedraw = options.format !== 'original' || sized.resized || mimeOut !== mime;
  if (!mustRedraw) {
    bitmap.close?.();
    const canStrip = mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp';
    if (!options.stripExif || !canStrip) {
      return {
        blob: new Blob([source], { type: mime }),
        mime,
        width: sourceWidth,
        height: sourceHeight,
        originalBytes: source.length,
        storedBytes: source.length,
        exifStripped: false,
        note: options.stripExif ? 'UNSTRIPPABLE' : 'KEPT',
      };
    }
    const stripped = stripMetadata(source, mime);
    const bytes = stripped.supported ? stripped.bytes : source;
    return {
      blob: new Blob([bytes], { type: mime }),
      mime,
      width: sourceWidth,
      height: sourceHeight,
      originalBytes: source.length,
      storedBytes: bytes.length,
      exifStripped: !!stripped.supported,
      note: stripped.changed ? 'REMOVED' : 'CLEAN',
    };
  }
  const canvas = document.createElement('canvas');
  canvas.width = sized.width;
  canvas.height = sized.height;
  const context = canvas.getContext('2d');
  if (mimeOut === 'image/jpeg') {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, sized.width, sized.height);
  }
  context.drawImage(bitmap, 0, 0, sized.width, sized.height);
  bitmap.close?.();
  let blob;
  let finalMime = mimeOut;
  try {
    blob = await canvasBlob(canvas, mimeOut, mimeOut === 'image/png' ? undefined : Number(options.quality) || 0.82);
  } catch (error) {
    if (mimeOut === 'image/jpeg') throw error;
    blob = await canvasBlob(canvas, 'image/jpeg', Number(options.quality) || 0.82);
    finalMime = 'image/jpeg';
  }
  return {
    blob,
    mime: blob.type || finalMime,
    width: sized.width,
    height: sized.height,
    originalBytes: source.length,
    storedBytes: blob.size,
    exifStripped: true,
    note: 'REENCODED',
  };
}
