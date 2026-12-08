// GET /api/manga/shinigami/detail?id=<manga uuid>
import { uuid, getMangaDetail } from './_shinigami.js';

export default {
  name: 'shinigami/detail',
  category: 'Manga',
  desc: 'Series details by ID.',
  codes: ['404', '502'],
  params: [{ n: 'id', req: 1, ph: '05bbcbc4-56a6-47e6-ac36-1d482339a322' }],
  example: {
    status: 200,
    result: {
      id: '05bbcbc4-56a6-47e6-ac36-1d482339a322', title: 'Series title', status: 'ongoing', country: 'KR', rating: 8.9, views: 12345,
      latest_chapter: { id: '0ddd5f8b-77ac-4055-af63-d61a36dbcb0a', number: 120, time: '2026-01-01T00:00:00Z' },
    },
  },
  run: async (ctx) => ({ status: 200, result: await getMangaDetail(uuid(ctx.query.id, 'id')) }),
};
