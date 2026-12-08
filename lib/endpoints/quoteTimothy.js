// GET /maker/quoteTimothy?title=<judul>&desc=<deskripsi>&format=jpg|png
// Kutipan ala Timothy. Responsnya GAMBAR langsung.
// Menggunakan modul ESM lib/assets/canvas-kataTimothy.js ("Canvas Kata Timothy" by Razeerh).
import { generate } from '../assets/canvas-kataTimothy.js';
import { HttpError, text } from './_util.js';

export default {
  category: 'Maker',
  desc: 'Kutipan ala Timothy dengan judul dan deskripsi kustom. Mengembalikan gambar langsung.',
  image: true,
  params: [
    { n: 'title', req: 1, ph: 'lu gak capek hidup begitu?' },
    { n: 'desc', req: 0, ph: 'Hidup Cuma Sekali, Jangan Jadi Pecundang' },
    { n: 'format', req: 0, opts: ['jpg', 'png'], ph: 'jpg' },
  ],
  example: {},
  run: async (ctx) => {
    const title = text(ctx.query.title, 120, 'title');
    const desc = ctx.query.desc ? text(ctx.query.desc, 200, 'desc') : '';

    const fmt = String(ctx.query.format || 'jpg').toLowerCase();
    if (!['jpg', 'jpeg', 'png'].includes(fmt)) throw new HttpError(400, 'format must be jpg or png.');
    const jpeg = fmt !== 'png';

    // quality 0-100 (nilai default modul aslinya 0.92 itu skala 0-1, terlalu rendah untuk napi-rs)
    const buffer = await generate(title, desc, { type: jpeg ? 'jpeg' : 'png', quality: 92 });
    return { status: 200, binary: buffer, contentType: jpeg ? 'image/jpeg' : 'image/png' };
  },
};
