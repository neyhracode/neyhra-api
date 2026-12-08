// GET /api/stalk/pixiv/following?id=<id atau link profil>&size=24&offset=0
// Butuh PIXIV_COOKIES di server.
import { int, ident, getFollowing } from './_pixiv.js';

export default {
  name: 'pixiv/following',
  category: 'Stalk',
  desc: 'Artists a user follows (needs the server Pixiv login).',
  codes: ['403', '404', '502'],
  premium: true, // butuh cookie Pixiv di server -> Premium/VIP
  params: [
    { n: 'id', req: 1, ph: '1234' },
    { n: 'size', req: 0, t: 'number', ph: '24' },
    { n: 'offset', req: 0, t: 'number', ph: '0' },
  ],
  example: { status: 200, result: { id: '1234', total: 10, results: [{ id: '5678', name: 'Another artist', image: 'https://i.pximg.net/user-profile/img/2026/01/01/00/00/00/5678_50.jpg', isFollowed: false }] } },
  run: async (ctx) => {
    const q = ctx.query;
    return { status: 200, result: await getFollowing(ident(q.id, 'id'), int(q.size, 'size', 24, 1, 24), int(q.offset, 'offset', 0, 0, 100000)) };
  },
};
