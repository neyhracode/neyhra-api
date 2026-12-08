// GET /api/stalk/pixiv/bookmarks?id=<id atau link profil>&size=30&offset=0&tag=
// Butuh PIXIV_COOKIES di server.
import { int, opt, ident, getBookmarks } from './_pixiv.js';

export default {
  name: 'pixiv/bookmarks',
  category: 'Stalk',
  desc: 'Public bookmarks of an artist or user (needs the server Pixiv login).',
  codes: ['403', '404', '502'],
  premium: true, // butuh cookie Pixiv di server -> Premium/VIP
  params: [
    { n: 'id', req: 1, ph: '1234' },
    { n: 'size', req: 0, t: 'number', ph: '30' },
    { n: 'offset', req: 0, t: 'number', ph: '0' },
    { n: 'tag', req: 0, ph: 'VOCALOID' },
  ],
  example: {
    status: 200,
    result: { id: '1234', total: 80, limit: 30, offset: 0, results: [{ id: '123456789', title: 'Artwork title', type: 'illust', url: 'https://www.pixiv.net/artworks/123456789' }] },
  },
  run: async (ctx) => {
    const q = ctx.query;
    return { status: 200, result: await getBookmarks(ident(q.id, 'id'), int(q.size, 'size', 30, 1, 48), int(q.offset, 'offset', 0, 0, 100000), opt(q.tag, 'tag', 100) || '') };
  },
};
