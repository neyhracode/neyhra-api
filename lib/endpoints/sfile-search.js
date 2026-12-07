// GET /search/sfile?q=<query>&page=1&max=20
// Cari file di sfile.co berdasarkan kata kunci.
import { HttpError, text } from './_util.js';
import { withSfile } from './_sfile.js';

export default {
  name: 'sfile',
  category: 'Search',
  desc: 'Search files on sfile.co by keyword.',
  codes: ['502'],
  params: [
    { n: 'q', req: 1, ph: 'config http custom' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
    { n: 'max', req: 0, t: 'number', ph: '20' },
  ],
  example: {
    status: 200,
    result: {
      query: 'config http custom',
      count: 1,
      page: 1,
      pageSize: 20,
      hasMore: true,
      results: [
        {
          short: 'luUuawBiQMb',
          url: 'https://sfile.co/luUuawBiQMb',
          name: 'example.hc',
          ext: 'hc',
          sizeLabel: '12.3 KB',
          sizeBytes: 12595,
          uploadedLabel: '1 Jan 2026',
          uploadedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
  },
  run: async (ctx) => {
    const q = text(ctx.query.q, 200, 'q');

    let page = 1;
    if (ctx.query.page !== undefined) {
      page = Number(ctx.query.page);
      if (!Number.isInteger(page) || page < 1 || page > 50) {
        throw new HttpError(400, 'page must be a whole number from 1 to 50.');
      }
    }

    let max = 20;
    if (ctx.query.max !== undefined) {
      max = Number(ctx.query.max);
      if (!Number.isInteger(max) || max < 1 || max > 100) {
        throw new HttpError(400, 'max must be a whole number from 1 to 100.');
      }
    }

    const data = await withSfile((sfile) => sfile.search(q, { startPage: page, max }));
    return {
      status: 200,
      result: {
        query: data.query,
        count: data.count,
        page,
        pageSize: data.pageSize,
        hasMore: data.hasMore,
        results: data.results,
      },
    };
  },
};
