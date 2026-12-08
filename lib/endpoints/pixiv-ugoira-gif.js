// GET /api/downloader/pixiv/ugoira-gif?id=<id atau link>&size=360&fps=12
// Respons GIF animasi langsung (bukan JSON), dirakit dari zip ugoira ringan 600x600.
// Batas respons Vercel ~4,5 MB, jadi hasil dikecilkan otomatis (ukuran, toleransi warna, lalu jumlah frame) sampai muat.
import { HttpError } from './_util.js';
import { int, ident, getUgoira, fetchPximg } from './_pixiv.js';
import { readZip, decodeFrames, encodeGif, loadImage } from './_gif.js';

const GIF_LIMIT = 4_400_000; // byte, di bawah batas respons Vercel
const ZIP_MAX = 12 * 1024 * 1024; // zip sumber boleh lebih besar dari GIF hasil
const MAX_FRAMES = 120; // lebih dari ini frame dijarangkan dari awal
const TIME_BUDGET = 38_000; // ms, fungsi dibatasi 60 detik

/**
 * fps tetap: pilih frame sumber yang sedang tampil pada tiap waktu 1000/fps ms. Kecepatan putar tetap sama
 * (durasi total tidak berubah), fps lebih rendah = frame lebih sedikit = file lebih kecil.
 */
const resample = (list, fps) => {
  const total = list.reduce((a, f) => a + f.delay, 0);
  const n = Math.max(1, Math.round((total * fps) / 1000));
  const gap = 1000 / fps;
  const out = [];
  let i = 0, end = list[0].delay;
  for (let k = 0; k < n; k++) {
    const t = k * gap;
    while (t >= end && i < list.length - 1) end += list[++i].delay;
    out.push({ buf: list[i].buf, delay: gap });
  }
  return out;
};

/** Ambil tiap `step` frame; delay frame yang dilewati digabung supaya durasi total tetap sama. */
const thin = (list, step) => {
  if (step <= 1) return list;
  const out = [];
  for (let i = 0; i < list.length; i += step) {
    out.push({ buf: list[i].buf, delay: list.slice(i, i + step).reduce((a, f) => a + f.delay, 0) });
  }
  return out;
};

export default {
  name: 'pixiv/ugoira-gif',
  category: 'Downloader',
  desc: 'Ugoira (animated artwork) as one animated GIF, max ~4.4 MB. Quality is lowered automatically to fit. fps (1-50) is optional; without it the original frame timing is kept.',
  image: true,
  premium: true, // berat di CPU -> Premium/VIP
  codes: ['403', '404', '413', '502'],
  params: [
    { n: 'id', req: 1, ph: '123456789' },
    { n: 'size', req: 0, t: 'number', ph: '360' },
    { n: 'fps', req: 0, t: 'number', ph: '12' },
  ],
  example: {},
  run: async (ctx) => {
    const t0 = Date.now();
    const id = ident(ctx.query.id, 'id');
    const size = int(ctx.query.size, 'size', 360, 120, 480);
    const fps = int(ctx.query.fps, 'fps', 0, 1, 50); // 0 = pakai timing asli Pixiv

    const meta = await getUgoira(id);
    if (!meta || !meta.zip || !meta.frames?.length) throw new HttpError(404, 'This artwork is not an ugoira.');

    const { binary } = await fetchPximg(meta.zip, ZIP_MAX);
    let files;
    try { files = readZip(binary); } catch { throw new HttpError(502, 'Could not read the ugoira zip from Pixiv.'); }
    let list = meta.frames.map((f) => ({ buf: files.get(f.file), delay: Number(f.delay) || 100 })).filter((f) => f.buf);
    if (!list.length) throw new HttpError(502, 'The ugoira zip had no readable frames.');
    if (fps) list = resample(list, fps);
    list = thin(list, Math.ceil(list.length / MAX_FRAMES));

    let W, H;
    try { const first = await loadImage(list[0].buf); W = first.width; H = first.height; } catch { throw new HttpError(502, 'Could not decode the ugoira frames.'); }

    let dim = size, step = 1, tol = 0;
    for (let attempt = 0; attempt < 6; attempt++) {
      const sc = Math.min(1, dim / Math.max(W, H));
      const w = Math.max(1, Math.round(W * sc)), h = Math.max(1, Math.round(H * sc));
      const sel = thin(list, step);
      let gif;
      try { gif = encodeGif(await decodeFrames(sel.map((f) => f.buf), w, h), sel.map((f) => f.delay), w, h, tol); }
      catch (e) { console.error('ugoira-gif failed:', e && e.message); throw new HttpError(502, 'Could not build the GIF from the ugoira frames.'); }
      if (gif.length <= GIF_LIMIT) return { status: 200, binary: gif, contentType: 'image/gif' };
      if (Date.now() - t0 > TIME_BUDGET) break;
      // Terlalu besar: naikkan toleransi warna, kecilkan ukuran; kalau sudah sangat kecil, jarangkan frame.
      tol = tol ? tol * 2 : 108;
      const f = Math.max(0.5, Math.min(0.9, Math.sqrt(GIF_LIMIT / gif.length) * 0.92));
      if (dim * f < 140) step++; else dim = Math.round(dim * f);
    }
    throw new HttpError(413, 'This ugoira is too long to fit in a 4.4 MB GIF, even at reduced quality.');
  },
};
