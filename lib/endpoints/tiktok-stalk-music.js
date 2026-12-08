// GET /api/stalk/tiktok/music?url=<link musik atau video>
import { text } from './_util.js';
import { getMusic, run } from './_tiktok.js';

export default {
  name: 'tiktok/music',
  category: 'Stalk',
  desc: 'TikTok sound info from a music or video link.',
  codes: ['404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.tiktok.com/@tiktok/video/7106594312292453675' },
  ],
  example: { status: 200, result: { id: '6689804660171082501', title: 'original sound', author: 'tiktok', original: true, duration: 15, pageUrl: 'https://www.tiktok.com/music/original-sound-6689804660171082501' } },
  run: async (ctx) => {
    const { playUrl, ...music } = await run(() => getMusic(text(ctx.query.url, 300, 'url')));
    return { status: 200, result: music };
  },
};
