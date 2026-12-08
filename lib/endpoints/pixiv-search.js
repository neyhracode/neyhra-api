// GET /api/search/pixiv/search?q=hatsune miku&page=1&mode=safe&order=date_d&type=all&noai=false&size=60
import { text } from './_util.js';
import { int, oneOf, flag, getSearch, SEARCH_MODES, SEARCH_ORDERS, SEARCH_TARGETS, SEARCH_TYPES } from './_pixiv.js';

const SEARCH_PAGE_LIMIT = 60; // ukuran halaman search pixiv

export default {
  name: 'pixiv/search',
  category: 'Search',
  desc: 'Search Pixiv artworks by tag or keyword.',
  codes: ['403', '502'],
  nsfw: [{ n: 'mode', v: ['r18'] }], // mode=r18 butuh cookie Pixiv -> Premium/VIP
  params: [
    { n: 'q', req: 1, ph: 'hatsune miku' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'mode', req: 0, opts: SEARCH_MODES, ph: 'safe' },
    { n: 'order', req: 0, opts: SEARCH_ORDERS, ph: 'date_d' },
    { n: 'target', req: 0, opts: SEARCH_TARGETS, ph: 's_tag' },
    { n: 'type', req: 0, opts: SEARCH_TYPES, ph: 'all' },
    { n: 'noai', req: 0, opts: ['false', 'true'], ph: 'false' },
    { n: 'size', req: 0, t: 'number', ph: '60' },
  ],
  example: { status: 200, result: { word: 'hatsune miku', page: 1, mode: 'safe', order: 'date_d', type: 'all', total: 12345, hasMore: true, relatedTags: ['VOCALOID'], results: [{ id: '123456789', title: 'Artwork title', type: 'illust', rating: 'all', isAI: false, userId: '1234', userName: 'Artist', pageCount: 1, tags: ['VOCALOID'], thumb: 'https://i.pximg.net/c/250x250_80_a2/img-master/img/2026/01/01/00/00/00/123456789_p0_square1200.jpg', url: 'https://www.pixiv.net/artworks/123456789' }] } },
  run: async (ctx) => {
    const q = ctx.query;
    const result = await getSearch({
      word: text(q.q, 100, 'q').trim(),
      page: int(q.page, 'page', 1, 1, 1000),
      mode: oneOf(q.mode, 'mode', SEARCH_MODES, 'safe'),
      order: oneOf(q.order, 'order', SEARCH_ORDERS, 'date_d'),
      target: oneOf(q.target, 'target', SEARCH_TARGETS, 's_tag'),
      type: oneOf(q.type, 'type', SEARCH_TYPES, 'all'),
      aiType: flag(q.noai, 'noai') === true ? 1 : undefined,
      limit: int(q.size, 'size', SEARCH_PAGE_LIMIT, 1, SEARCH_PAGE_LIMIT),
    });
    return { status: 200, result };
  },
};
