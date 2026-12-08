// GET /api/ai/deepai/dimensions
import { IMAGE_DIMENSIONS } from './_deepai.js';

export default {
  name: 'deepai/dimensions',
  category: 'AI',
  free: true, // daftar statis, tidak memotong kuota
  desc: 'List the DeepAI aspect ratios and their pixel sizes (hd and standard).',
  params: [],
  example: { status: 200, result: { hd: { '1:1': [640, 640] }, standard: { '1:1': [512, 512] } } },
  run: () => ({ status: 200, result: IMAGE_DIMENSIONS }),
};
