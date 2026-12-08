// GET /api/manga/shinigami/comments?id=<manga/chapter uuid>&limit=20&offset=0
import { int, uuid, getComments } from './_shinigami.js';

export default {
  name: 'shinigami/comments',
  category: 'Manga',
  desc: 'Comments of a series or chapter.',
  codes: ['502'],
  params: [
    { n: 'id', req: 1, ph: '05bbcbc4-56a6-47e6-ac36-1d482339a322' },
    { n: 'limit', req: 0, t: 'number', ph: '20' },
    { n: 'offset', req: 0, t: 'number', ph: '0' },
  ],
  example: { status: 200, result: { data: [{ content: 'Nice chapter' }] } },
  run: async (ctx) => ({
    status: 200,
    result: await getComments(uuid(ctx.query.id, 'id'), int(ctx.query.limit, 'limit', 20, 1, 100), int(ctx.query.offset, 'offset', 0, 0, 100000)),
  }),
};
