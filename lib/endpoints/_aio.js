// Tiga provider downloader (diubah dari scraper CJS ke ESM, hanya pakai fetch bawaan Node, tanpa axios/cheerio).
// Semua provider mengembalikan bentuk yang sama: { provider, platform, title, thumbnail, author, duration, medias[] }.
// Bukan endpoint (berawalan _). Dipakai oleh aio.js.
import { webcrypto as wc } from 'node:crypto';
import { HttpError, text } from './_util.js';

const TIMEOUT = 8000;
const UA_MOBILE = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export class AioError extends Error {
  constructor(message, provider) { super(message); this.provider = provider; }
}

const AUDIO_EXT = ['mp3', 'm4a', 'aac', 'opus', 'ogg', 'wav', 'flac'];
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'heic', 'avif'];

function extFromUrl(url) {
  try {
    const m = new URL(url).pathname.match(/\.([a-z0-9]{2,5})$/i);
    return m ? m[1].toLowerCase() : null;
  } catch { return null; }
}

function kindFrom(ext, rawType = '') {
  const t = String(rawType).toLowerCase();
  if (AUDIO_EXT.includes(ext) || t.includes('audio')) return 'audio';
  if (IMAGE_EXT.includes(ext) || t === 'image' || t === 'picture') return 'image';
  if (ext === 'gif') return 'gif';
  return 'video';
}

const PLATFORM_HOSTS = {
  'youtu.be': 'youtube', 'fb.watch': 'facebook', 'fb.me': 'facebook', 'pin.it': 'pinterest', 'redd.it': 'reddit',
  'dai.ly': 'dailymotion', 'instagr.am': 'instagram', 'x.com': 'twitter', 'vt.tiktok.com': 'tiktok',
};
const hostPlatform = (u) => {
  try {
    const h = new URL(u).hostname.replace(/^www\./, '').toLowerCase();
    return PLATFORM_HOSTS[h] || h.split('.').slice(-2, -1)[0] || null;
  } catch { return null; }
};

async function http(url, init = {}, timeout = TIMEOUT) {
  return fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(timeout), ...init });
}

function parseJson(text) {
  try { return JSON.parse(text); } catch {
    const m = String(text).match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch { /* fallthrough */ } }
    return null;
  }
}

/* ---------------- 1. videodownloadertools.com ---------------- */
export async function viaVdt(url) {
  const P = 'vdt';
  const site = 'https://www.videodownloadertools.com/';
  const res = await http(new URL('fetch_api.php', site).toString(), {
    method: 'POST',
    headers: {
      'User-Agent': UA_MOBILE,
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      Accept: 'application/json, text/plain, */*',
      Referer: site, Origin: 'https://www.videodownloadertools.com', 'X-Requested-With': 'XMLHttpRequest',
    },
    body: new URLSearchParams({ url }).toString(),
  });
  const data = parseJson(await res.text());
  if (!data || typeof data !== 'object') throw new AioError('Invalid response (not JSON).', P);
  const raw = data.medias || data.links || data.data || [];
  const medias = (Array.isArray(raw) ? raw : []).map((m) => {
    const u = m.url || m.link || m.download_url || '';
    const ext = String(m.extension || m.ext || m.format || extFromUrl(u) || 'mp4').toLowerCase();
    return {
      type: kindFrom(ext, m.type || m.mediaType),
      quality: String(m.quality || m.label || m.resolution || m.height || '') || null,
      format: ext.toUpperCase(),
      size: m.size || m.filesize || m.fileSize || null,
      url: u,
    };
  }).filter((m) => m.url);
  if (!medias.length) throw new AioError(String(data.message || data.error || 'No media found (the provider quota may be used up).'), P);
  return {
    provider: P, platform: hostPlatform(url), title: data.title || null,
    thumbnail: data.thumbnail || data.picture || data.cover || null, author: null, duration: null, medias,
  };
}

