// GET /api/anime/mirainime/upcoming?page=1
import { int } from './_util.js';
import { getUpcoming } from './_mirainime.js';

export default {
  name: 'mirainime/upcoming',
  category: 'Anime',
  desc: 'Upcoming anime list.',
  codes: ['400', '502'],
  params: [{ n: 'page', req: 0, t: 'number', ph: '1' }],
  example: { status: 200, result: { page: 1, anime: [{ slug: 'anime-slug-sub-indo', title: 'Anime title', poster: 'https://example.cdn/poster.jpg', url: 'https://mirainime.com/anime/anime-slug-sub-indo' }], episodes: [] } },
  run: async (ctx) => ({ status: 200, result: await getUpcoming(int(ctx.query.page, 'page', 1, 1, 1000)) }),
};
