// POST /ai/grok-ai  (chat via web grok.com)
// Kirim prompt ke Grok Web API. Butuh cookie Grok (env GROK_COOKIE atau file grokcook.txt).
import { HttpError } from './_util.js';
import {
  MODELS, AVAILABLE_MODELS, MAX_PROMPT_LENGTH,
  askGrokWeb, getGrokRateLimits, GrokError, configuredCookie,
} from './_grok.js';

const DEFAULT_MODEL = 'grok-3';

export default {
  name: 'grok-ai',
  category: 'AI',
  method: 'POST',
  desc: 'Chat with Grok (grok.com) via web API. Requires a Grok cookie configured on the server.',
  codes: ['400', '401', '429', '502'],
  params: [
    { n: 'prompt', req: 1, ph: 'Halo Grok, jawab singkat: OK' },
    { n: 'model', req: 0, opts: AVAILABLE_MODELS, ph: DEFAULT_MODEL },
    { n: 'conversationId', req: 0, ph: '(opsional) lanjutkan percakapan' },
    { n: 'parentResponseId', req: 0, ph: '(opsional) responseId induk untuk follow-up' },
    { n: 'disableSearch', req: 0, t: 'boolean', ph: 'false' },
    { n: 'forceConcise', req: 0, t: 'boolean', ph: 'false' },
    { n: 'temporary', req: 0, t: 'boolean', ph: 'true (default: true saat chat baru)' },
  ],
  example: {
    status: 200,
    result: {
      text: 'OK',
      model: 'grok-3',
      modelMode: 'MODEL_MODE_FAST',
      conversationId: 'c-xxxx',
      responseId: 'r-xxxx',
      userResponseId: 'u-xxxx',
      webSearchResults: [],
      generatedImageUrls: [],
    },
  },
  run: async (ctx) => {
    const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const get = (k) => (body[k] !== undefined && body[k] !== '' ? body[k] : ctx.query[k]);

    // Pastikan cookie tersedia lebih awal → 401 yang jelas
    if (!configuredCookie()) {
      throw new HttpError(401, 'Grok cookie belum dikonfigurasi di server (env GROK_COOKIE / grokcook.txt).');
    }

    const prompt = get('prompt');
    if (typeof prompt !== 'string' || !prompt.trim()) {
      throw new HttpError(400, 'prompt is required.');
    }
    if (prompt.length > MAX_PROMPT_LENGTH) {
      throw new HttpError(400, `prompt must be ${MAX_PROMPT_LENGTH} characters or fewer.`);
    }

    const model = String(get('model') || DEFAULT_MODEL).trim();
    if (!AVAILABLE_MODELS.includes(model)) {
      throw new HttpError(400, `model must be one of: ${AVAILABLE_MODELS.join(', ')}.`);
    }

    const conversationId = get('conversationId');
    const parentResponseId = get('parentResponseId');
    const disableSearch = Boolean(get('disableSearch'));
    const forceConcise = Boolean(get('forceConcise'));
    const temporary = get('temporary') === undefined ? !conversationId : Boolean(get('temporary'));

    try {
      const result = await askGrokWeb(prompt.trim(), {
        model,
        conversationId: conversationId ? String(conversationId) : undefined,
        parentResponseId: parentResponseId ? String(parentResponseId) : undefined,
        disableSearch,
        forceConcise,
        temporary,
      });

      return {
        status: 200,
        result: {
          text: result.text,
          model: result.model,
          modelMode: result.modelMode,
          conversationId: result.conversationId,
          responseId: result.responseId,
          userResponseId: result.userResponseId,
          webSearchResults: result.webSearchResults,
          generatedImageUrls: result.generatedImageUrls,
        },
      };
    } catch (e) {
      if (e instanceof GrokError) {
        console.error('grok-ai failed:', e.status, e.message);
        throw new HttpError(e.status, e.status === 429
          ? 'Rate limit Grok tercapai. Coba lagi nanti.'
          : `Grok request failed: ${String(e.message).slice(0, 200)}`);
      }
      throw e;
    }
  },
};
