// GET /api/search/pixiv/ranking?mode=daily&content=all&page=1&date=20260101
// Mode *_r18 dan r18g butuh PIXIV_COOKIES di server.
import { int, oneOf, ymd, getRanking, RANKING_MODES, RANKING_CONTENTS } from './_pixiv.js';

export default {
  name: 'pixiv/ranking',
  category: 'Search',
  desc: 'Pixiv rankings: daily, weekly, monthly, rookie, original, male, female.',
  codes: ['403', '502'],
  nsfw: [{ n: 'mode', v: ['daily_r18', 'weekly_r18', 'male_r18', 'female_r18', 'r18g'] }], // butuh cookie Pixiv -> Premium/VIP
  params: [
    { n: 'mode', req: 0, opts: RANKING_MODES, ph: 'daily' },
    { n: 'content', req: 0, opts: RANKING_CONTENTS, ph: 'all' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'date', req: 0, ph: '20260101' },
  ],
  example: {
    status: 200,
    result: {
      mode: 'daily', content: 'all', page: 1, date: '20260101', prevDate: '20251231', nextDate: false, total: 500, hasMore: true,
      items: [{ rank: 1, previousRank: 2, id: '123456789', title: 'Artwork title', type: 'illust', userId: '1234', userName: 'Artist', tags: ['VOCALOID'], viewCount: 50000, url: 'https://www.pixiv.net/artworks/123456789' }],
    },
  },
  run: async (ctx) => {
    const q = ctx.query;
    const result = await getRanking({
      mode: oneOf(q.mode, 'mode', RANKING_MODES, 'daily'),
      content: oneOf(q.content, 'content', RANKING_CONTENTS, 'all'),
      page: int(q.page, 'page', 1, 1, 10),
      date: ymd(q.date, 'date'),
    });
    return { status: 200, result };
  },
};
