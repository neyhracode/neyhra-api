// GET /maker/memeKetagihan?title=<judul>&desc=<deskripsi>&format=jpg|png
// Meme "ketagihan" (thumbnail YouTube Kok Bisa?). Responsnya GAMBAR langsung.
// Menggunakan modul ESM lib/assets/canvas-memeKetagihan.js ("Canvas Meme Ketagihan" by Razeerh).
import { generateCanvas } from '../assets/canvas-memeKetagihan.js';
import { HttpError, text } from './_util.js';

export default {
  category: 'Maker',
  desc: 'Meme "ketagihan" dengan judul dan deskripsi kustom. Mengembalikan gambar langsung.',
  image: true,
  params: [
    { n: 'title', req: 1, ph: 'Vibe Coder?' },
    { n: 'desc', req: 0, ph: 'Vibe Coder...' },
    { n: 'format', req: 0, opts: ['jpg', 'png'], ph: 'jpg' },
  ],
  example: {},
  run: async (ctx) => {
    const title = text(ctx.query.title, 80, 'title');
    const desc = ctx.query.desc ? text(ctx.query.desc, 120, 'desc') : '';

    const fmt = String(ctx.query.format || 'jpg').toLowerCase();
    if (!['jpg', 'jpeg', 'png'].includes(fmt)) throw new HttpError(400, 'format must be jpg or png.');
    const jpeg = fmt !== 'png';

    const buffer = await generateCanvas({ title, description: desc, format: jpeg ? 'jpeg' : 'png', quality: 92 });
    return { status: 200, binary: buffer, contentType: jpeg ? 'image/jpeg' : 'image/png' };
  },
};
