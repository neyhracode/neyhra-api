// Klien Grok Web (https://grok.com), diport dari scraper CLI ke modul server.
// Bukan endpoint (berawalan _). Dipakai oleh grok-ai.js.
// Env wajib: GROK_COOKIE (string cookie "a=1; b=2", JSON array, atau format Netscape).
// Env opsional: GROK_COOK_FILE (path file cookie, default: grokcook.txt di cwd/__dirname).
import fs from 'node:fs';
import path from 'node:path';

const GROK_BASE = 'https://grok.com';
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36';

export const MAX_PROMPT_LENGTH = 8000;

export const MODELS = {
  'grok-3':                  { name: 'Grok 3',        mode: 'MODEL_MODE_FAST',            reasoning: false },
  'grok-420':                { name: 'Grok 4.20',     mode: 'MODEL_MODE_GROK_420',        reasoning: false },
  'grok-4-1-thinking-1129':  { name: 'Grok 4.1 Thinking', mode: 'MODEL_MODE_GROK_4_1_THINKING', reasoning: true },
  build:                     { name: 'Grok Build',    mode: 'MODEL_MODE_BUILD',           reasoning: false },
  'imagine-agent-mode':      { name: 'Grok Imagine',  mode: 'MODEL_MODE_IMAGINE',         reasoning: false },
};

export const AVAILABLE_MODELS = Object.keys(MODELS);

export class GrokError extends Error {
  constructor(message, status = 502) {
    super(message); this.status = status;
  }
}

// ---------- Cookie handling ----------
export function parseGrokCookies(input) {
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

  if (!trimmed.includes('\t') && !trimmed.includes('\n') && trimmed.includes('=')) {
    return trimmed;
  }

  const cookies = [];
  for (const rawLine of trimmed.split('\n')) {
    const line = rawLine.trim();
    if (!line || (line.startsWith('#') && !line.startsWith('#HttpOnly_'))) continue;
    const cleanLine = line.startsWith('#HttpOnly_') ? line.slice(10) : line;
    const parts = cleanLine.split(/\s+/);
    if (parts.length >= 7) {
      cookies.push(`${parts[5]}=${parts.slice(6).join(' ')}`);
    }
  }
  return cookies.join('; ');
}

export function loadGrokCookiesSync() {
  if (process.env.GROK_COOKIE) return parseGrokCookies(process.env.GROK_COOKIE);

  const candidates = [
    process.env.GROK_COOK_FILE,
    path.join(process.cwd(), 'grokcook.txt'),
    path.join(process.cwd(), 'Grokcook.txt'),
    '/data/data/com.termux/files/home/bismilah-main/Grokcook.txt',
    '/data/data/com.termux/files/home/storage/downloads/scrape/grokcook.txt',
  ].filter(Boolean);

  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const parsed = parseGrokCookies(fs.readFileSync(p, 'utf8'));
        if (parsed) return parsed;
      }
    } catch {
      // abaikan path yang tidak bisa dibaca
    }
  }
  return '';
}

export const configuredCookie = () => loadGrokCookiesSync();

function buildHeaders(cookie) {
  return {
    'content-type': 'application/json',
    cookie,
    origin: GROK_BASE,
    referer: `${GROK_BASE}/`,
    'user-agent': DEFAULT_USER_AGENT,
  };
}

function resolveCookie(customCookie) {
  const cookie = customCookie ? parseGrokCookies(customCookie) : configuredCookie();
  if (!cookie) {
    throw new GrokError(
      'Cookie Grok.com tidak ditemukan. Set env GROK_COOKIE atau taruh file grokcook.txt.',
      401,
    );
  }
  return cookie;
}

// ---------- Core ----------
/**
 * Kirim prompt ke Grok web chat API dan parse stream NDJSON.
 * options: { cookies?, model?, modelMode?, conversationId?, parentResponseId?, temporary?, disableSearch?, forceConcise? }
 */
