// GET /api/manga/shinigami/search?q=martial&page=1&size=24
import { text } from './_util.js';
import { int, searchManga } from './_shinigami.js';

export default {
  name: 'shinigami/search',
  category: 'Manga',
  desc: 'Search series by keyword.',
  codes: ['502'],
  params: [
    { n: 'q', req: 1, ph: 'martial' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'size', req: 0, t: 'number', ph: '24' },
  ],
  example: { status: 200, result: { meta: { page: 1, has_next: false }, data: [{ manga_id: '05bbcbc4-56a6-47e6-ac36-1d482339a322', title: 'Series title' }] } },
  run: async (ctx) => ({
    status: 200,
    result: await searchManga(
      text(ctx.query.q, 200, 'q').trim(),
      int(ctx.query.page, 'page', 1, 1, 1000),
      int(ctx.query.size, 'size', 24, 1, 100),
    ),
  }),
};
