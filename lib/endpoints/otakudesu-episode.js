// GET /api/anime/otakudesu/episode?url=https://otakudesu.blog/episode/psyren-episode-1-sub-indo/
import { episodeRef, getEpisode } from './_otakudesu.js';

export default {
  name: 'otakudesu/episode',
  category: 'Anime',
  desc: 'Episode page: download links per quality/host and stream mirrors. Pass the episode url from otakudesu/detail (or "<anime-slug>/<number>").',
  codes: ['400', '404', '502'],
  params: [{ n: 'url', req: 1, ph: 'psyren-sub-indo/1' }],
  example: {
    status: 200,
    result: {
      title: 'Psyren Episode 1 Subtitle Indonesia', url: 'https://otakudesu.blog/episode/psyren-episode-1-sub-indo/', slug: 'psyren-episode-1-sub-indo', postedBy: 'Admin', releasedAt: 'Jul 04, 2010', thumbnail: 'https://otakudesu.blog/wp-content/uploads/ep.jpg',
      downloads: [{ quality: 'Mp4 480p', size: '60 MB', host: 'ZippyShare', url: 'https://example.host/file' }],
      mirrors: [{ name: 'ondesu', quality: '480p', raw: 'eyJpZCI6MX0=', meta: { id: 1, i: 0, q: '480p' } }], via: 'blog',
    },
  },
  run: async (ctx) => ({ status: 200, result: await getEpisode(episodeRef(ctx.query.url)) }),
};
