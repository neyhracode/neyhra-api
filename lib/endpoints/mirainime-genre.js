// GET /api/anime/mirainime/genre?genre=action&page=1
import { int } from './_util.js';
import { genreSlug, getByGenre } from './_mirainime.js';

export default {
  name: 'mirainime/genre',
  category: 'Anime',
  desc: 'Anime by genre slug.',
  codes: ['400', '404', '502'],
  params: [
    { n: 'genre', req: 1, ph: 'action' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
  ],
  example: { status: 200, result: { genre: 'action', page: 1, anime: [{ slug: 'anime-slug-sub-indo', title: 'Anime title', poster: 'https://example.cdn/poster.jpg', url: 'https://mirainime.com/anime/anime-slug-sub-indo' }], episodes: [] } },
  run: async (ctx) => ({ status: 200, result: await getByGenre(genreSlug(ctx.query.genre), int(ctx.query.page, 'page', 1, 1, 1000)) }),
};
