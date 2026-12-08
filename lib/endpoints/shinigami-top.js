// GET /api/manga/shinigami/top?filter=all_time&page=1&size=10
import { int, oneOf, getTop, TOP_FILTERS } from './_shinigami.js';

export default {
  name: 'shinigami/top',
  category: 'Manga',
  desc: 'Top ranked series.',
  codes: ['502'],
  params: [
    { n: 'filter', req: 0, ph: 'all_time' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'size', req: 0, t: 'number', ph: '10' },
  ],
  example: { status: 200, result: { meta: { page: 1 }, data: [{ manga_id: '05bbcbc4-56a6-47e6-ac36-1d482339a322', title: 'Series title' }] } },
  run: async (ctx) => ({
    status: 200,
    result: await getTop(
      oneOf(ctx.query.filter, 'filter', TOP_FILTERS, 'all_time'),
      int(ctx.query.page, 'page', 1, 1, 1000),
      int(ctx.query.size, 'size', 10, 1, 100),
    ),
  }),
};
