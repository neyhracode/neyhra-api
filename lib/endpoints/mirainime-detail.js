// GET /api/anime/mirainime/detail?slug=dark-machine-the-animation-sub-indo
import { animeSlug, getDetail } from './_mirainime.js';

export default {
  name: 'mirainime/detail',
  category: 'Anime',
  desc: 'Anime details and episode list (slug or mirainime.com link).',
  codes: ['400', '404', '502'],
  params: [{ n: 'slug', req: 1, ph: 'dark-machine-the-animation-sub-indo' }],
  example: {
    status: 200,
    result: {
      slug: 'anime-slug-sub-indo', url: 'https://mirainime.com/anime/anime-slug-sub-indo', title: 'Anime title', alternative_titles: [], type: 'TVSeries',
      description: 'Synopsis', image: 'https://example.cdn/poster.jpg', genres: ['Action'], rating: 8.1, rating_count: 120, total_episodes: 12,
      episodes: [{ slug: 'anime-slug-sub-indo', episode: 6, title: 'Anime title Episode 6', poster: 'https://example.cdn/ep.jpg', url: 'https://mirainime.com/anime/anime-slug-sub-indo/episode/6' }],
    },
  },
  run: async (ctx) => ({ status: 200, result: await getDetail(animeSlug(ctx.query.slug ?? ctx.query.url)) }),
};
