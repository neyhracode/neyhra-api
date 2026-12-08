// GET /api/search/tiktok/feed?region=ID&count=10
import { int, oneOf } from './_util.js';
import { getFeed, run, REGIONS } from './_tiktok.js';

export default {
  name: 'tiktok/feed',
  category: 'Search',
  desc: 'Trending TikTok feed by region.',
  codes: ['502'],
  params: [
    { n: 'region', req: 0, opts: ['ID', 'US', 'SG', 'MY', 'JP', 'KR', 'TH', 'PH', 'VN', 'GB', 'DE', 'FR', 'BR', 'AU'], ph: 'ID' },
    { n: 'count', req: 0, t: 'number', ph: '10' },
  ],
  example: { status: 200, result: { region: 'ID', videos: [{ id: '7106594312292453675', url: 'https://www.tiktok.com/@tiktok/video/7106594312292453675', title: 'Video title', author: { username: 'tiktok', nickname: 'TikTok' }, stats: { likes: 1200, comments: 30, shares: 10, plays: 50000 } }] } },
  run: async (ctx) => {
    const region = oneOf(ctx.query.region, 'region', REGIONS.map((r) => r.toLowerCase()), 'id').toUpperCase();
    return { status: 200, result: await run(() => getFeed({ region, count: int(ctx.query.count, 'count', 10, 1, 30) })) };
  },
};
