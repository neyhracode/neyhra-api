// POST /ai/chatgpt  (anonymous only)
// Chat dengan ChatGPT Android API mode anonymous (backend-anon). Tanpa auth.
// Untuk lanjut percakapan: kirim balik `session` (object/string JSON auth) + `chatId`.
import { HttpError } from './_util.js';
import {
  chatgpt, parseSession, ChatgptError, MAX_PROMPT_LENGTH, DEFAULT_MODEL,
} from './_chatgpt.js';

export default {
  name: 'chatgpt',
  category: 'AI',
  method: 'POST',
  desc: 'Chat with ChatGPT (Android API, anonymous mode). No auth required. Reuse session + chatId to continue a conversation.',
  codes: ['400', '404', '429', '502', '504'],
  params: [
    { n: 'prompt', req: 1, ph: 'Halo, jelaskan singkat apa itu AI' },
    { n: 'chatId', req: 0, ph: '(opsional) conversationId untuk lanjut percakapan' },
    { n: 'model', req: 0, ph: DEFAULT_MODEL },
    { n: 'session', req: 0, t: 'object', ph: '(opsional) object/string JSON auth dari respons sebelumnya' },
  ],
  example: {
    status: 200,
    result: {
      response: 'AI adalah ...',
      chatId: 'a1b2c3d4-...',
      auth: {
        cookie: 'oai-sc=...; ...',
        deviceId: 'uuid',
        parentMessageId: 'uuid',
      },
    },
  },
  run: async (ctx) => {
    const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const get = (k) => (body[k] !== undefined && body[k] !== '' ? body[k] : ctx.query[k]);

    const prompt = get('prompt');
    if (typeof prompt !== 'string' || !prompt.trim()) {
      throw new HttpError(400, 'prompt is required.');
    }
    if (prompt.length > MAX_PROMPT_LENGTH) {
      throw new HttpError(400, `prompt must be ${MAX_PROMPT_LENGTH} characters or fewer.`);
    }

    // session bisa object, string JSON, atau respons utuh. parseSession menormalkan semuanya.
    const parsed = parseSession(get('session') || get('state'));
    const auth = parsed
      ? { cookie: parsed.cookie, deviceId: parsed.deviceId, parentMessageId: parsed.parentMessageId }
      : null;

    const chatId = get('chatId') ? String(get('chatId')) : (parsed?.chatId || null);
    const model = String(get('model') || DEFAULT_MODEL).trim();

    try {
      const result = await chatgpt(prompt.trim(), { auth, chatId, model, timeoutMs: 120000 });
      return {
        status: 200,
        result: {
          response: result.response,
          chatId: result.chatId,
          auth: result.auth,
        },
      };
    } catch (e) {
      if (e instanceof ChatgptError) {
        console.error('chatgpt failed:', e.status, e.code, e.message);
        if (e.status === 404 || e.code === 'conversation_not_found') {
          throw new HttpError(404,
            'Percakapan tidak ditemukan. Kemungkinan session/cookie sudah expired atau chatId/parentMessageId salah. ' +
            'Mulai percakapan baru tanpa chatId & session.');
        }
        if (e.status === 429) {
          throw new HttpError(429, 'Rate limit ChatGPT tercapai. Coba lagi nanti.');
        }
        if (e.status === 401) {
          throw new HttpError(401, 'Session ChatGPT tidak valid/expired. Mulai percakapan baru.');
        }
        throw new HttpError(e.status, `ChatGPT request failed: ${String(e.message).slice(0, 200)}`);
      }
      throw e;
    }
  },
};
