// Klien ChatGPT Android API — anonymous mode only (backend-anon).
// Diport dari modul axios ke modul server (fetch + SSE).
// Bukan endpoint (berawalan _). Dipakai oleh chatgpt.js.
import crypto from 'node:crypto';

const BASE_ANON = 'https://android.chat.openai.com/backend-anon';
const UA = 'ChatGPT/1.2026.181 (Android 16; Neo/1.0; build 2222222)';

export const MAX_PROMPT_LENGTH = 8000;
export const DEFAULT_MODEL = 'auto';

export class ChatgptError extends Error {
  constructor(message, status = 502, code = null) {
    super(message); this.status = status; this.code = code;
  }
}

// ---------- Util ----------
const parseCookies = (arr) =>
  Object.fromEntries(
    (arr || []).map((c) => {
      const [kv] = String(c).split(';');
      const i = kv.indexOf('=');
      return i < 0 ? [kv.trim(), ''] : [kv.slice(0, i).trim(), kv.slice(i + 1).trim()];
    }),
  );

function cleanSpecialTags(text) {
  if (!text) return '';
  text = text.replace(/\ue200entity\ue202([^\ue201]+)\ue201/g, (_m, p1) => {
    try { const arr = JSON.parse(p1); return arr[1] || arr[0] || ''; } catch { return ''; }
  });
  text = text.replace(/\ue200[^\ue201]*\ue201/g, '');
  let prev;
  do {
    prev = text;
    text = text.replace(/::writing\{[^}]*\}\s*([\s\S]*?)\s*:::{0,1}/g, '$1');
  } while (text !== prev);
  return text.trim();
}

// ---------- Parser session ----------
// Menerima 3 bentuk:
//   1. object { cookie, deviceId, parentMessageId }
//   2. string JSON dari bentuk #1
//   3. object/string JSON respons utuh { chatId, auth: { cookie, deviceId, parentMessageId } }
export function parseSession(raw) {
  if (!raw) return null;

  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try { obj = JSON.parse(trimmed); } catch { return null; }
  }
  if (typeof obj !== 'object' || obj === null) return null;

  const src = obj.auth && typeof obj.auth === 'object' ? obj.auth : obj;
  if (!src.cookie && !src.deviceId) return null;

  return {
    cookie: src.cookie || '',
    deviceId: src.deviceId || null,
    parentMessageId: src.parentMessageId || null,
    chatId: obj.chatId || src.chatId || null,
  };
}

// ---------- Session (anonymous) ----------
export async function getSession() {
  const deviceId = crypto.randomUUID();
  const res = await fetch('https://android.chat.openai.com/backend-anon/sentinel/chat-requirements', {
    method: 'POST',
    headers: {
      'user-agent': UA,
      'oai-package-name': 'com.openai.chatgpt',
      'oai-client-type': 'android',
      'oai-device-id': deviceId,
      'accept-language': 'id-ID,in;q=0.9',
      'x-device-tier': 'upper_mid',
      'x-openai-target-path': '/backend-anon/sentinel/chat-requirements',
      'chatgpt-account-id': 'default',
      'chatgpt-residency-region': 'no_constraint',
      accept: 'application/json',
      'content-type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new ChatgptError(`Session creation failed (${res.status})`, res.status >= 500 ? 502 : 400, 'SESSION_FAILED');
  }
  const setCookie = res.headers.getSetCookie?.() || [];
  const cookies = parseCookies(setCookie);
  let cookieStr = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');

  const data = await res.json().catch(() => ({}));
  let oaiSc = cookies['oai-sc'];
  if (!oaiSc && data?.token) oaiSc = `0${data.token}`;
  if (oaiSc && !cookieStr.includes('oai-sc')) cookieStr = `oai-sc=${oaiSc}; ${cookieStr}`;

  return { cookie: cookieStr, deviceId, parentMessageId: crypto.randomUUID() };
}

// ---------- SSE parser ----------
function parseSseChunk(text, state) {
  const lines = text.split('\n');
  const tail = lines.pop();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === 'data: [DONE]') continue;
    if (!trimmed.startsWith('data: ')) continue;
    let data;
    try { data = JSON.parse(trimmed.slice(6)); } catch { continue; }

    if (data.conversation_id) state.finalChatId = data.conversation_id;

    const p = data.p !== undefined ? data.p : state.lastPath;
    const o = data.o !== undefined ? data.o : state.lastOp;
    if (data.p !== undefined) state.lastPath = data.p;
    if (data.o !== undefined) state.lastOp = data.o;

    if (o === 'add' && data.v && data.v.message) {
      if (data.v.message.author?.role === 'assistant') {
        state.assistantMsgId = data.v.message.id;
        const parts = data.v.message.content?.parts;
        if (parts && parts[0]) state.text = parts[0];
      }
    } else if (o === 'patch' && Array.isArray(data.v)) {
      for (const op of data.v) {
        if (op.o === 'append' && op.p && op.p.startsWith('/message/content/parts/') && typeof op.v === 'string') {
          state.text += op.v;
        }
      }
    } else if (o === 'append' && p && p.startsWith('/message/content/parts/') && typeof data.v === 'string') {
      state.text += data.v;
    }
  }
  return tail;
}