/* ---------------- 2. getdl.space ---------------- */
const normUrl = (u) => (typeof u === 'string' ? u.replace(/\\u002f/gi, '/').replace(/\\\//g, '/').trim() : u);

export async function viaGetdl(url) {
  const P = 'getdl';
  const SITE = 'https://getdl.space';
  const base = { 'User-Agent': UA_MOBILE, 'Accept-Language': 'en-US,en;q=0.9,id;q=0.8' };

  const sres = await http(`${SITE}/api/session`, { headers: { ...base, Referer: `${SITE}/en`, Origin: SITE } });
  const sbody = parseJson(await sres.text());
  if (!sbody || !sbody.success || !sbody.sessionId) throw new AioError('Could not create a session.', P);
  const cookies = typeof sres.headers.getSetCookie === 'function' ? sres.headers.getSetCookie() : [];
  const cookie = (cookies.find((c) => /^getdl_sid=/i.test(c)) || '').split(';')[0];
  if (!cookie) throw new AioError('Session cookie was not issued.', P);

  const res = await http(`${SITE}/api/download`, {
    method: 'POST',
    headers: { ...base, 'Content-Type': 'application/json', Origin: SITE, Referer: `${SITE}/en`, Cookie: cookie },
    body: JSON.stringify({ url, sessionId: sbody.sessionId }),
  });
  const body = parseJson(await res.text());
  if (!body || !body.success || !body.data) {
    throw new AioError(String((body && body.error) || `Request failed (HTTP ${res.status}).`), P);
  }
  const d = body.data;
  const medias = (Array.isArray(d.downloads) ? d.downloads : []).map((x) => {
    const u = normUrl(x.url);
    const ext = String(x.ext || extFromUrl(u) || '').toLowerCase();
    return { type: kindFrom(ext, x.type), quality: x.quality || x.label || null, format: ext ? ext.toUpperCase() : null, size: null, url: u };
  }).filter((m) => m.url);
  if (!medias.length) throw new AioError('No media found.', P);
  const a = d.author;
  return {
    provider: P, platform: d.platform || hostPlatform(url), title: d.title || null, thumbnail: d.thumbnail || null,
    author: a ? (typeof a === 'string' ? { name: a, id: null } : { name: a.name || a.username || null, id: a.username || null }) : null,
    duration: Number.isFinite(d.duration) ? d.duration : null, medias,
  };
}

/* ---------------- 3. vidssave.com (payload AES-GCM) ---------------- */
const V = {
  API: 'https://api.vidssave.com/api/downloader-api', AUTH: '4c9b7d21', SVS: '20014',
  REQUEST_KEY: '3VIw1f6wsq4IWzs_8FBDGD8hnVHABHrqU5XsAAic6Dw', RESPONSE_KEY: 'k4hksOfg-Hl7qzJ1EX34d7kQ6_K5A_tClP7jzqOGbVM',
  SALT: '0fa23048626976c42dce53a8', SALT_FIELD: 'sb630e8b3', TIME_FIELD: 't37ae8b1a', PAYLOAD_FIELD: 'p011d8cb6',
  COMMON: { domain: 'vidssave.com', siteDomain: 'my.vidssave.com' },
  HEADERS: { 'User-Agent': UA_DESKTOP, Origin: 'https://mm.vidssave.com', Referer: 'https://mm.vidssave.com/' },
};
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64url = (v) => Buffer.from(v).toString('base64url');
const unb64url = (v) => new Uint8Array(Buffer.from(v, 'base64url'));
let vKeys;
const vidsKeys = () => (vKeys ||= Promise.all([V.REQUEST_KEY, V.RESPONSE_KEY].map((k) =>
  wc.subtle.importKey('raw', unb64url(k), 'AES-GCM', false, ['encrypt', 'decrypt']))));

function vErr(payload) {
  const message = payload?.msg || payload?.status_code || '';
  const m = String(message).match(/^parse error:\s*(\{[\s\S]*\})\s*$/);
  if (m) { try { return JSON.parse(m[1]).msg || message; } catch { /* ignore */ } }
  return message;
}
function aad(id, path, kind, counter = 0) {
  const raw = JSON.stringify(['svs2', V.AUTH, V.SVS, id, path, kind, counter]);
  return enc.encode(raw.replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));
}
async function vPost(path, params) {
  const [reqKey] = await vidsKeys();
  const idBytes = wc.getRandomValues(new Uint8Array(16));
  const id = b64url(idBytes);
  const iv = wc.getRandomValues(new Uint8Array(12));
  const inner = JSON.stringify({
    [V.PAYLOAD_FIELD]: b64url(enc.encode(JSON.stringify({ ...V.COMMON, ...params }))),
    [V.TIME_FIELD]: Math.floor(Date.now() / 1000),
    [V.SALT_FIELD]: V.SALT,
  });
  const ct = new Uint8Array(await wc.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad(id, path, 'request'), tagLength: 128 }, reqKey, enc.encode(inner)));
  const payload = new Uint8Array(28 + ct.byteLength);
  payload.set(idBytes, 0); payload.set(iv, 16); payload.set(ct, 28);
  const res = await http(V.API + path, {
    method: 'POST', headers: V.HEADERS,
    body: new URLSearchParams({ auth: V.AUTH, svs: V.SVS, request: b64url(payload) }),
  });
  const text = await res.text();
  const json = parseJson(text);
  if (!res.ok) throw new AioError(vErr(json) || `API ${path} failed (HTTP ${res.status}).`, 'vidssave');
  return { json, text, id, contentType: res.headers.get('content-type') || '' };
}
async function vDecode(json, id, path, counter = 0) {
  if (typeof json.data !== 'string') return json;
  const [, respKey] = await vidsKeys();
  const raw = unb64url(json.data);
  const plain = await wc.subtle.decrypt(
    { name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: aad(id, path, 'response', counter), tagLength: 128 },
    respKey, raw.subarray(12));
  const outer = JSON.parse(dec.decode(plain));
  return JSON.parse(dec.decode(unb64url(outer[V.PAYLOAD_FIELD])));
}
async function vCall(path, params) {
  const { json, id } = await vPost(path, params);
  if (!json) throw new AioError(`API ${path} returned an invalid response.`, 'vidssave');
  return vDecode(json, id, path);
}
async function vProgress(taskId) {
  const { json, text, id, contentType } = await vPost('/download/progress', { task_id: taskId });
  const out = [];
  if (contentType.includes('text/event-stream')) {
    const events = text.split(/\r?\n\r?\n/).map((b) => b.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter(Boolean).join('\n')).filter(Boolean);
    for (let i = 0; i < events.length; i++) {
      if (events[i] === '[DONE]') continue;
      out.push(await vDecode(JSON.parse(events[i]), id, '/download/progress', i + 1));
    }
  } else {
    if (!json) throw new AioError('Invalid progress response.', 'vidssave');
    out.push(await vDecode(json, id, '/download/progress'));
  }
  return out;
}
async function vResolve(content) {
  const created = await vCall('/download/create', { request: content });
  if (created.status !== undefined && created.status !== 1) throw new AioError(vErr(created) || 'download/create failed.', 'vidssave');
  const cd = created.data || created;
  if (cd.download_link) return cd.download_link;
  if (!cd.task_id) throw new AioError('download/create did not return a task.', 'vidssave');
  for (let i = 0; i < 5; i++) { // dibatasi supaya muat di batas waktu function
    await new Promise((r) => setTimeout(r, 1000));
    for (const ev of await vProgress(cd.task_id)) {
      if (ev.download_link) return ev.download_link;
      if (ev.status === 'failed') throw new AioError(vErr(ev) || 'download failed.', 'vidssave');
    }
  }
  throw new AioError('Download progress timed out.', 'vidssave');
}
const vItem = (r, mediaId) => {
  const type = String(r.type || '').toLowerCase();
  const fmt = String(r.format || '').toLowerCase();
  const t = type === 'picture' || type === 'image' ? 'image' : type === 'audio' || /audio/i.test(mediaId || '') ? 'audio'
    : type === 'video' ? 'video' : /^(jpg|jpeg|png|webp|gif|avif)$/.test(fmt) ? 'image' : /^(mp3|m4a|aac|ogg|opus|wav)$/.test(fmt) ? 'audio' : 'video';
  return { type: t, format: fmt.toUpperCase(), quality: String(r.quality || '').replace(/^\d+\s*-\s*/, '').trim(), url: r.download_url || null, size: Number(r.size) || null, content: r.resource_content || null };
};
const vRank = (q) => {
  const v = String(q || '').toUpperCase();
  if (v === 'ORIGIN' || v === 'ORIGINAL') return 100000;
  const p = v.match(/(\d+)\s*P/); if (p) return Number(p[1]);
  const b = v.match(/(\d+)\s*KBPS/); if (b) return Number(b[1]);
  const n = v.match(/\d+/); return n ? Number(n[0]) : 0;
};

