// POST /api/ai/deepai/rembg  (url atau upload gambar)
// Background Remover (DeepAI).
import { imageFromInput, removeBg, run } from './_deepai.js';

export default {
  name: 'deepai/rembg',
  category: 'AI',
  method: 'POST',
  desc: 'Remove the background from an image with DeepAI.',
  codes: ['400', '429', '502', '504'],
  params: [
    { n: 'url', req: 0, ph: 'https://example.com/photo.jpg' },
    { n: 'image', req: 0, t: 'file', accept: 'image/*', ph: 'Upload image (max 3 MB)' },
  ],
  example: { status: 200, result: { id: 'a1b2c3d4', url: 'https://images.deepai.org/art-image/xxxx/output.jpg' } },
  run: async (ctx) => {
    const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const get = (k) => (body[k] !== undefined && body[k] !== '' ? body[k] : ctx.query[k]);

    const image = await imageFromInput({ url: get('url'), image: get('image') });
    const out = await run('rembg', () => removeBg(image));
    return { status: 200, result: { id: out.id, url: out.url } };
  },
};
