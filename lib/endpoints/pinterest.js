// GET /search/pinterest?q=<query>&count=5&variant=orig
// Cari gambar (pin) di Pinterest berdasarkan kata kunci. Video dilewati, hasil diacak.
import { HttpError, text } from './_util.js';
import { searchPins } from './_pinterest.js';

const VARIANTS = ['orig', '736x', '474x', '236x'];

export default {
  name: 'pinterest',
  category: 'Search',
  desc: 'Search Pinterest pins (images) by keyword.',
  codes: ['502'],
  params: [
    { n: 'q', req: 1, ph: 'aesthetic wallpaper' },
    { n: 'count', req: 0, t: 'number', ph: '5' },
    { n: 'variant', req: 0, opts: VARIANTS, ph: 'orig' },
  ],
  example: {
    status: 200,
    result: {
      query: 'aesthetic wallpaper',
      count: 1,
      results: [
        {
          id: '123456789012345678',
          title: 'Aesthetic wallpaper',
          description: 'Pin description',
          altText: 'Alt text',
          link: 'https://example.com/source',
          pinUrl: 'https://www.pinterest.com/pin/123456789012345678/',
          pinner: 'username',
          isVideo: false,
          width: 1080,
          height: 1920,
          image: { url: 'https://i.pinimg.com/originals/xx/xx/xx/xxxx.jpg', width: 1080, height: 1920 },
          thumbnails: {
            '236x': 'https://i.pinimg.com/236x/xx/xx/xx/xxxx.jpg',
            '474x': 'https://i.pinimg.com/474x/xx/xx/xx/xxxx.jpg',
            '736x': 'https://i.pinimg.com/736x/xx/xx/xx/xxxx.jpg',
          },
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

    let results;
    try {
      results = await searchPins(q, { count, variant });
    } catch (e) {
      console.error('pinterest search failed:', e && e.message);
      throw new HttpError(502, 'Could not get results from Pinterest. Try again in a moment.');
    }
    return { status: 200, result: { query: q, count: results.length, results } };
  },
};
