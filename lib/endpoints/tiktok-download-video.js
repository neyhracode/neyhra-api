// GET /api/downloader/tiktok/video?url=<link video>&quality=hd
import { text, oneOf, flag } from './_util.js';
import { getDownload, run, QUALITIES } from './_tiktok.js';

export default {
  name: 'tiktok/video',
  category: 'Downloader',
  desc: 'Get TikTok video download links (no watermark).',
  codes: ['400', '404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.tiktok.com/@tiktok/video/7106594312292453675' },
    { n: 'quality', req: 0, opts: ['hd', 'sd', 'watermarked'], ph: 'hd' },
    { n: 'full', req: 0, opts: ['false', 'true'], ph: 'false' },
  ],
  example: { status: 200, result: { id: '7106594312292453675', title: 'Video title', quality: 'hd', download: 'https://www.tikwm.com/video/media/hdplay/xxx.mp4' } },
  run: async (ctx) => {
    const full = flag(ctx.query.full, 'full') === true;
    const raw = await run(() => getDownload(text(ctx.query.url, 300, 'url'), { quality: oneOf(ctx.query.quality, 'quality', QUALITIES, 'hd') }));
    const { downloads, ...lean } = raw; // downloads = semua kualitas; hanya keluar kalau full=true
    return { status: 200, result: full ? raw : lean };
  },
};
