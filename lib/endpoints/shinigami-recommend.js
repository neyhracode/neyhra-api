// GET /api/manga/shinigami/recommend?format=manhwa&page=1&size=10
import { int, oneOf, getRecommend, FORMATS } from './_shinigami.js';

export default {
  name: 'shinigami/recommend',
  category: 'Manga',
  desc: 'Recommended series by format.',
  codes: ['502'],
  params: [
    { n: 'format', req: 0, ph: 'manhwa' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'size', req: 0, t: 'number', ph: '10' },
  ],
  example: { status: 200, result: { meta: { page: 1 }, data: [{ manga_id: '05bbcbc4-56a6-47e6-ac36-1d482339a322', title: 'Series title' }] } },
  run: async (ctx) => ({
    status: 200,
    result: await getRecommend(
      oneOf(ctx.query.format, 'format', FORMATS, 'manga'),
      int(ctx.query.page, 'page', 1, 1, 1000),
      int(ctx.query.size, 'size', 10, 1, 100),
    ),
  }),
};
