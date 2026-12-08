/* ytdl2
   by: FruatreMaou
   tags: -
*/
// GET /api/downloader/ytdl2?url=<link youtube>&mode=list      -> info video (default kalau mode kosong)
// GET /api/downloader/ytdl2?url=<link youtube>&mode=video:720 -> info video + hasil resolve link unduhan
// Logika di _ytdl2.js (youtubetoolkit.com).
import { text, oneOf } from './_util.js';
import { normalizeYoutubeUrl } from './_ytdl.js';
import { BUDGET_MS } from './_ytfetch.js';
import { scrape } from './_ytdl2.js';

const MODES = ['list', 'video:4k', 'video:1440', 'video:1080', 'video:720', 'video:480', 'video:360', 'audio:320', 'audio:192', 'audio:128'];

export default {
  name: 'ytdl2',
  category: 'Downloader',
  desc: 'YouTube downloader 2 (youtubetoolkit): mode=list for video info, or a mode (video:1080, audio:320, ...) to resolve a download.',
  codes: ['400', '429', '502', '504'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' },
    { n: 'mode', req: 0, opts: MODES, ph: 'list' },
  ],
  example: {
    status: 200,
    result: {
      analyze: { data: { video_id: 'jNQXAC9IVRw', title: 'Me at the zoo', default_mode: 'video:720' } },
      resolve: {},
    },
  },
  run: async (ctx) => {
    const url = normalizeYoutubeUrl(text(ctx.query.url, 500, 'url'));
    const mode = oneOf(ctx.query.mode, 'mode', MODES, 'list');
    const result = await scrape(url, mode === 'list' ? null : mode, Date.now() + BUDGET_MS);
    return { status: 200, result };
  },
};
