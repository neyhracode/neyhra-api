// GET /api/search/pixiv/tag?q=VOCALOID
import { text } from './_util.js';
import { getTag } from './_pixiv.js';

export default {
  name: 'pixiv/tag',
  category: 'Search',
  desc: 'Info about one tag plus related tags.',
  codes: ['502'],
  params: [{ n: 'q', req: 1, ph: 'VOCALOID' }],
  example: { status: 200, result: { tag: 'VOCALOID', word: 'VOCALOID', pixpedia: null, related: [{ tag: '初音ミク', translations: { en: 'Hatsune Miku' } }] } },
  run: async (ctx) => ({ status: 200, result: await getTag(text(ctx.query.q, 100, 'q').trim()) }),
};
