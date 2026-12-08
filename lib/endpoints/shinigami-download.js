// GET /api/manga/shinigami/download?id=<chapter uuid>
import { uuid, getChapterImages } from './_shinigami.js';

export default {
  name: 'shinigami/download',
  category: 'Manga',
  desc: 'Page image URLs of a chapter.',
  codes: ['404', '502'],
  params: [{ n: 'id', req: 1, ph: '0ddd5f8b-77ac-4055-af63-d61a36dbcb0a' }],
  example: {
    status: 200,
    result: {
      chapter_id: '0ddd5f8b-77ac-4055-af63-d61a36dbcb0a', chapter_number: 120, prev_chapter: null, next_chapter: null,
      images: ['https://example.com/001.jpg', 'https://example.com/002.jpg'],
    },
  },
  run: async (ctx) => ({ status: 200, result: await getChapterImages(uuid(ctx.query.id, 'id')) }),
};
