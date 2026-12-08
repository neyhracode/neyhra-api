/* ytdl3
   by: FruatreMaou
   tags: -
*/
// GET /api/downloader/ytdl3?url=<link youtube>  -> seluruh stream (video + audio) dari SnapAny
// Logika di _ytdl3.js (snapany.com).
import { text } from './_util.js';
import { normalizeYoutubeUrl } from './_ytdl.js';
import { BUDGET_MS } from './_ytfetch.js';
import { scrape } from './_ytdl3.js';

export default {
  name: 'ytdl3',
  category: 'Downloader',
  desc: 'YouTube downloader 3 (SnapAny): returns every available video and audio stream.',
  codes: ['400', '429', '502', '504'],
  params: [{ n: 'url', req: 1, ph: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' }],
  example: {
    status: 200,
    result: {
      medias: [
        {
          media_type: 'video', resource_url: 'https://...', preview_url: 'https://...', duration: 19,
          variants: [{ quality: 720, quality_label: '720p', fps: 30, video_ext: 'mp4', video_codec: 'avc1', video_url: 'https://...', video_proxy_url: 'https://...' }],
        },
        { media_type: 'audio', resource_url: 'https://...', resource_proxy_url: 'https://...', preview_url: 'https://...', duration: 19 },
      ],
    },
  },
  run: async (ctx) => {
    const url = normalizeYoutubeUrl(text(ctx.query.url, 500, 'url'));
    const result = await scrape(url, Date.now() + BUDGET_MS);
    return { status: 200, result };
  },
};
