// GET /api/downloader/pixiv/image?id=123456789&page=1&quality=regular
// GET /api/downloader/pixiv/image?url=<link i.pximg.net dari endpoint pixiv lain>
// Respons GAMBAR langsung (bukan JSON). i.pximg.net menolak request tanpa Referer pixiv, jadi lewat sini.
import { HttpError } from './_util.js';
import { int, oneOf, opt, ident, getPages, fetchPximg, IMAGE_QUALITIES } from './_pixiv.js';

export default {
  name: 'pixiv/image',
  category: 'Downloader',
  desc: 'Download an artwork page (or any i.pximg.net link) as an image file, max 4 MB.',
  image: true,
  codes: ['403', '404', '413', '502'],
  params: [
    { n: 'id', req: 0, ph: '123456789' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'quality', req: 0, opts: IMAGE_QUALITIES, ph: 'regular' },
    { n: 'url', req: 0, ph: 'https://i.pximg.net/img-master/img/2026/01/01/00/00/00/123456789_p0_master1200.jpg' },
  ],
  example: {},
  run: async (ctx) => {
    const q = ctx.query;
    let url = opt(q.url, 'url', 600);
    if (!url) {
      if (q.id === undefined || q.id === '') throw new HttpError(400, 'Provide either id or url.');
      const id = ident(q.id, 'id');
      const page = int(q.page, 'page', 1, 1, 500);
      const quality = oneOf(q.quality, 'quality', IMAGE_QUALITIES, 'regular');
      const pages = await getPages(id);
      const p = pages[page - 1];
      if (!p) throw new HttpError(404, `This artwork has no page ${page}.`);
      url = p[quality] || p.regular || p.original;
      if (!url) throw new HttpError(404, 'No image link for that quality.');
    }
    return { status: 200, ...(await fetchPximg(url)) };
  },
};
