// GET /api/anime/mirainime/home
import { getHome } from './_mirainime.js';

export default {
  name: 'mirainime/home',
  category: 'Anime',
  desc: 'Mirainime homepage: latest episodes and anime.',
  codes: ['502'],
  params: [],
  example: { status: 200, result: { anime: [{ slug: 'anime-slug-sub-indo', title: 'Anime title', poster: 'https://example.cdn/poster.jpg', url: 'https://mirainime.com/anime/anime-slug-sub-indo' }], episodes: [{ slug: 'anime-slug-sub-indo', episode: 6, title: 'Anime title Episode 6', poster: 'https://example.cdn/ep.jpg', url: 'https://mirainime.com/anime/anime-slug-sub-indo/episode/6' }] } },
  run: async () => ({ status: 200, result: await getHome() }),
};
