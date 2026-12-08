// GET /api/ai/deepai/models
import { CHAT_MODELS } from './_deepai.js';

export default {
  name: 'deepai/models',
  category: 'AI',
  free: true, // daftar statis, tidak memotong kuota
  desc: 'List the free DeepAI chat models (vision and thinking support).',
  params: [],
  example: { status: 200, result: [{ id: 'standard', name: 'Standard (DeepAI Default)', vision: true, thinking: false }] },
  run: () => ({ status: 200, result: CHAT_MODELS }),
};
