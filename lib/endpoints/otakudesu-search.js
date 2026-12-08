// GET /api/anime/otakudesu/search?q=kaguya
import { text } from './_util.js';
import { searchAnime } from './_otakudesu.js';

export default {
  name: 'otakudesu/search',
  category: 'Anime',
  desc: 'Search anime by keyword (title, genres, status, rating).',
  codes: ['400', '502'],
  params: [{ n: 'q', req: 1, ph: 'kaguya' }],
  example: { status: 200, result: { query: 'kaguya', results: [{ title: 'Kaguya-sama wa Kokurasetai', slug: 'kgysm-kst-sub-indo', url: 'https://otakudesu.blog/anime/kgysm-kst-sub-indo/', thumbnail: 'https://otakudesu.blog/wp-content/uploads/poster.jpg', genres: ['Comedy', 'Romance'], status: 'completed', rating: 8.4 }], via: 'blog' } },
  run: async (ctx) => ({ status: 200, result: await searchAnime(text(ctx.query.q, 100, 'q').trim()) }),
};
