// GET /api/ai/deepai/presets
import { CHAT_PRESETS } from './_deepai.js';

export default {
  name: 'deepai/presets',
  category: 'AI',
  free: true, // daftar statis, tidak memotong kuota
  desc: 'List the DeepAI chat persona presets.',
  params: [],
  example: { status: 200, result: [{ id: 'chat', name: 'Standard AI Chat (Default)' }, { id: 'poet', name: 'AI Poem Generator' }] },
  run: () => ({ status: 200, result: CHAT_PRESETS }),
};
