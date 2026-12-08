// GET /api/downloader/tiktok/video?url=<link video>&quality=hd
import { text, oneOf } from './_util.js';
import { getDownload, run, QUALITIES } from './_tiktok.js';

export default {
  name: 'tiktok/video',
  category: 'Downloader',
  desc: 'Get TikTok video download links (no watermark).',
  codes: ['400', '404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.tiktok.com/@tiktok/video/7106594312292453675' },
    { n: 'quality', req: 0, opts: ['hd', 'sd', 'watermarked'], ph: 'hd' },
  ],
  example: { status: 200, result: { id: '7106594312292453675', title: 'Video title', quality: 'hd', download: 'https://www.tikwm.com/video/media/hdplay/xxx.mp4', downloads: { sd: 'https://...', hd: 'https://...', watermarked: 'https://...' } } },
  run: async (ctx) => {
    const result = await run(() => getDownload(text(ctx.query.url, 300, 'url'), { quality: oneOf(ctx.query.quality, 'quality', QUALITIES, 'hd') }));
    return { status: 200, result };
  },
};
