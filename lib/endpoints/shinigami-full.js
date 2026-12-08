// GET /api/manga/shinigami/full?id=<manga uuid>&chapters=20&images=false
import { int, flag, uuid, scrapeMangaFull } from './_shinigami.js';

export default {
  name: 'shinigami/full',
  category: 'Manga',
  desc: 'Series detail plus chapters in one call.',
  codes: ['404', '502'],
  params: [
    { n: 'id', req: 1, ph: '05bbcbc4-56a6-47e6-ac36-1d482339a322' },
    { n: 'chapters', req: 0, t: 'number', ph: '20' },
    { n: 'images', req: 0, ph: 'false' },
  ],
  example: {
    status: 200,
    result: {
      detail: { id: '05bbcbc4-56a6-47e6-ac36-1d482339a322', title: 'Series title' },
      total_chapters: 1,
      chapters: [{ chapter_id: '0ddd5f8b-77ac-4055-af63-d61a36dbcb0a', chapter_number: 120 }],
    },
  },
  run: async (ctx) => {
    const includeImages = flag(ctx.query.images, 'images') === true;
    const maxChapters = int(ctx.query.chapters, 'chapters', 20, 1, includeImages ? 10 : 100);
    return { status: 200, result: await scrapeMangaFull(uuid(ctx.query.id, 'id'), { includeImages, maxChapters }) };
  },
};
