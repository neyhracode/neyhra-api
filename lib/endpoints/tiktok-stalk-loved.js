// GET /api/stalk/tiktok/loved?username=<nama>&count=10&cursor=0
import { text, int } from './_util.js';
import { getUserLiked, run } from './_tiktok.js';

export default {
  name: 'tiktok/loved',
  category: 'Stalk',
  desc: 'Videos a TikTok user liked (if public).',
  codes: ['403', '404', '502'],
  params: [
    { n: 'username', req: 1, ph: 'tiktok' },
    { n: 'count', req: 0, t: 'number', ph: '10' },
    { n: 'cursor', req: 0, t: 'number', ph: '0' },
  ],
  example: { status: 200, result: { videos: [{ id: '7106594312292453675', url: 'https://www.tiktok.com/@tiktok/video/7106594312292453675', title: 'Video title', author: { username: 'tiktok', nickname: 'TikTok' }, stats: { likes: 1200, comments: 30, shares: 10, plays: 50000 } }], hasMore: true, cursor: 1700000000000, engine: 'tikwm' } },
  run: async (ctx) => {
    const result = await run(() => getUserLiked(text(ctx.query.username, 200, 'username'), { count: int(ctx.query.count, 'count', 10, 1, 30), cursor: int(ctx.query.cursor, 'cursor', 0, 0, Number.MAX_SAFE_INTEGER) }));
    return { status: 200, result };
  },
};
