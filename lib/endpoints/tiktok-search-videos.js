// GET /api/search/tiktok/videos?q=<kata kunci>&count=10&cursor=0
import { text, int } from './_util.js';
import { search, run } from './_tiktok.js';

export default {
  name: 'tiktok/videos',
  category: 'Search',
  desc: 'Search TikTok videos.',
  codes: ['502'],
  params: [
    { n: 'q', req: 1, ph: 'dance' },
    { n: 'count', req: 0, t: 'number', ph: '10' },
    { n: 'cursor', req: 0, t: 'number', ph: '0' },
  ],
  example: { status: 200, result: { type: 'videos', query: 'dance', videos: [{ id: '7106594312292453675', url: 'https://www.tiktok.com/@tiktok/video/7106594312292453675', title: 'Video title', author: { username: 'tiktok', nickname: 'TikTok' }, stats: { likes: 1200, comments: 30, shares: 10, plays: 50000 } }], hasMore: true, cursor: 10, engine: 'tikwm' } },
  run: async (ctx) => {
    const q = text(ctx.query.q, 100, 'q').trim();
    const result = await run(() => search(q, { type: 'videos', count: int(ctx.query.count, 'count', 10, 1, 30), cursor: int(ctx.query.cursor, 'cursor', 0, 0, 100000) }));
    return { status: 200, result };
  },
};