export async function askGrokWeb(message, options = {}) {
  const cookie = resolveCookie(options.cookies);
  const modelName = options.model || 'grok-3';
  const modelMeta = MODELS[modelName];
  if (!modelMeta) {
    throw new GrokError(`model must be one of: ${AVAILABLE_MODELS.join(', ')}.`, 400);
  }
  const modelMode = options.modelMode || modelMeta.mode;
  const isFollowUp = Boolean(options.conversationId);

  const url = isFollowUp
    ? `${GROK_BASE}/rest/app-chat/conversations/${encodeURIComponent(options.conversationId)}/responses`
    : `${GROK_BASE}/rest/app-chat/conversations/new`;

  const payload = {
    temporary: options.temporary ?? !isFollowUp,
    modelName,
    modelMode,
    message,
    fileAttachments: [],
    imageAttachments: [],
    disableSearch: options.disableSearch ?? false,
    enableImageGeneration: false,
    returnImageBytes: false,
    returnRawGrokInXaiRequest: false,
    enableImageStreaming: false,
    imageGenerationCount: 0,
    forceConcise: options.forceConcise ?? false,
    toolOverrides: {},
    enableSideBySide: false,
    sendFinalMetadata: true,
    isReasoning: Boolean(modelMeta.reasoning),
    webpageUrls: [],
    disableTextFollowUps: true,
  };

  if (isFollowUp && options.parentResponseId) payload.parentResponseId = options.parentResponseId;

  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: buildHeaders(cookie), body: JSON.stringify(payload) });
  } catch (e) {
    throw new GrokError(`Network error: ${e.message}`, 502);
  }

  const rawText = await res.text();
  if (!res.ok) {
    let errMsg = rawText.slice(0, 400);
    try {
      const parsedErr = JSON.parse(rawText);
      errMsg = parsedErr?.error?.message || parsedErr?.message || errMsg;
    } catch {
      // biarkan potongan mentah
    }
    const status = res.status === 401 || res.status === 403 ? 401
      : res.status === 429 ? 429
      : res.status >= 500 ? 502 : 400;
    throw new GrokError(`Grok API error (${res.status}): ${errMsg}`, status);
  }

  let conversationId = options.conversationId;
  let responseId;
  let userResponseId;
  let streamedTokens = '';
  let finalMessage = '';
  let streamErrorMsg = '';
  let webSearchResults = [];
  let generatedImageUrls = [];

  for (const line of rawText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let evt;
    try { evt = JSON.parse(trimmed); } catch { continue; }

    const result = evt?.result;
    if (!result) continue;

    if (result.conversation?.conversationId) conversationId = result.conversation.conversationId;

    const resp = result.response;
    if (!resp) continue;

    if (resp.userResponse?.responseId) userResponseId = resp.userResponse.responseId;
    if (typeof resp.token === 'string') streamedTokens += resp.token;
    if (resp.error?.message) streamErrorMsg = resp.error.message;

    if (resp.modelResponse) {
      const mr = resp.modelResponse;
      responseId = mr.responseId || responseId;
      if (typeof mr.message === 'string' && mr.message) finalMessage = mr.message;
      if (Array.isArray(mr.webSearchResults)) webSearchResults = mr.webSearchResults;
      if (Array.isArray(mr.generatedImageUrls)) generatedImageUrls = mr.generatedImageUrls;
    }
  }

  if (streamErrorMsg && !finalMessage && !streamedTokens) throw new GrokError(streamErrorMsg, 502);
  if (streamErrorMsg && finalMessage.includes('Invalid request. Please update your client.')) {
    throw new GrokError(streamErrorMsg, 502);
  }

  const text = (finalMessage || streamedTokens).trim();
  if (!text) throw new GrokError('Grok tidak mengembalikan teks respons.', 502);

  return {
    text,
    model: modelName,
    modelMode,
    conversationId: conversationId || null,
    responseId: responseId || null,
    userResponseId: userResponseId || null,
    webSearchResults,
    generatedImageUrls,
  };
}

/**
 * Cek rate limit untuk model tertentu.
 */
export async function getGrokRateLimits(modelName = 'grok-3', customCookie) {
  const cookie = resolveCookie(customCookie);
  const meta = MODELS[modelName];
  if (!meta) throw new GrokError(`model must be one of: ${AVAILABLE_MODELS.join(', ')}.`, 400);

  let res;
  try {
    res = await fetch(`${GROK_BASE}/rest/rate-limits`, {
      method: 'POST',
      headers: buildHeaders(cookie),
      body: JSON.stringify({ requestKind: 'DEFAULT', modelName }),
    });
  } catch (e) {
    throw new GrokError(`Network error: ${e.message}`, 502);
  }
  if (!res.ok) {
    throw new GrokError(`Rate-limit check failed (${res.status}): ${(await res.text()).slice(0, 300)}`,
      res.status === 401 || res.status === 403 ? 401 : res.status === 429 ? 429 : 502);
  }
  return res.json();
}
