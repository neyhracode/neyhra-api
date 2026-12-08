// GET /api/stalk/tiktok/video?url=<link video>
import { text } from './_util.js';
import { getVideo, run } from './_tiktok.js';

export default {
  name: 'tiktok/video',
  category: 'Stalk',
  desc: 'TikTok video or photo post details.',
  codes: ['404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.tiktok.com/@tiktok/video/7106594312292453675' },
  ],
  example: { status: 200, result: { id: '7106594312292453675', url: 'https://www.tiktok.com/@tiktok/video/7106594312292453675', title: 'Video title', author: { username: 'tiktok', nickname: 'TikTok' }, stats: { likes: 1200, comments: 30, shares: 10, plays: 50000 } } },
  run: async (ctx) => {
    const { downloads, ...video } = await run(() => getVideo(text(ctx.query.url, 300, 'url')));
    return { status: 200, result: video };
  },
};
