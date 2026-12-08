// GET /api/search/pixiv/top-collections?size=20&offset=0
import { int, getTopCollections } from './_pixiv.js';

export default {
  name: 'pixiv/top-collections',
  category: 'Search',
  desc: 'Featured collections from the Pixiv collections front page.',
  codes: ['502'],
  params: [
    { n: 'size', req: 0, t: 'number', ph: '20' },
    { n: 'offset', req: 0, t: 'number', ph: '0' },
  ],
  example: {
    status: 200,
    result: [{ id: '5555', userId: '1234', userName: 'Artist', title: 'Collection title', tags: ['VOCALOID'], rating: 'all', url: 'https://www.pixiv.net/collections/5555' }],
  },
  run: async (ctx) => ({
    status: 200,
    result: await getTopCollections(int(ctx.query.size, 'size', 20, 1, 100), int(ctx.query.offset, 'offset', 0, 0, 1000)),
  }),
};
