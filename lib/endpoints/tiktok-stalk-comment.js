// GET /api/stalk/tiktok/comment?url=<link video>&count=20&cursor=0
import { text, int } from './_util.js';
import { getComments, run } from './_tiktok.js';

export default {
  name: 'tiktok/comment',
  category: 'Stalk',
  desc: 'Comments of a TikTok video.',
  codes: ['404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.tiktok.com/@tiktok/video/7106594312292453675' },
    { n: 'count', req: 0, t: 'number', ph: '20' },
    { n: 'cursor', req: 0, t: 'number', ph: '0' },
  ],
  example: { status: 200, result: { videoId: '7106594312292453675', total: 120, hasMore: true, cursor: 20, comments: [{ id: '1', text: 'Nice!', likes: 5, replies: 0, user: { username: 'someone', nickname: 'Some One' } }] } },
  run: async (ctx) => {
    const result = await run(() => getComments(text(ctx.query.url, 300, 'url'), { count: int(ctx.query.count, 'count', 20, 1, 50), cursor: int(ctx.query.cursor, 'cursor', 0, 0, 100000) }));
    return { status: 200, result };
  },
};
