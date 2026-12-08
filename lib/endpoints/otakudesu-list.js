// GET /api/anime/otakudesu/list
import { getAnimeList } from './_otakudesu.js';

export default {
  name: 'otakudesu/list',
  category: 'Anime',
  desc: 'Full anime index A-Z, grouped by first letter.',
  codes: ['502'],
  params: [],
  example: { status: 200, result: { list: [{ letter: 'K', animes: [{ title: 'Kaguya-sama wa Kokurasetai', slug: 'kgysm-kst-sub-indo', url: 'https://otakudesu.blog/anime/kgysm-kst-sub-indo/' }] }], via: 'blog' } },
  run: async () => ({ status: 200, result: await getAnimeList() }),
};
