// GET /api/nsfw/xnxx/download?url=<link video xnxx>
import { text } from './_util.js';
import { xnxxDownload, checkXnxxUrl } from './_xnxx.js';

export default {
  name: 'xnxx/download',
  category: 'NSFW',
  nsfw: true,
  premium: true, // Premium/VIP
  desc: 'XNXX video download links (low, high, HLS). Adult content.',
  codes: ['400', '404', '502'],
  params: [{ n: 'url', req: 1, ph: 'https://www.xnxx.com/video-abc/title' }],
  example: {
    status: 200,
    result: {
      id: '12345678', eid: 'abcdefg', title: 'Video title',
      videos: { '360p': 'https://cdn.example/low.mp4', '1080p': 'https://cdn.example/high.mp4', HLS: 'https://cdn.example/hls.m3u8' },
    },
  },
  run: async (ctx) => ({ status: 200, result: await xnxxDownload(checkXnxxUrl(text(ctx.query.url, 300, 'url'))) }),
};
