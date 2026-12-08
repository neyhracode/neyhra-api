// GET /api/downloader/ytdl?url=<link youtube>&key=list   -> info video + daftar opsi (default kalau key kosong)
// GET /api/downloader/ytdl?url=<link youtube>&key=720p    -> link unduhan (signed URL, kedaluwarsa)
// Logika di _ytdl.js (saveyt.net).
import { text, HttpError } from './_util.js';
import { normalizeYoutubeUrl, analyzeVideo, requestDownload, run, BUDGET_MS } from './_ytdl.js';

// Pilihan dropdown di docs. Server tetap menerima key apa pun yang ada di daftar video (cek lewat key=list).
const KEYS = ['list', '144p', '240p', '360p', '480p', '720p', '1080p', '1440p', '2160p', 'm4a', 'mp3-vbr', 'mp3-320', 'mp3-256', 'mp3-192', 'mp3-128'];

const pub = (o) => ({
  key: o.key, type: o.type, label: o.label, extension: o.extension,
  ...(o.fps ? { fps: o.fps } : {}), ...(o.bitrateKbps ? { bitrateKbps: o.bitrateKbps } : {}),
  filesizeBytes: o.filesizeBytes, shownOnSite: o.shownOnSite,
});

export default {
  name: 'ytdl',
  category: 'Downloader',
  desc: 'YouTube downloader: key=list for video info and available formats, or a key (720p, m4a, ...) for a download link.',
  codes: ['400', '429', '502', '504'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    { n: 'key', req: 0, opts: KEYS, ph: 'list' },
  ],
  example: {
    status: 200,
    result: {
      video: { videoId: 'dQw4w9WgXcQ', title: 'Video title', duration: 213, liveStatus: 'not_live', thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hq720.jpg' },
      options: [
        { key: '720p', type: 'video', label: '720p', extension: 'mp4', fps: 30, filesizeBytes: 15728640, shownOnSite: true },
        { key: 'm4a', type: 'audio', label: 'M4A 128kbps', extension: 'm4a', bitrateKbps: 128, filesizeBytes: 3407872, shownOnSite: true },
      ],
    },
  },
  run: async (ctx) => {
    const url = normalizeYoutubeUrl(text(ctx.query.url, 500, 'url'));
    const key = typeof ctx.query.key === 'string' ? ctx.query.key.trim().toLowerCase() : 'list';
    const deadline = Date.now() + BUDGET_MS;

    const { video, options, ctx: job } = await run(() => analyzeVideo(url, deadline));
    if (!key || key === 'list') return { status: 200, result: { video, options: options.map(pub) } };

    const opt = options.find((o) => o.key.toLowerCase() === key);
    if (!opt) throw new HttpError(400, `key must be one of: ${options.map((o) => o.key).join(', ')}.`);
    const downloadUrl = await run(() => requestDownload(job, opt, deadline));
    return { status: 200, result: { video, option: pub(opt), downloadUrl } };
  },
};
