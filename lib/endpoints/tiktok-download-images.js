// GET /api/downloader/tiktok/images?url=<link foto>&file=false&index=1
import { text, int, flag } from './_util.js';
import { getImages, fetchImage, run } from './_tiktok.js';

export default {
  name: 'tiktok/images',
  category: 'Downloader',
  desc: 'Get photos of a TikTok photo post (links or image file).',
  codes: ['404', '413', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.tiktok.com/@tiktok/photo/7106594312292453675' },
    { n: 'file', req: 0, opts: ['false', 'true'], ph: 'false' },
    { n: 'index', req: 0, t: 'number', ph: '1' },
  ],
  example: { status: 200, result: { id: '7106594312292453675', count: 2, images: ['https://p16.example/1.jpeg', 'https://p16.example/2.jpeg'] } },
  run: async (ctx) => {
    const wantFile = flag(ctx.query.file, 'file') === true;
    const post = await run(() => getImages(text(ctx.query.url, 300, 'url')));
    if (!wantFile) return { status: 200, result: post };
    const index = int(ctx.query.index, 'index', 1, 1, post.count); // file=true mengirim 1 foto (maks 4 MB)
    const img = await run(() => fetchImage(post.images[index - 1]));
    return { status: 200, ...img };
  },
};
