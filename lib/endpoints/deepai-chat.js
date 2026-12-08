// POST /api/ai/deepai/chat  (teks, atau teks + gambar untuk vision)
// Chat gratis lewat DeepAI: 11 model, 16 preset persona. Untuk lanjut percakapan kirim `history` (array JSON).
import { text, oneOf, flag, HttpError } from './_util.js';
import {
  CHAT_MODEL_IDS, CHAT_MODELS, CHAT_PRESET_IDS, DEFAULT_MODEL, DEFAULT_PRESET, MAX_PROMPT_LENGTH,
  imageFromInput, chat, run,
} from './_deepai.js';

const VISION_IDS = CHAT_MODELS.filter((m) => m.vision).map((m) => m.id);

export default {
  name: 'deepai/chat',
  category: 'AI',
  method: 'POST',
  desc: 'Chat with DeepAI: 11 free models, 16 persona presets, optional image (vision, only glm-5.3-flash & gemma-4).',
  codes: ['400', '429', '502', '504'],
  params: [
    { n: 'prompt', req: 1, ph: 'Halo, jelaskan singkat apa itu AI' },
    { n: 'model', req: 0, opts: CHAT_MODEL_IDS, ph: DEFAULT_MODEL },
    { n: 'preset', req: 0, opts: CHAT_PRESET_IDS, ph: DEFAULT_PRESET },
    { n: 'url', req: 0, ph: '(vision, opsional) https://example.com/photo.jpg' },
    { n: 'image', req: 0, t: 'file', accept: 'image/*', ph: '(vision, opsional) upload image, max 3 MB' },
    { n: 'webAccess', req: 0, t: 'boolean', ph: 'false' },
    { n: 'history', req: 0, t: 'object', ph: '(opsional) [{"role":"user","content":"..."},{"role":"assistant","content":"..."}]' },
  ],
  example: { status: 200, result: { text: 'AI adalah ...', model: 'standard', preset: 'chat', vision: false } },
  run: async (ctx) => {
    const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const get = (k) => (body[k] !== undefined && body[k] !== '' ? body[k] : ctx.query[k]);

    const prompt = text(get('prompt'), MAX_PROMPT_LENGTH, 'prompt').trim();
    const model = oneOf(get('model'), 'model', CHAT_MODEL_IDS, DEFAULT_MODEL);
    const preset = oneOf(get('preset'), 'preset', CHAT_PRESET_IDS, DEFAULT_PRESET);
    const webAccess = flag(get('webAccess'), 'webAccess') === true;

    let history;
    const rawHistory = get('history');
    if (rawHistory !== undefined) {
      try { history = typeof rawHistory === 'string' ? JSON.parse(rawHistory) : rawHistory; } catch { history = null; }
      const ok = Array.isArray(history) && history.length <= 40 && history.every((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string' && m.content.length <= MAX_PROMPT_LENGTH);
      if (!ok) throw new HttpError(400, 'history must be a JSON array (max 40) of {role: "user"|"assistant", content: string}.');
    }

    const hasImage = !!(get('url') || get('image'));
    if (hasImage && !VISION_IDS.includes(model)) {
      throw new HttpError(400, `${model} does not support images. Vision models: ${VISION_IDS.join(', ')}.`);
    }
    const image = hasImage ? await imageFromInput({ url: get('url'), image: get('image') }) : undefined;

    const out = await run('chat', () => chat({ prompt, model, preset, image, webAccess, history }));
    return { status: 200, result: { text: out.text, model: out.model, preset: out.preset, vision: hasImage } };
  },
};
