// GET /api/ai/deepai/styles
import { IMAGE_STYLES } from './_deepai.js';

export default {
  name: 'deepai/styles',
  category: 'AI',
  free: true, // daftar statis, tidak memotong kuota
  desc: 'List the DeepAI text2img styles (slug and name).',
  params: [],
  example: { status: 200, result: [{ slug: 'text2img', name: 'Image Generator' }, { slug: 'pixel-art-generator', name: 'Pixel Art Generator' }] },
  run: () => ({ status: 200, result: IMAGE_STYLES }),
};
