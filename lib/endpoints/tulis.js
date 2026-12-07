// GET /maker/tulis?text=<teks>&format=jpg|png&scale=1-4
// Menulis teks di atas template buku tulis. Responsnya GAMBAR langsung (bukan JSON).
// Menggunakan modul ESM lib/assets/canvas-tulis.js ("Canvas Tulis" by Razeerh).
import { renderDiary } from '../assets/canvas-tulis.js';
import { HttpError, text } from './_util.js';

const MAX_CHARS = 2000;

export default {
  category: 'Maker',
  desc: 'Tulis teks di halaman buku tulis. Mengembalikan gambar langsung.',
  image: true,
  params: [
    { n: 'text', req: 1, ph: 'Halo semua, ini diary ku...' },
    { n: 'format', req: 0, ph: 'jpg' },
    { n: 'scale', req: 0, t: 'number', ph: '3' },
  ],
  example: {},
  run: async (ctx) => {
    const content = text(ctx.query.text, MAX_CHARS, 'text');

    const fmt = String(ctx.query.format || 'jpg').toLowerCase();
    if (!['jpg', 'jpeg', 'png'].includes(fmt)) {
      throw new HttpError(400, 'format must be jpg or png.');
    }

    let scale = 3;
    if (ctx.query.scale !== undefined) {
      scale = Number(ctx.query.scale);
      if (!Number.isInteger(scale) || scale < 1 || scale > 4) {
        throw new HttpError(400, 'scale must be a whole number from 1 to 4.');
      }
    }

    try {
      const r = await renderDiary(content, {
        scale,
        format: fmt === 'png' ? 'png' : 'jpeg',
        maxChars: MAX_CHARS,
      });
      return { status: 200, binary: r.buffer, contentType: r.mime };
    } catch (err) {
      if (err instanceof RangeError || err instanceof TypeError || err?.message === 'Teks kosong') {
        throw new HttpError(400, err.message);
      }
      throw err;
    }
  },
};
