// GET /api/stalk/pixiv/collections?id=<id atau link profil>
import { ident, getUserCollections } from './_pixiv.js';

export default {
  name: 'pixiv/collections',
  category: 'Stalk',
  desc: 'Collections (folders) made by an artist.',
  codes: ['403', '404', '502'],
  params: [{ n: 'id', req: 1, ph: '1234' }],
  example: {
    status: 200,
    result: [{ id: '5555', userId: '1234', userName: 'Artist', title: 'Collection title', caption: 'About', tags: ['VOCALOID'], rating: 'all', viewCount: 100, bookmarkCount: 10, url: 'https://www.pixiv.net/collections/5555' }],
  },
  run: async (ctx) => ({ status: 200, result: await getUserCollections(ident(ctx.query.id, 'id')) }),
};
