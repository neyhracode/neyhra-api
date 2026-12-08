// Helper bersama untuk endpoint sticker.ly (berawalan "_" sehingga tidak dianggap endpoint).
import { StickerlyError, packThumbnail } from '../assets/stickerly.js';
import { HttpError } from './_util.js';

/** Jalankan fn dan ubah StickerlyError jadi HttpError dengan pesan yang rapi. */
export async function withStickerly(fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err instanceof StickerlyError) {
      if (err.kind === 'invalid_url') throw new HttpError(400, 'Not a valid sticker.ly link or pack ID.');
      if (err.kind === 'empty') throw new HttpError(404, 'No sticker pack found.');
      if (err.kind === 'http' && /tidak ditemukan/i.test(err.message)) throw new HttpError(404, 'Sticker pack not found on sticker.ly.');
      console.error('stickerly failed:', err.kind, err.message);
      throw new HttpError(502, 'Could not get a response from sticker.ly. Try again in a moment.', { expose: true });
    }
    console.error('stickerly failed:', err && err.message);
    throw new HttpError(502, 'Could not get a response from sticker.ly. Try again in a moment.', { expose: true });
  }
}

/** Ringkasan pack untuk hasil search (tanpa daftar stiker). */
export const packSummary = (p) => ({
  packId: p.packId,
  name: p.name,
  author: p.author,
  stickerCount: p.stickerCount,
  isAnimated: p.isAnimated,
  viewCount: p.viewCount,
  exportCount: p.exportCount,
  url: p.url,
  thumbnail: packThumbnail(p),
});
