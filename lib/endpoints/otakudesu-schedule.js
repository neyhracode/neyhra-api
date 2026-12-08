// GET /api/anime/otakudesu/schedule
import { getSchedule } from './_otakudesu.js';

export default {
  name: 'otakudesu/schedule',
  category: 'Anime',
  desc: 'Weekly release schedule, grouped by day.',
  codes: ['502'],
  params: [],
  example: { status: 200, result: { schedule: [{ day: 'Senin', animes: [{ title: 'Anime title', slug: 'anime-slug-sub-indo', url: 'https://otakudesu.blog/anime/anime-slug-sub-indo/' }] }], via: 'blog' } },
  run: async () => ({ status: 200, result: await getSchedule() }),
};