// ---------- Chat ----------
/**
 * chatgpt(prompt, options)
 * options: { auth?, chatId?, model?, timeoutMs? }
 * Return: { response, chatId, auth } — auth bisa dipakai ulang untuk lanjut percakapan.
 */
export async function chatgpt(prompt, options = {}) {
  const auth = options.auth || (await getSession());
  if (!auth.deviceId) auth.deviceId = crypto.randomUUID();
  if (!auth.parentMessageId) auth.parentMessageId = crypto.randomUUID();

  const chatId = options.chatId || null;
  const model = options.model || DEFAULT_MODEL;
  const timeoutMs = options.timeoutMs || 120000;

  const currentMessageId = crypto.randomUUID();
  const parentMessageId = auth.parentMessageId;

  const headers = {
    'user-agent': UA,
    'oai-package-name': 'com.openai.chatgpt',
    'oai-client-type': 'android',
    'oai-device-id': auth.deviceId,
    'accept-language': 'id-ID,in;q=0.9',
    'x-device-tier': 'upper_mid',
    'x-openai-target-path': '/backend-anon/f/conversation',
    'chatgpt-account-id': 'default',
    'chatgpt-residency-region': 'no_constraint',
    'content-type': 'application/json',
    accept: 'text/event-stream',
    cookie: auth.cookie || '',
    'x-sentinel-payload': JSON.stringify({
      bot_token: {
        failure_reason:
          '-2: Standard Integrity API error (-2): The Play Store app is either not installed or not the official version.\nAsk the user to install an official and recent version of Play Store.\n (https://developer.android.com/google/play/integrity/reference/com/google/android/play/core/integrity/model/StandardIntegrityErrorCode.html#PLAY_STORE_NOT_FOUND).',
        failure_detail:
          '[qdb0.j(SourceFile:9), g4n.a(SourceFile:85), f4n.invokeSuspend(SourceFile:14), kotlin.coroutines.jvm.internal.BaseContinuationImpl.resumeWith(SourceFile:5), qni.run(SourceFile:104), fnf.run(SourceFile:112)]',
      },
    }),
  };

  const body = {
    action: 'next',
    messages: [
      {
        id: currentMessageId,
        author: { role: 'user' },
        content: { content_type: 'text', parts: [prompt] },
        status: 'finished_successfully',
        recipient: 'all',
      },
    ],
    model,
    history_and_training_disabled: false,
    fork_from_shared_post: false,
    enable_message_followups: true,
    force_use_sse: true,
    force_use_search: null,
    force_paragen: false,
    supported_encodings: ['v1'],
    supports_buffering: true,
    timezone: 'Asia/Makassar',
    timezone_offset_min: -480,
    system_hints: [],
    is_onboarding_conversation: false,
    no_auth_ad_preferences: { personalization_enabled: true, history_enabled: true },
    client_prepare_state: 'none',
    stream: true,
  };
  if (chatId) {
    body.conversation_id = chatId;
    body.parent_message_id = parentMessageId;
  }

  const res = await fetch(`${BASE_ANON}/f/conversation`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let errJson = null;
    try { errJson = JSON.parse(errText); } catch {}
    const detail = errJson?.detail;
    const detailMsg = typeof detail === 'object' ? detail?.message : detail;
    const detailCode = typeof detail === 'object' ? detail?.code : null;

    let status = 400;
    if (res.status === 429) status = 429;
    else if (res.status >= 500) status = 502;
    else if (detailCode === 'conversation_not_found') status = 404;
    else if (res.status === 401 || res.status === 403) status = 401;

    throw new ChatgptError(
      `ChatGPT API error (${res.status}): ${detailMsg || errText.slice(0, 300)}`,
      status,
      detailCode || 'CHAT_FAILED',
    );
  }
  if (!res.body) throw new ChatgptError('Empty stream from ChatGPT.', 502, 'EMPTY_STREAM');

  const state = {
    text: '',
    lastPath: null,
    lastOp: null,
    finalChatId: chatId,
    assistantMsgId: null,
  };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      buf = parseSseChunk(buf, state);
    }
    if (buf.trim()) parseSseChunk(buf + '\n', state);
  } catch (e) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') {
      throw new ChatgptError('ChatGPT stream timeout.', 504, 'TIMEOUT');
    }
    throw new ChatgptError(`Stream read error: ${e.message}`, 502, 'STREAM_ERROR');
  }

  if (state.assistantMsgId) auth.parentMessageId = state.assistantMsgId;

  const text = cleanSpecialTags(state.text);
  if (!text) throw new ChatgptError('ChatGPT tidak mengembalikan teks respons.', 502, 'EMPTY_RESPONSE');

  return {
    response: text,
    chatId: state.finalChatId || null,
    auth: {
      cookie: auth.cookie,
      deviceId: auth.deviceId,
      parentMessageId: auth.parentMessageId,
    },
  };
}
