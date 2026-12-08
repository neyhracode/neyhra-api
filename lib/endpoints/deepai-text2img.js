// GET /api/ai/deepai/text2img?prompt=cyberpunk cat&style=text2img&shape=16:9
// Buat gambar dari teks. 124 style (lihat /api/ai/deepai/styles), 5 rasio.
import { text, oneOf, int, flag, HttpError } from './_util.js';
import {
  IMAGE_STYLE_SLUGS, SHAPES, VERSIONS, MAX_PROMPT_LENGTH, text2img, run,
} from './_deepai.js';

export default {
  name: 'deepai/text2img',
  category: 'AI',
  desc: 'Generate an image from text with DeepAI (124 styles, 5 aspect ratios).',
  codes: ['400', '429', '502', '504'],
  params: [
    { n: 'prompt', req: 1, ph: 'a cyberpunk cat in neon rain' },
    { n: 'style', req: 0, opts: IMAGE_STYLE_SLUGS, ph: 'text2img' },
    { n: 'shape', req: 0, opts: SHAPES, ph: '1:1' },
    { n: 'version', req: 0, opts: VERSIONS, ph: 'hd' },
    { n: 'width', req: 0, t: 'number', ph: '(opsional) 128-1024, menimpa shape' },
    { n: 'height', req: 0, t: 'number', ph: '(opsional) 128-1024, menimpa shape' },
    { n: 'magicRewrite', req: 0, t: 'boolean', ph: 'false' },
  ],
  example: { status: 200, result: { id: 'a1b2c3d4', url: 'https://images.deepai.org/art-image/xxxx/output.jpg', width: 640, height: 640, version: 'hd', style: 'text2img' } },
  run: async (ctx) => {
    const q = ctx.query;
    const prompt = text(q.prompt, MAX_PROMPT_LENGTH, 'prompt').trim();
    const style = String(q.style || 'text2img').trim().toLowerCase();
    if (!IMAGE_STYLE_SLUGS.includes(style)) throw new HttpError(400, 'Unknown style. See GET /api/ai/deepai/styles for the list.');
    const shape = oneOf(q.shape, 'shape', SHAPES, '1:1');
    const version = oneOf(q.version, 'version', VERSIONS, 'hd');
    const width = int(q.width, 'width', undefined, 128, 1024);
    const height = int(q.height, 'height', undefined, 128, 1024);
    const magicRewrite = flag(q.magicRewrite, 'magicRewrite') === true;

    const out = await run('text2img', () => text2img({ prompt, style, shape, version, width, height, magicRewrite }));
    return { status: 200, result: { id: out.id, url: out.url, width: out.width, height: out.height, version: out.version, style: out.style } };
  },
};
