// GET /api/stalk/tiktok/user?username=<nama>&videos=0
import { text, int } from './_util.js';
import { getUser, run } from './_tiktok.js';

export default {
  name: 'tiktok/user',
  category: 'Stalk',
  desc: 'TikTok profile info by username.',
  codes: ['404', '502'],
  params: [
    { n: 'username', req: 1, ph: 'tiktok' },
    { n: 'videos', req: 0, t: 'number', ph: '0' },
  ],
  example: { status: 200, result: { username: 'tiktok', nickname: 'TikTok', bio: 'Bio text', followers: 80000000, following: 10, likes: 200000000, videoCount: 1500, verified: true, private: false } },
  run: async (ctx) => {
    const result = await run(() => getUser(text(ctx.query.username, 200, 'username'), { videos: int(ctx.query.videos, 'videos', 0, 0, 30) }));
    return { status: 200, result };
  },
};
