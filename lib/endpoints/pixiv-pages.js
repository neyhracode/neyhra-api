// GET /api/downloader/pixiv/pages?id=<id atau link>
import { ident, getPages } from './_pixiv.js';

export default {
  name: 'pixiv/pages',
  category: 'Downloader',
  desc: 'Every page of an artwork (original, regular, small links). Numbering starts at 1.',
  codes: ['403', '404', '502'],
  params: [{ n: 'id', req: 1, ph: '123456789' }],
  example: {
    status: 200,
    result: { id: '123456789', count: 1, pages: [{ page: 1, width: 1200, height: 1600, original: 'https://i.pximg.net/img-original/img/2026/01/01/00/00/00/123456789_p0.png', regular: 'https://i.pximg.net/img-master/img/2026/01/01/00/00/00/123456789_p0_master1200.jpg' }] },
  },
  run: async (ctx) => {
    const id = ident(ctx.query.id, 'id');
    const pages = await getPages(id);
    return { status: 200, result: { id, count: pages.length, pages } };
  },
};
