// GET /api/manga/shinigami/latest?page=1&size=24
import { int, getLatest } from './_shinigami.js';

export default {
  name: 'shinigami/latest',
  category: 'Manga',
  desc: 'Latest updated series.',
  codes: ['502'],
  params: [
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'size', req: 0, t: 'number', ph: '24' },
  ],
  example: { status: 200, result: { meta: { page: 1, has_next: true }, data: [{ manga_id: '05bbcbc4-56a6-47e6-ac36-1d482339a322', title: 'Series title' }] } },
  run: async (ctx) => ({
    status: 200,
    result: await getLatest(int(ctx.query.page, 'page', 1, 1, 1000), int(ctx.query.size, 'size', 24, 1, 100)),
  }),
};
