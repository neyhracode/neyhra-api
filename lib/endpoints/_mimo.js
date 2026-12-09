// Klien Xiaomi MiMo Studio (https://aistudio.xiaomimimo.com), diport dari scraper CLI ke modul server.
// Bukan endpoint (berawalan _). Dipakai oleh mimo.js.
// Env wajib: MIMO_COOKIE (string cookie "a=1; b=2", JSON array, atau format Netscape). Harus ada `xiaomichatbot_ph` atau `mimo-mi-st_ph`.
// Env opsional: MIMO_COOK_FILE (path file cookie, default: mimocook.txt di cwd).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Host MiMo: situs pindah ke mimo.mi.com (cookie mimo-mi-st_* milik domain itu); host lama dijadikan cadangan.
// Env opsional MIMO_BASE (mis. https://mimo.mi.com) dicoba paling dulu.
const DEFAULT_BASES = ['https://mimo.mi.com/studio', 'https://mimo.mi.com', 'https://aistudio.xiaomimimo.com'];
const getBases = () => {
  const custom = String(process.env.MIMO_BASE || '').trim().replace(/\/+$/, '');
  const list = custom ? [custom, ...DEFAULT_BASES] : DEFAULT_BASES;
  return [...new Set(list)];
};
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36';
const TIMEOUT_MS = 120_000; // 120 detik di VPS (tidak dibatasi maxDuration 60 s Vercel)

export const MAX_PROMPT_LENGTH = 8000;
export const DEFAULT_MODEL = 'mimo-v2.6-pro';
export const AVAILABLE_MODELS = ['mimo-v2.6-pro', 'mimo-v2.6-flash', 'mimo-v2.5-pro', 'mimo-v2.5'];

export class MimoError extends Error {
  constructor(message, status = 502) {
    super(message); this.status = status;
  }
}

// ---------- Cookie handling ----------
export function parseMimoCookies(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((c) => c && typeof c.name === 'string' && typeof c.value === 'string')
          .map((c) => `${c.name}=${c.value}`)
          .join('; ');
      }
    } catch {
      // jatuh ke parsing baris/header
    }
  }

  // Format Netscape: domain  TRUE/FALSE  path  TRUE/FALSE  expiry  name  value.
  // Dibaca lewat regex global supaya tetap jalan walau tab jadi spasi atau baris menyatu (env Vercel sering begitu).
  const nsRe = /(?:#HttpOnly_)?\.?[\w.-]+\s+(?:TRUE|FALSE)\s+\/\S*\s+(?:TRUE|FALSE)\s+-?\d+\s+(\S+)\s+(\S+)/gi;
  const ns = [...trimmed.matchAll(nsRe)].map((m) => `${m[1]}=${m[2]}`);
  if (ns.length) return ns.join('; ');

  // Header Cookie biasa: "a=1; b=2" (atau satu nama=nilai).
  if (trimmed.includes('=')) return trimmed.replace(/^cookie:\s*/i, '').replace(/\s*\n\s*/g, ' ');
  return '';
}

export function loadMimoCookiesSync() {
  const candidates = [
    process.env.MIMO_COOK_FILE,
    path.join(process.cwd(), 'cookie', 'mimo.txt'),
    path.join(process.cwd(), 'cookie', 'mimocook.txt'),
    path.join(process.cwd(), 'mimocook.txt'),
    path.join(process.cwd(), 'Mimocook.txt'),
  ].filter(Boolean);

  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const parsed = parseMimoCookies(fs.readFileSync(p, 'utf8'));
        if (parsed) return parsed;
      }
    } catch {
      // abaikan path yang tidak bisa dibaca
    }
  }

  if (process.env.MIMO_COOKIE) return parseMimoCookies(process.env.MIMO_COOKIE);
  return '';
}

export const configuredCookie = () => loadMimoCookiesSync();

// Nama cookie token ph: versi lama xiaomichatbot_ph, versi baru situs mimo-mi-st_ph.
const PH_COOKIE_NAMES = ['xiaomichatbot_ph', 'mimo-mi-st_ph'];

