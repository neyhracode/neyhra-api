// GET /downloader/aio?url=<link media>&server=auto
// All-in-one downloader: tempel link video/audio/foto dari berbagai platform, dapat daftar link unduhan.
import { HttpError, text } from './_util.js';
import { PROVIDERS } from './_aio.js';

const SERVERS = ['auto', ...Object.keys(PROVIDERS)];

export default {
  name: 'aio',
  category: 'Downloader',
  desc: 'All-in-one downloader: get download links for video, audio and photos from TikTok, Instagram, YouTube, Facebook, X, Pinterest and more.',
  codes: ['404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    { n: 'server', req: 0, opts: SERVERS, ph: 'auto' },
  ],
  example: {
    status: 200,
    result: {
      server: 'vidssave',
      platform: 'youtube',
      title: 'Video title',
      thumbnail: 'https://i.ytimg.com/vi/xxxx/hqdefault.jpg',
      author: { name: 'Channel', id: 'UCxxxx' },
      duration: 212,
      count: 2,
      medias: [
        { type: 'video', quality: '720p', format: 'MP4', size: 12345678, url: 'https://example.com/video.mp4' },
        { type: 'audio', quality: '128kbps', format: 'MP3', size: 3456789, url: 'https://example.com/audio.mp3' },
      ],
    },
  },
  run: async (ctx) => {
    const raw = text(ctx.query.url, 1000, 'url').trim();
    let u;
    try { u = new URL(raw); } catch { throw new HttpError(400, 'url must be a valid http(s) link.'); }
    if (!/^https?:$/.test(u.protocol)) throw new HttpError(400, 'url must be a valid http(s) link.');

    let server = 'auto';
    if (ctx.query.server !== undefined && ctx.query.server !== '') {
      server = String(ctx.query.server);
      if (!SERVERS.includes(server)) throw new HttpError(400, `server must be one of: ${SERVERS.join(', ')}.`);
    }

    // auto = ketiga provider dicoba bersamaan, yang berhasil duluan dipakai.
    const names = server === 'auto' ? Object.keys(PROVIDERS) : [server];
    let data;
    try {
      data = await Promise.any(names.map((n) => PROVIDERS[n](u.href)));
    } catch (e) {
      const errs = (e && e.errors) || [e];
      console.error('aio failed:', errs.map((x) => `${x && x.provider}: ${x && x.message}`).join(' | '));
      const first = errs.find((x) => x && x.message);
      throw new HttpError(502, `Could not get download links${first ? ` (${String(first.message).slice(0, 160)})` : ''}. Try another server or link.`);
    }

    const { provider, medias, ...info } = data;
    return { status: 200, result: { server: provider, ...info, count: medias.length, medias } };
  },
};
