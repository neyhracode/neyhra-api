// GET /api/search/tiktok/users?q=<kata kunci>&count=5
import { text, int } from './_util.js';
import { search, run } from './_tiktok.js';

export default {
  name: 'tiktok/users',
  category: 'Search',
  desc: 'Search TikTok accounts.',
  codes: ['502'],
  params: [
    { n: 'q', req: 1, ph: 'tiktok' },
    { n: 'count', req: 0, t: 'number', ph: '5' },
  ],
  example: { status: 200, result: { type: 'users', query: 'tiktok', users: [{ username: 'tiktok', nickname: 'TikTok', bio: 'Bio text', followers: 80000000, following: 10, likes: 200000000, videoCount: 1500, verified: true, private: false }], engine: 'tikwm' } },
  run: async (ctx) => {
    const q = text(ctx.query.q, 100, 'q').trim();
    const result = await run(() => search(q, { type: 'users', count: int(ctx.query.count, 'count', 5, 1, 10) }));
    return { status: 200, result };
  },
};
