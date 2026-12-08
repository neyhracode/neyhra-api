// GET /downloader/tiktok/images?url=<link foto>
import { text } from './_util.js';
import { getImages, run } from './_tiktok.js';

export default {
  name: 'tiktok/images',
  category: 'Downloader',
  desc: 'Get all photos of a TikTok photo post.',
  codes: ['404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.tiktok.com/@tiktok/photo/7106594312292453675' },
  ],
  example: { status: 200, result: { id: '7106594312292453675', count: 2, images: ['https://p16.example/1.jpeg', 'https://p16.example/2.jpeg'] } },
  run: async (ctx) => {
    return { status: 200, result: await run(() => getImages(text(ctx.query.url, 300, 'url'))) };
  },
};
