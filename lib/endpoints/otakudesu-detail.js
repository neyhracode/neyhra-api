// GET /api/anime/otakudesu/detail?slug=psyren-sub-indo
import { slugOf, getAnime } from './_otakudesu.js';

export default {
  name: 'otakudesu/detail',
  category: 'Anime',
  desc: 'Anime details: metadata, genres, synopsis, episode list and batch link (slug or otakudesu link).',
  codes: ['400', '404', '502'],
  params: [{ n: 'slug', req: 1, ph: 'psyren-sub-indo' }],
  example: {
    status: 200,
    result: {
      title: 'Psyren', slug: 'psyren-sub-indo', url: 'https://otakudesu.blog/anime/psyren-sub-indo/', thumbnail: 'https://otakudesu.blog/wp-content/uploads/poster.jpg',
      japanese: 'PSYREN', type: 'TV', status: 'completed', totalEpisode: '13', duration: '24 Menit', studio: 'Studio', producer: 'Producer', releasedAt: 'Jul 04, 2010', score: '7.3',
      genres: [{ name: 'Action', slug: 'action', url: 'https://otakudesu.blog/genres/action/' }], synopsis: 'Synopsis',
      episodes: [{ title: 'Psyren Episode 1 Subtitle Indonesia', slug: 'psyren-episode-1-sub-indo', url: 'https://otakudesu.blog/episode/psyren-episode-1-sub-indo/', uploadedAt: '04 Jul' }],
      batchUrl: 'https://otakudesu.blog/batch/psyren-batch-sub-indo/', via: 'blog',
    },
  },
  run: async (ctx) => ({ status: 200, result: await getAnime(slugOf(ctx.query.slug ?? ctx.query.url)) }),
};
