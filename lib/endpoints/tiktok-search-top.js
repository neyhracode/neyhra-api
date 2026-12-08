// GET /api/search/tiktok/top?q=<kata kunci>&users=3&videos=5
import { text, int } from './_util.js';
import { search, run } from './_tiktok.js';

export default {
  name: 'tiktok/top',
  category: 'Search',
  desc: 'Search TikTok users and videos.',
  codes: ['502'],
  params: [
    { n: 'q', req: 1, ph: 'dance' },
    { n: 'users', req: 0, t: 'number', ph: '3' },
    { n: 'videos', req: 0, t: 'number', ph: '5' },
  ],
  example: { status: 200, result: { type: 'top', query: 'dance', users: [{ username: 'tiktok', nickname: 'TikTok', bio: 'Bio text', followers: 80000000, following: 10, likes: 200000000, videoCount: 1500, verified: true, private: false }], videos: [{ id: '7106594312292453675', url: 'https://www.tiktok.com/@tiktok/video/7106594312292453675', title: 'Video title', author: { username: 'tiktok', nickname: 'TikTok' }, stats: { likes: 1200, comments: 30, shares: 10, plays: 50000 } }], engine: 'tikwm+web' } },
  run: async (ctx) => {
    const q = text(ctx.query.q, 100, 'q').trim();
    const result = await run(() => search(q, { type: 'top', users: int(ctx.query.users, 'users', 3, 1, 10), videos: int(ctx.query.videos, 'videos', 5, 1, 20) }));
    return { status: 200, result };
  },
};
