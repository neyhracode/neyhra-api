// POST /ai/chatgpt  (anonymous only)
// Chat dengan ChatGPT Android API mode anonymous (backend-anon). Tanpa auth.
// Untuk lanjut percakapan: kirim balik `session` (auth object) + `chatId` dari respons sebelumnya.
import { HttpError } from './_util.js';
import { chatgpt, ChatgptError, MAX_PROMPT_LENGTH, DEFAULT_MODEL } from './_chatgpt.js';

export default {
  name: 'chatgpt',
  category: 'AI',
  method: 'POST',
  desc: 'Chat with ChatGPT (Android API, anonymous mode). No auth required. Reuse session + chatId to continue a conversation.',
  codes: ['400', '429', '502', '504'],
  params: [
    { n: 'prompt', req: 1, ph: 'Halo, jelaskan singkat apa itu AI' },
    { n: 'chatId', req: 0, ph: '(opsional) conversationId untuk lanjut percakapan' },
    { n: 'model', req: 0, ph: DEFAULT_MODEL },
    { n: 'session', req: 0, t: 'object', ph: '(opsional) auth object dari respons sebelumnya' },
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

    // session opsional: untuk melanjutkan percakapan tanpa bikin sesi baru
    const rawSession = get('session');
    const auth = rawSession && typeof rawSession === 'object'
      ? {
          cookie: rawSession.cookie,
          deviceId: rawSession.deviceId,
          parentMessageId: rawSession.parentMessageId,
        }
      : null;

    const chatId = get('chatId') ? String(get('chatId')) : null;
    const model = String(get('model') || DEFAULT_MODEL).trim();

    try {
      const result = await chatgpt(prompt.trim(), { auth, chatId, model, timeoutMs: 120000 });
      return {
        status: 200,
        result: {
          response: result.response,
          chatId: result.chatId,
          // sertakan auth balik supaya client bisa lanjut chat tanpa bikin sesi baru
          auth: result.auth,
        },
      };
    } catch (e) {
      if (e instanceof ChatgptError) {
        console.error('chatgpt failed:', e.status, e.code, e.message);
        throw new HttpError(e.status, e.status === 429
          ? 'Rate limit ChatGPT tercapai. Coba lagi nanti.'
          : `ChatGPT request failed: ${String(e.message).slice(0, 200)}`);
      }
      throw e;
    }
  },
};