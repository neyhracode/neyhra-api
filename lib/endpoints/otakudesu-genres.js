// GET /api/anime/otakudesu/genres
import { getGenres } from './_otakudesu.js';

export default {
  name: 'otakudesu/genres',
  category: 'Anime',
  desc: 'All genres with their slugs (use with otakudesu/genre).',
  codes: ['502'],
  params: [],
  example: { status: 200, result: { genres: [{ name: 'Action', slug: 'action', url: 'https://otakudesu.blog/genres/action/' }], via: 'blog' } },
  run: async () => ({ status: 200, result: await getGenres() }),
};
