// GET /api/manga/shinigami/taxonomy?type=genre&page=1&size=50
import { HttpError } from './_util.js';
import { int, getTaxonomy } from './_shinigami.js';

export default {
  name: 'shinigami/taxonomy',
  category: 'Manga',
  desc: 'List genres, formats, authors, etc.',
  codes: ['502'],
  params: [
    { n: 'type', req: 0, ph: 'genre' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'size', req: 0, t: 'number', ph: '50' },
  ],
  example: { status: 200, result: { meta: { page: 1 }, data: [{ name: 'Action' }] } },
  run: async (ctx) => {
    const type = String(ctx.query.type || 'genre').trim().toLowerCase();
    if (!/^[a-z_]{1,30}$/.test(type)) throw new HttpError(400, 'type must be letters only (genre, format, author, artist).');
    return {
      status: 200,
      result: await getTaxonomy(type, int(ctx.query.page, 'page', 1, 1, 1000), int(ctx.query.size, 'size', 50, 1, 200)),
    };
  },
};
