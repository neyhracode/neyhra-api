// GET /api/search/stickerly?q=<query>&max=10
// Cari pack stiker di sticker.ly berdasarkan kata kunci.
import { text, int } from './_util.js';
import { stickerlySearch, StickerlyError } from '../assets/stickerly.js';
import { withStickerly, packSummary } from './_stickerly.js';

export default {
  name: 'stickerly',
  category: 'Search',
  desc: 'Search sticker packs on sticker.ly. Returns the pack ID, name, author, sticker count and a thumbnail; pass a pack URL or ID to the downloader to get every sticker.',
  codes: ['502'],
  params: [
    { n: 'q', req: 1, ph: 'kucing lucu' },
    { n: 'max', req: 0, t: 'number', ph: '10' },
  ],
  example: {
    status: 200,
    result: {
      query: 'kucing lucu',
      total: 1,
      count: 1,
      results: [
        {
          packId: 'FICTIG',
          name: 'Kucing Lucu',
          author: 'neyhra',
          stickerCount: 24,
          isAnimated: false,
          viewCount: 12034,
          exportCount: 842,
          url: 'https://sticker.ly/s/FICTIG',
          thumbnail: 'https://stickerly.pstatic.net/sticker_pack/xxxx/FICTIG/0/xxxx.png',
        },
      ],
    },
  },
  run: async (ctx) => {
    const q = text(ctx.query.q, 200, 'q').trim();
    const max = int(ctx.query.max, 'max', 10, 1, 50);

    let data;
    try {
      data = await withStickerly(() => stickerlySearch(q));
    } catch (e) {
      // pencarian tanpa hasil = daftar kosong, bukan error
      if (e && e.status === 404) return { status: 200, result: { query: q, total: 0, count: 0, results: [] } };
      throw e;
    }
    const results = data.packs.slice(0, max).map(packSummary);
    return { status: 200, result: { query: data.query, total: data.total, count: results.length, results } };
  },
};
