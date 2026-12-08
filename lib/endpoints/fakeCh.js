// GET /maker/fakeCh?profile=<url foto>&name=...&followers=...&description=...&created=dd-mm-yyyy&reached=...&clean=...
// Tampilan info saluran (channel) WhatsApp Android palsu. Responsnya GAMBAR (JPEG) langsung.
// Menggunakan modul ESM lib/assets/canvas-fakeCh.js ("Canvas fake channel WhatsApp" by Razeerh).
import { renderChannel, parseDate, toNumber } from '../assets/canvas-fakeCh.js';
import { HttpError, text } from './_util.js';
import { fetchImageBuffer } from './_image.js';

// parseDate/toNumber melempar Error biasa untuk input salah -> jadikan 400.
const check = (fn) => {
  try { return fn(); } catch (e) { throw new HttpError(400, e.message); }
};

export default {
  category: 'Maker',
  desc: 'Tampilan info saluran WhatsApp palsu (nama, pengikut, deskripsi, tanggal dibuat, akun dijangkau). Mengembalikan gambar langsung.',
  image: true,
  params: [
    { n: 'profile', req: 1, ph: 'https://example.com/foto.jpg' },
    { n: 'name', req: 1, ph: 'Neyhra Updates' },
    { n: 'followers', req: 1, t: 'number', ph: '12500' },
    { n: 'description', req: 0, ph: 'Info terbaru seputar Neyhra API' },
    { n: 'created', req: 1, ph: '20-08-2026' },
    { n: 'reached', req: 1, t: 'number', ph: '8400' },
    { n: 'clean', req: 1, t: 'number', ph: '9800' },
  ],
  example: {},
  run: async (ctx) => {
    const q = ctx.query;
    const name = text(q.name, 60, 'name');
    const description = q.description ? text(q.description, 500, 'description') : '';

    const followers = check(() => toNumber(text(q.followers, 15, 'followers'), 'followers'));
    const reached = check(() => toNumber(text(q.reached, 15, 'reached'), 'reached'));
    const clean = check(() => toNumber(text(q.clean, 15, 'clean'), 'clean'));
    const created = check(() => parseDate(text(q.created, 10, 'created')));

    const profile = await fetchImageBuffer(text(q.profile, 2000, 'profile'), 'profile');

    const buffer = await renderChannel({ profile, name, followers, description, created, reached, clean });
    return { status: 200, binary: buffer, contentType: 'image/jpeg' };
  },
};
