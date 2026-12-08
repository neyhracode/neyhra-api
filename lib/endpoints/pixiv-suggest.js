// GET /api/search/pixiv/suggest?q=miku
import { text } from './_util.js';
import { getSuggestions } from './_pixiv.js';

export default {
  name: 'pixiv/suggest',
  category: 'Search',
  desc: 'Search suggestions: popular and recommended tags, good for autocomplete.',
  codes: ['502'],
  params: [{ n: 'q', req: 1, ph: 'miku' }],
  example: { status: 200, result: { word: 'miku', popular: [{ tag: '初音ミク', sampleIds: ['123456789'] }], recommended: [], recommendedByTag: [], translations: {}, thumbnails: [] } },
  run: async (ctx) => ({ status: 200, result: await getSuggestions(text(ctx.query.q, 100, 'q').trim()) }),
};
