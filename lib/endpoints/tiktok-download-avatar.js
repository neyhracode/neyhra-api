// GET /api/downloader/tiktok/avatar?input=<username atau link>&file=false
import { text, flag } from './_util.js';
import { getAvatar, fetchImage, run } from './_tiktok.js';

export default {
  name: 'tiktok/avatar',
  category: 'Downloader',
  desc: 'Get a TikTok profile picture (link or image file).',
  codes: ['404', '413', '502'],
  params: [
    { n: 'input', req: 1, ph: 'tiktok' },
    { n: 'file', req: 0, opts: ['false', 'true'], ph: 'false' },
  ],
  example: { status: 200, result: { username: 'tiktok', url: 'https://p16.example/avatar.jpeg', thumb: 'https://p16.example/avatar_thumb.jpeg' } },
  run: async (ctx) => {
    const wantFile = flag(ctx.query.file, 'file') === true;
    const avatar = await run(() => getAvatar(text(ctx.query.input, 300, 'input')));
    if (!wantFile) return { status: 200, result: avatar };
    const img = await run(() => fetchImage(avatar.url));
    return { status: 200, ...img };
  },
};
