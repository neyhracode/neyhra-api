// GET /api/anime/otakudesu/genre?genre=action&page=1
import { int } from './_util.js';
import { genreSlug, getGenreAnimes } from './_otakudesu.js';

export default {
  name: 'otakudesu/genre',
  category: 'Anime',
  desc: 'Anime by genre slug.',
  codes: ['400', '404', '502'],
  params: [
    { n: 'genre', req: 1, ph: 'action' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
  ],
  example: { status: 200, result: { genre: 'action', page: 1, animes: [{ title: 'Anime title', slug: 'anime-slug-sub-indo', url: 'https://otakudesu.blog/anime/anime-slug-sub-indo/', thumbnail: 'https://otakudesu.blog/wp-content/uploads/poster.jpg', episode: 6, day: 'Senin', rating: null, releasedAt: '08 Des' }], via: 'blog' } },
  run: async (ctx) => ({ status: 200, result: await getGenreAnimes(genreSlug(ctx.query.genre), int(ctx.query.page, 'page', 1, 1, 500)) }),
};
