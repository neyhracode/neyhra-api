// GET /api/anime/mirainime/search?q=one piece&page=1
import { text, int } from './_util.js';
import { searchAnime } from './_mirainime.js';

export default {
  name: 'mirainime/search',
  category: 'Anime',
  desc: 'Search anime by keyword.',
  codes: ['400', '502'],
  params: [
    { n: 'q', req: 1, ph: 'one piece' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
  ],
  example: { status: 200, result: { query: 'one piece', page: 1, anime: [{ slug: 'anime-slug-sub-indo', title: 'Anime title', poster: 'https://example.cdn/poster.jpg', url: 'https://mirainime.com/anime/anime-slug-sub-indo' }], episodes: [] } },
  run: async (ctx) => ({ status: 200, result: await searchAnime(text(ctx.query.q, 100, 'q').trim(), int(ctx.query.page, 'page', 1, 1, 1000)) }),
};
