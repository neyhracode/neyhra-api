/* ytdl4
   by: FruatreMaou
   tags: -
*/
// GET /api/downloader/ytdl4?url=<link youtube>&mode=video  -> files[] video (default)
// GET /api/downloader/ytdl4?url=<link youtube>&mode=audio  -> files[] audio
// Logika di _ytdl4.js (youtubedownloader.com.in).
import { text, oneOf } from './_util.js';
import { normalizeYoutubeUrl } from './_ytdl.js';
import { BUDGET_MS } from './_ytfetch.js';
import { scrape } from './_ytdl4.js';

const MODES = ['video', 'audio'];

export default {
  name: 'ytdl4',
  category: 'Downloader',
  desc: 'YouTube downloader 4 (youtubedownloader.com.in): mode=video or mode=audio, returns files with download links.',
  codes: ['400', '429', '502', '504'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' },
    { n: 'mode', req: 0, opts: MODES, ph: 'video' },
  ],
  example: {
    status: 200,
    result: {
      files: [{ download: 'https://...', pipe: 'https://...', quality: 'HD · Best', size: '1.2 MB', thumb: 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg', video_id: 'jNQXAC9IVRw' }],
    },
  },
  run: async (ctx) => {
    const url = normalizeYoutubeUrl(text(ctx.query.url, 500, 'url'));
    const mode = oneOf(ctx.query.mode, 'mode', MODES, 'video');
    const result = await scrape(url, mode, Date.now() + BUDGET_MS);
    return { status: 200, result };
  },
};
