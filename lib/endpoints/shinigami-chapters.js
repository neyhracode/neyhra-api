// GET /api/manga/shinigami/chapters?id=<manga uuid>&page=1&size=24&order=desc
import { int, oneOf, uuid, getChapters } from './_shinigami.js';

export default {
  name: 'shinigami/chapters',
  category: 'Manga',
  desc: 'Chapter list of a series.',
  codes: ['404', '502'],
  params: [
    { n: 'id', req: 1, ph: '05bbcbc4-56a6-47e6-ac36-1d482339a322' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'size', req: 0, t: 'number', ph: '24' },
    { n: 'order', req: 0, ph: 'desc' },
  ],
  example: {
    status: 200,
    result: { meta: { page: 1, has_next: true }, data: [{ chapter_id: '0ddd5f8b-77ac-4055-af63-d61a36dbcb0a', chapter_number: 120, chapter_title: null, views: 1000, release_date: '2026-01-01' }] },
  },
  run: async (ctx) => ({
    status: 200,
    result: await getChapters(
      uuid(ctx.query.id, 'id'),
      int(ctx.query.page, 'page', 1, 1, 1000),
      int(ctx.query.size, 'size', 24, 1, 100),
      oneOf(ctx.query.order, 'order', ['asc', 'desc'], 'desc'),
    ),
  }),
};
