// GET /api/search/tiktok/photos?q=<kata kunci>&count=10
import { text, int } from './_util.js';
import { search, run } from './_tiktok.js';

export default {
  name: 'tiktok/photos',
  category: 'Search',
  desc: 'Search TikTok photo posts.',
  codes: ['502'],
  params: [
    { n: 'q', req: 1, ph: 'sunset' },
    { n: 'count', req: 0, t: 'number', ph: '10' },
  ],
  example: { status: 200, result: { type: 'photos', query: 'sunset', videos: [{ id: '7106594312292453675', title: 'Photo post', images: ['https://p16.example/photo1.jpeg'] }], engine: 'tikwm(enrich)' } },
  run: async (ctx) => {
    const q = text(ctx.query.q, 100, 'q').trim();
    const result = await run(() => search(q, { type: 'photos', count: int(ctx.query.count, 'count', 10, 1, 30) }));
    return { status: 200, result };
  },
};
