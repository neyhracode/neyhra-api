// GET /api/search/pixiv/discovery?mode=safe&size=20
import { int, oneOf, getDiscovery, SEARCH_MODES } from './_pixiv.js';

export default {
  name: 'pixiv/discovery',
  category: 'Search',
  desc: 'Random artworks picked by Pixiv. A different batch on every call.',
  codes: ['403', '502'],
  nsfw: [{ n: 'mode', v: ['r18'] }], // mode=r18 butuh cookie Pixiv -> Premium/VIP
  params: [
    { n: 'mode', req: 0, opts: SEARCH_MODES, ph: 'safe' },
    { n: 'size', req: 0, t: 'number', ph: '20' },
  ],
  example: {
    status: 200,
    result: [{ id: '123456789', title: 'Artwork title', type: 'illust', rating: 'all', userId: '1234', userName: 'Artist', tags: ['VOCALOID'], url: 'https://www.pixiv.net/artworks/123456789' }],
  },
  run: async (ctx) => ({
    status: 200,
    result: await getDiscovery(oneOf(ctx.query.mode, 'mode', SEARCH_MODES, 'safe'), int(ctx.query.size, 'size', 20, 1, 100)),
  }),
};