export async function viaVidssave(url) {
  const P = 'vidssave';
  const payload = await vCall('/parse/link', { origin: 'source', link: url });
  if (payload.status !== undefined && payload.status !== 1) throw new AioError(vErr(payload) || 'parse/link failed.', P);
  if (!payload.data) throw new AioError(vErr(payload) || 'No data returned.', P);
  const d = payload.data;

  const seen = new Set();
  const items = [];
  for (const r of d.resources || []) {
    if (r.resource_id) { if (seen.has(r.resource_id)) continue; seen.add(r.resource_id); }
    items.push(vItem(r, null));
  }
  for (const e of d.media || []) for (const r of e.resources || []) {
    const it = vItem(r, e.media_id);
    const dup = items.find((x) => x.type === it.type && x.format === it.format && x.quality.toLowerCase() === it.quality.toLowerCase());
    if (dup) { dup.url ||= it.url; dup.content ||= it.content; dup.size ||= it.size; } else items.push(it);
  }
  // Resolve link yang belum punya URL langsung (maks 4 item, paralel).
  const pending = items.filter((i) => !i.url && i.content).slice(0, 4);
  await Promise.allSettled(pending.map(async (i) => { i.url = await vResolve(i.content); }));

  const medias = items.filter((i) => i.url)
    .sort((a, b) => vRank(b.quality) - vRank(a.quality))
    .map((i) => ({ type: i.type, quality: i.quality || null, format: i.format || null, size: i.size, url: i.url }));
  if (!medias.length) throw new AioError('No downloadable media found.', P);
  return {
    provider: P, platform: hostPlatform(url), title: d.title || null, thumbnail: d.thumbnail || null,
    author: d.user_item ? { name: d.user_item.nickname || null, id: d.user_item.uid || null } : null,
    duration: Number(d.duration) || null, medias,
  };
}



