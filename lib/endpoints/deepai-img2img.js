// POST /api/ai/deepai/img2img  (url atau upload gambar + prompt)
// Edit foto dari instruksi teks, mis. "add sunglasses".
import { text, oneOf, flag } from './_util.js';
import { VERSIONS, MAX_PROMPT_LENGTH, imageFromInput, img2img, run } from './_deepai.js';

export default {
  name: 'deepai/img2img',
  category: 'AI',
  method: 'POST',
  desc: 'Edit a photo from a text instruction with DeepAI.',
  codes: ['400', '429', '502', '504'],
  params: [
    { n: 'url', req: 0, ph: 'https://example.com/photo.jpg' },
    { n: 'image', req: 0, t: 'file', accept: 'image/*', ph: 'Upload image (max 3 MB)' },
    { n: 'prompt', req: 1, ph: 'add sunglasses' },
    { n: 'version', req: 0, opts: VERSIONS, ph: 'hd' },
    { n: 'magicRewrite', req: 0, t: 'boolean', ph: 'false' },
  ],
  example: { status: 200, result: { id: 'a1b2c3d4', url: 'https://images.deepai.org/art-image/xxxx/output.jpg', prompt: 'add sunglasses' } },
  run: async (ctx) => {
    const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const get = (k) => (body[k] !== undefined && body[k] !== '' ? body[k] : ctx.query[k]);

    const prompt = text(get('prompt'), MAX_PROMPT_LENGTH, 'prompt').trim();
    const version = oneOf(get('version'), 'version', VERSIONS, 'hd');
    const magicRewrite = flag(get('magicRewrite'), 'magicRewrite') === true;
    const image = await imageFromInput({ url: get('url'), image: get('image') });

    const out = await run('img2img', () => img2img({ image, prompt, version, magicRewrite }));
    return { status: 200, result: { id: out.id, url: out.url, prompt } };
  },
};
