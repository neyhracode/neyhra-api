// GET /api/search/pinterest?q=<query>&count=5&variant=orig&full=false
// Cari gambar (pin) di Pinterest berdasarkan kata kunci. Video dilewati, hasil diacak.
import { HttpError, text, flag } from './_util.js';
import { searchPins } from './_pinterest.js';

const VARIANTS = ['orig', '736x', '474x', '236x'];

export default {
  name: 'pinterest',
  category: 'Search',
  desc: 'Search Pinterest images. Returns only id, pinUrl and the chosen variant; full=true adds title, description, pinner, thumbnails and more.',
  codes: ['502'],
  params: [
    { n: 'q', req: 1, ph: 'aesthetic wallpaper' },
    { n: 'count', req: 0, t: 'number', ph: '5' },
    { n: 'variant', req: 0, opts: VARIANTS, ph: 'orig' },
    { n: 'full', req: 0, opts: ['false', 'true'], ph: 'false' },
  ],
  example: {
    status: 200,
    result: {
      query: 'aesthetic wallpaper',
      count: 1,
      results: [
        {
          id: '123456789012345678',
          pinUrl: 'https://www.pinterest.com/pin/123456789012345678/',
          image: { url: 'https://i.pinimg.com/originals/xx/xx/xx/xxxx.jpg', width: 1080, height: 1920 },
        },
      ],
    },
  },
  run: async (ctx) => {
    const q = text(ctx.query.q, 200, 'q').trim();

    let count = 5;
    if (ctx.query.count !== undefined) {
      count = Number(ctx.query.count);
      if (!Number.isInteger(count) || count < 1 || count > 50) {
        throw new HttpError(400, 'count must be a whole number from 1 to 50.');
      }
    }

    let variant = 'orig';
    if (ctx.query.variant !== undefined && ctx.query.variant !== '') {
      variant = String(ctx.query.variant);
      if (!VARIANTS.includes(variant)) {
        throw new HttpError(400, `variant must be one of: ${VARIANTS.join(', ')}.`);
      }
    }

    const full = flag(ctx.query.full, 'full') === true;

    let results;
    try {
      results = await searchPins(q, { count, variant, full });
    } catch (e) {
      console.error('pinterest search failed:', e && e.message);
      throw new HttpError(502, 'Could not get results from Pinterest. Try again in a moment.');
    }
    return { status: 200, result: { query: q, count: results.length, results } };
  },
};