/** Pembuat endpoint: satu provider = satu endpoint (aio, aio2, aio3). */
export function aioEndpoint({ name, via, source, example }) {
  return {
    name,
    category: 'Downloader',
    desc: `All-in-one downloader (${source}): get download links for video, audio and photos from TikTok, Instagram, YouTube, Facebook, X, Pinterest and more.`,
    codes: ['502'],
    params: [{ n: 'url', req: 1, ph: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }],
    example: { status: 200, result: example },
    run: async (ctx) => {
      const raw = text(ctx.query.url, 1000, 'url').trim();
      let u;
      try { u = new URL(raw); } catch { throw new HttpError(400, 'url must be a valid http(s) link.'); }
      if (!/^https?:$/.test(u.protocol)) throw new HttpError(400, 'url must be a valid http(s) link.');
      let data;
      try {
        data = await via(u.href);
      } catch (e) {
        console.error(`${name} failed:`, e && e.message);
        throw new HttpError(502, `Could not get download links (${String((e && e.message) || 'upstream error').slice(0, 160)}).`);
      }
      const { provider, medias, ...info } = data;
      return { status: 200, result: { ...info, count: medias.length, medias } };
    },
  };
}

export const AIO_EXAMPLE = {
  platform: 'youtube',
  title: 'Video title',
  thumbnail: 'https://i.ytimg.com/vi/xxxx/hqdefault.jpg',
  author: { name: 'Channel', id: 'UCxxxx' },
  duration: 212,
  count: 2,
  medias: [
    { type: 'video', quality: '720p', format: 'MP4', size: 12345678, url: 'https://example.com/video.mp4' },
    { type: 'audio', quality: '128kbps', format: 'MP3', size: 3456789, url: 'https://example.com/audio.mp3' },
  ],
};
