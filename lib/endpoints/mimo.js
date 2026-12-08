// POST /api/ai/mimo  (chat via web Xiaomi MiMo Studio)
// Butuh cookie MiMo di server (env MIMO_COOKIE atau file mimocook.txt).
import { HttpError } from './_util.js';
import {
  AVAILABLE_MODELS, DEFAULT_MODEL, MAX_PROMPT_LENGTH,
  askMimoWeb, MimoError, configuredCookie,
} from './_mimo.js';

const SERVER_ERROR = 'Server sedang bermasalah. Coba lagi nanti.';

const toBool = (v) => (v === true || v === 1 || ['true', '1'].includes(String(v).toLowerCase()));

const toNum = (v, name, min, max) => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${name} must be a number from ${min} to ${max}.`);
  return n;
};

export default {
  name: 'mimo',
  category: 'AI',
  premium: true, // butuh cookie MiMo di server -> Premium/VIP
  method: 'POST',
  desc: 'Chat with Xiaomi MiMo.',
  codes: ['400', '429', '502'],
  params: [
    { n: 'prompt', req: 1, ph: 'Halo MiMo, jawab singkat: OK' },
    { n: 'model', req: 0, opts: AVAILABLE_MODELS, ph: DEFAULT_MODEL },
    { n: 'conversationId', req: 0, ph: '(opsional) lanjutkan percakapan' },
    { n: 'enableThinking', req: 0, t: 'boolean', ph: 'false' },
    { n: 'webSearch', req: 0, t: 'boolean', ph: 'false' },
    { n: 'temperature', req: 0, t: 'number', ph: '(opsional) 0-2' },
    { n: 'topP', req: 0, t: 'number', ph: '(opsional) 0-1' },
  ],
  example: {
    status: 200,
    result: {
      text: 'OK',
      model: 'mimo-v2.6-pro',
      conversationId: 'a1b2c3d4e5f6...',
      msgId: 'f6e5d4c3b2a1...',
      dialogId: 'dialog-id',
      usage: { promptTokens: 10, completionTokens: 2, totalTokens: 12 },
    },
  },
  run: async (ctx) => {
    const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const get = (k) => (body[k] !== undefined && body[k] !== '' ? body[k] : ctx.query[k]);

    // Masalah konfigurasi server jangan dibocorkan ke pemakai API; detailnya cukup di log server.
    if (!configuredCookie()) {
      console.error('mimo: cookie belum dikonfigurasi (env MIMO_COOKIE / mimocook.txt).');
      throw new HttpError(502, SERVER_ERROR, { detail: 'MiMo cookie is not configured (env MIMO_COOKIE / mimocook.txt).' });
    }

    const prompt = get('prompt');
    if (typeof prompt !== 'string' || !prompt.trim()) throw new HttpError(400, 'prompt is required.');
    if (prompt.length > MAX_PROMPT_LENGTH) throw new HttpError(400, `prompt must be ${MAX_PROMPT_LENGTH} characters or fewer.`);

    const model = String(get('model') || DEFAULT_MODEL).trim();
    if (!AVAILABLE_MODELS.includes(model)) throw new HttpError(400, `model must be one of: ${AVAILABLE_MODELS.join(', ')}.`);

    const conversationId = get('conversationId');

    try {
      const result = await askMimoWeb(prompt.trim(), {
        model,
        conversationId: conversationId ? String(conversationId) : undefined,
        enableThinking: toBool(get('enableThinking')),
        webSearch: toBool(get('webSearch')),
        temperature: toNum(get('temperature'), 'temperature', 0, 2),
        topP: toNum(get('topP'), 'topP', 0, 1),
      });

      return {
        status: 200,
        result: {
          text: result.text,
          ...(result.reasoning ? { reasoning: result.reasoning } : {}),
          model: result.model,
          conversationId: result.conversationId,
          msgId: result.msgId,
          dialogId: result.dialogId,
          usage: result.usage,
        },
      };
    } catch (e) {
      if (e instanceof MimoError) {
        // Detail lengkap (cookie mati, host ditolak, dll.) hanya di log; pemakai API cuma lihat pesan umum.
        console.error('mimo failed:', e.status, e.message);
        if (e.status === 429) throw new HttpError(429, 'Server sedang sibuk. Coba lagi nanti.', { detail: e.message });
        if (e.status === 400) throw new HttpError(400, e.message);
        throw new HttpError(502, SERVER_ERROR, { detail: `MiMo upstream ${e.status}: ${e.message}` });
      }
      if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
        console.error('mimo timeout');
        throw new HttpError(502, SERVER_ERROR, { detail: 'MiMo request timed out.' });
      }
      throw e;
    }
  },
};
