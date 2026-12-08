// GET /api/anime/mirainime/list?page=1
import { int } from './_util.js';
import { getAnimeList } from './_mirainime.js';

export default {
  name: 'mirainime/list',
  category: 'Anime',
  desc: 'Full anime list.',
  codes: ['400', '502'],
  params: [{ n: 'page', req: 0, t: 'number', ph: '1' }],
  example: { status: 200, result: { page: 1, anime: [{ slug: 'anime-slug-sub-indo', title: 'Anime title', poster: 'https://example.cdn/poster.jpg', url: 'https://mirainime.com/anime/anime-slug-sub-indo' }], episodes: [] } },
  run: async (ctx) => ({ status: 200, result: await getAnimeList(int(ctx.query.page, 'page', 1, 1, 1000)) }),
};
