// GET /api/stalk/pixiv/collection?id=<id atau link collection>
import { ident, getCollection } from './_pixiv.js';

export default {
  name: 'pixiv/collection',
  category: 'Stalk',
  desc: 'One collection with every artwork inside it.',
  codes: ['403', '404', '502'],
  params: [{ n: 'id', req: 1, ph: '5555' }],
  example: {
    status: 200,
    result: {
      id: '5555', userId: '1234', userName: 'Artist', title: 'Collection title', caption: 'About', tags: ['VOCALOID'], rating: 'all', url: 'https://www.pixiv.net/collections/5555',
      works: [{ id: '123456789', title: 'Artwork title', type: 'illust', url: 'https://www.pixiv.net/artworks/123456789' }],
    },
  },
  run: async (ctx) => ({ status: 200, result: await getCollection(ident(ctx.query.id, 'id')) }),
};
