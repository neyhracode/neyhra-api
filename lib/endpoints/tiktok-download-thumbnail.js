// GET /api/downloader/tiktok/thumbnail?url=<link video>&variant=static&file=false
import { text, oneOf, flag } from './_util.js';
import { getThumbnail, fetchImage, run, COVER_VARIANTS } from './_tiktok.js';

export default {
  name: 'tiktok/thumbnail',
  category: 'Downloader',
  desc: 'Get a TikTok video thumbnail (link or image file).',
  codes: ['404', '413', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.tiktok.com/@tiktok/video/7106594312292453675' },
    { n: 'variant', req: 0, opts: ['static', 'origin', 'dynamic'], ph: 'static' },
    { n: 'file', req: 0, opts: ['false', 'true'], ph: 'false' },
    { n: 'full', req: 0, opts: ['false', 'true'], ph: 'false' },
  ],
  example: { status: 200, result: { videoId: '7106594312292453675', variant: 'static', url: 'https://p16.example/cover.jpeg' } },
  run: async (ctx) => {
    const wantFile = flag(ctx.query.file, 'file') === true;
    const thumb = await run(() => getThumbnail(text(ctx.query.url, 300, 'url'), { variant: oneOf(ctx.query.variant, 'variant', COVER_VARIANTS, 'static') }));
    if (!wantFile) {
      const { urls, ...lean } = thumb; // urls = semua variant; hanya keluar kalau full=true
      return { status: 200, result: flag(ctx.query.full, 'full') === true ? thumb : lean };
    }
    const img = await run(() => fetchImage(thumb.url));
    return { status: 200, ...img };
  },
};