function extractPhToken(cookieHeader) {
  for (const name of PH_COOKIE_NAMES) {
    const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
    if (!match) continue;
    let val = match[1].trim();
    if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) val = val.slice(1, -1);
    try { val = decodeURIComponent(val); } catch { /* pakai apa adanya */ }
    return { name, value: val };
  }
  return null;
}

// Query param token: selalu xiaomichatbot_ph (seperti scraper asli), plus nama cookie-nya kalau beda.
const phQuery = (ph) => {
  const q = new URLSearchParams({ xiaomichatbot_ph: ph.value });
  if (ph.name !== 'xiaomichatbot_ph') q.set(ph.name, ph.value);
  return q.toString();
};

function buildHeaders(cookie, base) {
  return {
    'Content-Type': 'application/json',
    Cookie: cookie,
    Origin: new URL(base).origin,
    Referer: `${base}/`,
    'User-Agent': DEFAULT_USER_AGENT,
  };
}

function resolveCookie() {
  const cookie = configuredCookie();
  if (!cookie) {
    throw new MimoError('Cookie MiMo Studio tidak ditemukan. Set env MIMO_COOKIE atau taruh file mimocook.txt.', 401);
  }
  const ph = extractPhToken(cookie);
  if (!ph) {
    const names = cookie.split(';').map((c) => c.split('=')[0].trim()).filter(Boolean).slice(0, 20).join(', ');
    throw new MimoError(`Cookie MiMo terbaca (${names || 'kosong'}) tapi tidak ada xiaomichatbot_ph / mimo-mi-st_ph. Ambil ulang cookie dari aistudio.xiaomimimo.com setelah login.`, 401);
  }
  return { cookie, ph };
}

const randomHexId = () => crypto.randomBytes(16).toString('hex');

// Status upstream 401/403 = cookie mati; 429 = rate limit; selain itu 502.
const upstreamStatus = (s) => (s === 401 || s === 403 ? 401 : s === 429 ? 429 : 502);

