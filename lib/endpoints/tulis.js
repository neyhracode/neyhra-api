// GET /api/tulis?text=<teks>&format=jpg|png&scale=1-4
// Menulis teks di atas template buku tulis. Responsnya GAMBAR langsung (bukan JSON).
// Mesin render: lib/tulis/canvas-tulis.js (script Canvas Tulis by Razeerh, tidak diubah).
import { HttpError, text } from './_util.js';
import canvasTulis from '../tulis/canvas-tulis.js'; // script asli (CommonJS), folder lib/tulis punya package.json type=commonjs

const { renderDiary } = canvasTulis;

export default {
  category: 'Maker',
  desc: 'Tulis teks di halaman buku tulis. Mengembalikan gambar langsung.',
  image: true,
  codes: ['404'],
  params: [
    { n: 'text', req: 1, ph: 'Halo semua, ini diary ku...' },
    { n: 'format', req: 0, ph: 'jpg' },
    { n: 'scale', req: 0, t: 'number', ph: '3' },
  ],
  example: {},
  run: async (ctx) => {
    const content = text(ctx.query.text, 2000, 'text');

    const fmt = String(ctx.query.format || 'jpg').toLowerCase();
    if (!['jpg', 'jpeg', 'png'].includes(fmt)) throw new HttpError(400, 'format must be jpg or png.');

    let scale = 3;
    if (ctx.query.scale !== undefined) {
      scale = Number(ctx.query.scale);
      if (!Number.isInteger(scale) || scale < 1 || scale > 4) throw new HttpError(400, 'scale must be a whole number from 1 to 4.');
    }

    try {
      const r = await renderDiary(content, { format: fmt === 'png' ? 'png' : 'jpeg', scale, maxChars: 2000, timeoutMs: 8000 });
      return { status: 200, binary: r.buffer, contentType: r.mime };
    } catch (e) {
      if (e && e.code === 'TEXT_TOO_LONG') throw new HttpError(400, e.message);
      if (e instanceof RangeError || (e && e.message === 'Teks kosong')) throw new HttpError(400, e.message);
      throw e;
    }
  },
};
