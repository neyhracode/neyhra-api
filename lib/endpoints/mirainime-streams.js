// GET /api/anime/mirainime/streams?slug=dark-machine-the-animation-sub-indo&episode=6
import { animeSlug, episodeNo, getEpisodeStreams } from './_mirainime.js';

export default {
  name: 'mirainime/streams',
  category: 'Anime',
  desc: 'Stream URLs for an episode: MP4 (Google Drive), HLS and other sources.',
  codes: ['400', '404', '502'],
  params: [
    { n: 'slug', req: 1, ph: 'dark-machine-the-animation-sub-indo' },
    { n: 'episode', req: 1, t: 'number', ph: '6' },
  ],
  example: {
    status: 200,
    result: {
      slug: 'anime-slug-sub-indo', episode_id: 1234, episode_number: 6, title: 'Anime title Episode 6', poster_url: 'https://example.cdn/ep.jpg',
      prev_url: 'https://mirainime.com/anime/anime-slug-sub-indo/episode/5', next_url: null,
      sources: [{ quality: '720p', url: 'https://example.cdn/video.mp4' }], gdrive_sources: [], hls_url: 'https://example.cdn/index.m3u8', sprite_url: null, episodes: [],
    },
  },
  run: async (ctx) => ({ status: 200, result: await getEpisodeStreams(animeSlug(ctx.query.slug), episodeNo(ctx.query.episode)) }),
};