async function createConversation(base, cookie, ph, conversationId, title) {
  const url = `${base}/open-apis/chat/conversation/save?${phQuery(ph)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(cookie, base),
    body: JSON.stringify({ conversationId, title, type: 'chat' }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const raw = await res.text();
  if (!res.ok) throw new MimoError(res.status === 401 || res.status === 403 ? `MiMo menolak cookie/request (HTTP ${res.status}): ${raw.slice(0, 150)}` : `MiMo conversation/save error (${res.status}): ${raw.slice(0, 300)}`, upstreamStatus(res.status));

  let json = null;
  try { json = JSON.parse(raw); } catch { /* respons non-JSON dianggap sukses */ }
  if (json && typeof json.code === 'number' && json.code !== 0) {
    throw new MimoError(`MiMo conversation/save failed (code ${json.code}): ${json.msg || raw.slice(0, 300)}`, json.code === 401 || json.code === 403 ? 401 : 502);
  }
}

function mergeOverlappingChunks(chunks) {
  if (chunks.length === 0) return '';
  if (chunks.length === 1) return chunks[0];
  const first = chunks[0];
  const rest = chunks.slice(1).join('');
  const maxOverlap = Math.min(first.length, rest.length);
  for (let len = maxOverlap; len > 0; len--) {
    if (first.endsWith(rest.slice(0, len))) return first + rest.slice(len);
  }
  return first + rest;
}

function parseMimoSSE(rawText) {
  const contentChunks = [];
  let reasoning = '';
  let dialogId;
  let usage;
  let errorMsg;
  let currentEvent = 'message';

  for (const rawLine of rawText.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line) { currentEvent = 'message'; continue; }
    if (line.startsWith('event:')) { currentEvent = line.slice(6).trim(); continue; }
    if (!line.startsWith('data:')) continue;

    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;

    let data;
    try { data = JSON.parse(payload); } catch { continue; }

    if (currentEvent === 'dialogId' && typeof data?.content === 'string') {
      dialogId = data.content;
    } else if (currentEvent === 'usage') {
      usage = data;
    } else if (currentEvent === 'error') {
      errorMsg = data?.message || data?.msg || data?.content || JSON.stringify(data);
    } else if (currentEvent === 'message') {
      if (typeof data?.reasoningContent === 'string') reasoning += data.reasoningContent;
      if (typeof data?.content === 'string') contentChunks.push(data.content);
      if (data?.error?.message) errorMsg = data.error.message;
    }
  }

  return { text: mergeOverlappingChunks(contentChunks).trim(), reasoning: reasoning.trim(), dialogId, usage, errorMsg };
}

// ---------- Core ----------
/**
 * Kirim prompt ke MiMo Studio.
 * options: { model?, enableThinking?, webSearch?, conversationId?, title?, temperature?, topP? }
 */
async function askOnBase(base, prompt, options) {
  const { cookie, ph } = resolveCookie();
  const model = options.model || DEFAULT_MODEL;
  if (!AVAILABLE_MODELS.includes(model)) {
    throw new MimoError(`model must be one of: ${AVAILABLE_MODELS.join(', ')}.`, 400);
  }

  const conversationId = options.conversationId || randomHexId();
  if (!options.conversationId) {
    await createConversation(base, cookie, ph, conversationId, options.title || 'New conversation');
  }

  const msgId = randomHexId();
  const modelConfig = {
    enableThinking: Boolean(options.enableThinking),
    webSearchStatus: options.webSearch ? 'enabled' : 'disabled',
    model,
  };
  if (typeof options.temperature === 'number' && !Number.isNaN(options.temperature)) modelConfig.temperature = options.temperature;
  if (typeof options.topP === 'number' && !Number.isNaN(options.topP)) modelConfig.topP = options.topP;

  const chatUrl = `${base}/open-apis/react/chat?${phQuery(ph)}`;
  const res = await fetch(chatUrl, {
    method: 'POST',
    headers: buildHeaders(cookie, base),
    body: JSON.stringify({ msgId, conversationId, query: prompt, isEditedQuery: false, modelConfig, multiMedias: [] }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new MimoError(res.status === 401 || res.status === 403 ? `MiMo menolak cookie/request (HTTP ${res.status}): ${errText.slice(0, 150)}` : `MiMo chat error (${res.status}): ${errText.slice(0, 400)}`, upstreamStatus(res.status));
  }

  let rawText = '';
  if (res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      rawText += chunk;
      if (chunk.includes('"content":"[DONE]"') || chunk.includes('event:finish\n')) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
    rawText += decoder.decode();
  } else {
    rawText = await res.text();
  }

  const parsed = parseMimoSSE(rawText);
  if (parsed.errorMsg && !parsed.text) throw new MimoError(`MiMo stream error: ${parsed.errorMsg}`);
  if (!parsed.text) throw new MimoError('MiMo Studio tidak mengembalikan teks respons.');

  return {
    text: parsed.text,
    ...(parsed.reasoning ? { reasoning: parsed.reasoning } : {}),
    model,
    conversationId,
    msgId,
    dialogId: parsed.dialogId,
    usage: parsed.usage,
  };
}

// Coba tiap host: kalau host menolak (401/403) atau tidak terjangkau, lanjut ke host berikutnya.
export async function askMimoWeb(prompt, options = {}) {
  const bases = getBases();
  let lastErr;
  const msgs = [];
  for (const base of bases) {
    try {
      return await askOnBase(base, prompt, options);
    } catch (e) {
      const host = base.replace(/^https?:\/\//, '');
      const retryable = (e instanceof MimoError && e.status === 401)
        || (e && (e.name === 'TimeoutError' || e.name === 'AbortError' || e.name === 'TypeError'));
      if (e instanceof MimoError) { e.message = `[${host}] ${e.message}`; msgs.push(e.message); }
      lastErr = e;
      // Percakapan lanjutan terikat ke host asalnya; tidak ada gunanya pindah host.
      if (!retryable || options.conversationId) break;
    }
  }
  if (lastErr instanceof MimoError && msgs.length > 1) lastErr.message = msgs.join(' | ').slice(0, 600);
  throw lastErr;
}
