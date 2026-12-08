// GET /api/stalk/pixiv/artwork?id=<id atau link>
import { ident, getArtwork } from './_pixiv.js';

export default {
  name: 'pixiv/artwork',
  category: 'Stalk',
  desc: 'Full artwork details: stats, tags with translations, every page, ugoira info.',
  codes: ['403', '404', '502'],
  params: [{ n: 'id', req: 1, ph: '123456789' }],
  example: {
    status: 200,
    result: {
      id: '123456789', title: 'Artwork title', description: 'Caption text', type: 'illust', rating: 'all', isAI: false,
      user: { id: '1234', name: 'Artist', account: 'artist', url: 'https://www.pixiv.net/users/1234' },
      tags: [{ tag: 'VOCALOID', locked: false }], width: 1200, height: 1600, pageCount: 1,
      images: { original: 'https://i.pximg.net/img-original/img/2026/01/01/00/00/00/123456789_p0.png', regular: 'https://i.pximg.net/img-master/img/2026/01/01/00/00/00/123456789_p0_master1200.jpg' },
      pages: [{ page: 1, width: 1200, height: 1600, original: 'https://i.pximg.net/img-original/img/2026/01/01/00/00/00/123456789_p0.png' }],
      stats: { view: 1000, like: 200, bookmark: 150, comment: 3 }, url: 'https://www.pixiv.net/artworks/123456789',
    },
  },
  run: async (ctx) => ({ status: 200, result: await getArtwork(ident(ctx.query.id, 'id')) }),
};
