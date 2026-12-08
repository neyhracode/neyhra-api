// GET /api/stalk/pixiv/works?id=<id atau link profil>&category=illust&page=1&size=30
import { int, oneOf, ident, getWorks, WORK_CATEGORIES } from './_pixiv.js';

export default {
  name: 'pixiv/works',
  category: 'Stalk',
  desc: 'Artworks by an artist (illustrations or manga), newest first, with real pagination.',
  codes: ['403', '404', '502'],
  params: [
    { n: 'id', req: 1, ph: '1234' },
    { n: 'category', req: 0, opts: WORK_CATEGORIES, ph: 'illust' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'size', req: 0, t: 'number', ph: '30' },
  ],
  example: {
    status: 200,
    result: { id: '1234', category: 'illust', page: 1, limit: 30, total: 120, pageCount: 4, hasMore: true, results: [{ id: '123456789', title: 'Artwork title', type: 'illust', rating: 'all', pageCount: 1, url: 'https://www.pixiv.net/artworks/123456789' }] },
  },
  run: async (ctx) => {
    const q = ctx.query;
    return {
      status: 200,
      result: await getWorks(ident(q.id, 'id'), oneOf(q.category, 'category', WORK_CATEGORIES, 'illust'), int(q.page, 'page', 1, 1, 1000), int(q.size, 'size', 30, 1, 100)),
    };
  },
};
