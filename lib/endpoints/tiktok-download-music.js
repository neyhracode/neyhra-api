// GET /api/downloader/tiktok/music?url=<link musik atau video>
import { text } from './_util.js';
import { getAudio, run } from './_tiktok.js';

export default {
  name: 'tiktok/music',
  category: 'Downloader',
  desc: 'Get the audio link of a TikTok sound.',
  codes: ['404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.tiktok.com/@tiktok/video/7106594312292453675' },
  ],
  example: { status: 200, result: { id: '6689804660171082501', title: 'original sound', author: 'tiktok', playUrl: 'https://sf16.example/audio.mp3' } },
  run: async (ctx) => {
    return { status: 200, result: await run(() => getAudio(text(ctx.query.url, 300, 'url'))) };
  },
};
