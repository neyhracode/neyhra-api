// GET /api/manga/shinigami/list?page=1&size=24&format=manhwa&genre_include=action,fantasy&sort=latest
// Daftar series dengan filter lengkap.
import { int, oneOf, flag, opt, getMangaList, FORMATS } from './_shinigami.js';

export default {
  name: 'shinigami/list',
  category: 'Manga',
  desc: 'Browse series with filters.',
  codes: ['502'],
  params: [
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'size', req: 0, t: 'number', ph: '24' },
    { n: 'q', req: 0, ph: 'martial' },
    { n: 'format', req: 0, ph: 'manhwa' },
    { n: 'status', req: 0, ph: 'ongoing' },
    { n: 'country', req: 0, ph: 'KR' },
    { n: 'genre_include', req: 0, ph: 'action,fantasy' },
    { n: 'genre_exclude', req: 0, ph: 'harem' },
    { n: 'include_mode', req: 0, ph: 'or' },
    { n: 'exclude_mode', req: 0, ph: 'or' },
    { n: 'update', req: 0, ph: 'true' },
    { n: 'recommended', req: 0, ph: 'true' },
    { n: 'sort', req: 0, ph: 'latest' },
    { n: 'order', req: 0, ph: 'desc' },
  ],
  example: { status: 200, result: { meta: { page: 1, has_next: true }, data: [{ manga_id: '05bbcbc4-56a6-47e6-ac36-1d482339a322', title: 'Series title' }] } },
  run: async (ctx) => {
    const q = ctx.query;
    const mode = (v, n) => oneOf(v, n, ['or', 'and'], 'or');
    const result = await getMangaList({
      page: int(q.page, 'page', 1, 1, 1000),
      pageSize: int(q.size, 'size', 24, 1, 100),
      q: opt(q.q, 'q', 200),
      format: q.format === undefined || q.format === '' ? undefined : oneOf(q.format, 'format', FORMATS),
      status: opt(q.status, 'status', 30),
      country: opt(q.country, 'country', 10),
      genreInclude: opt(q.genre_include, 'genre_include', 300),
      genreExclude: opt(q.genre_exclude, 'genre_exclude', 300),
      genreIncludeMode: mode(q.include_mode, 'include_mode'),
      genreExcludeMode: mode(q.exclude_mode, 'exclude_mode'),
      isUpdate: flag(q.update, 'update'),
      isRecommended: flag(q.recommended, 'recommended'),
      sort: opt(q.sort, 'sort', 30) || 'latest',
      sortOrder: oneOf(q.order, 'order', ['asc', 'desc'], 'desc'),
    });
    return { status: 200, result };
  },
};
