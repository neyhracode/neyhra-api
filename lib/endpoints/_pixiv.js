// Helper scraper Pixiv (www.pixiv.net/ajax). Dipakai semua endpoint pixiv-*.js.
// Dikembangkan dari library pixiv.js (nol dependensi). File berawalan "_" tidak dianggap endpoint.
//
// Env (opsional, isi di Vercel):
//   PIXIV_COOKIES  cookie login Pixiv: nilai PHPSESSID mentah ("12345678_abc..."), string cookie lengkap,
//                  atau format Netscape. Tanpa ini server jalan sebagai tamu Pixiv (R18, bookmarks,
//                  following, followers dan ranking R18 ditolak dengan 403).
//   PIXIV_RELAY    mirror gambar i.pximg.net kalau CDN asli memblokir IP server (default https://i.pixiv.re).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HttpError, text, int, oneOf, flag } from './_util.js';
import { redis } from '../redis.js';
export { int, oneOf, flag };

/* ============================== konstanta ============================== */

const BASE_URL = 'https://www.pixiv.net';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SEARCH_PAGE_SIZE = 60; // ukuran halaman search pixiv
const RANKING_PAGE_SIZE = 50; // ukuran halaman ranking
const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB (VPS tidak dibatasi limit 4.5 MB Vercel)
const RELAY = (process.env.PIXIV_RELAY || 'https://i.pixiv.re').replace(/\/+$/, '');

export const SEARCH_MODES = ['safe', 'r18', 'all'];
export const SEARCH_ORDERS = ['date_d', 'date'];
export const SEARCH_TARGETS = ['s_tag', 's_tag_full', 's_type'];
export const SEARCH_TYPES = ['all', 'illust', 'manga'];
export const RANKING_MODES = ['daily', 'weekly', 'monthly', 'rookie', 'original', 'male', 'female', 'daily_r18', 'weekly_r18', 'male_r18', 'female_r18', 'r18g'];
export const RANKING_CONTENTS = ['all', 'illust', 'manga', 'ugoira'];
export const WORK_CATEGORIES = ['illust', 'manga'];
export const IMAGE_QUALITIES = ['original', 'regular', 'small', 'mini'];

/* ============================== validasi input (dipakai endpoint) ============================== */

export function opt(v, name, max = 100) {
  if (v === undefined || v === null || v === '') return undefined;
  const s = String(v).trim();
  if (s.length > max) throw new HttpError(400, `${name} is too long (max ${max} characters).`);
  return s || undefined;
}

/** ID angka atau link pixiv (artwork / user / collection). */
export const ident = (v, name) => text(v, 300, name).trim();

export function ymd(v, name) {
  if (v === undefined || v === null || v === '') return undefined;
  const s = String(v).trim();
  if (!/^\d{8}$/.test(s)) throw new HttpError(400, `${name} must look like YYYYMMDD, for example 20260101.`);
  return s;
}

/* ============================== error ============================== */

/** code: TIMEOUT | NETWORK | HTTP | API | AUTH_REQUIRED | NOT_FOUND | INVALID_ARGS | TOO_LARGE */
export class PixivError extends Error {
  constructor(message, opts = {}) {
    super(message);
    this.name = 'PixivError';
    this.code = opts.code || 'API';
    this.status = opts.status;
    this.url = opts.url;
    this.retryable = opts.retryable === true;
  }
}

/** Bungkus pemanggilan scraper: PixivError -> HttpError dengan status yang pas. */
export async function run(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e instanceof PixivError) {
      if (e.code === 'INVALID_ARGS') throw new HttpError(400, e.message);
      if (e.code === 'NOT_FOUND' || (e.code === 'API' && e.status === 404)) throw new HttpError(404, 'Not found on Pixiv. It may have been deleted or set to private.');
      if (e.code === 'TOO_LARGE') throw new HttpError(413, e.message);
      if (e.code === 'AUTH_REQUIRED') {
        throw new HttpError(403, hasCookie()
          ? 'Pixiv refused the request. The content may be restricted, or the server\'s Pixiv session has expired.'
          : 'This content needs a Pixiv login session and this server has none.');
      }
      if (e.code === 'API') throw new HttpError(404, `Pixiv says: ${String(e.message).slice(0, 200)}`);
      console.error(`pixiv ${e.code}:`, e.message);
      throw new HttpError(502, 'Could not reach Pixiv right now. Try again in a moment.');
    }
    console.error('pixiv failed:', e && e.message);
    throw new HttpError(502, 'Could not read Pixiv right now. Try again in a moment.');
  }
}

/* ============================== util ============================== */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Bersihin deskripsi HTML pixiv jadi teks polos. */
export function cleanHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/** Query string manual, supaya `ids[]` tidak ke-encode jadi %5B%5D. */
function buildQuery(params) {
  const parts = [];
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === '') continue;
    for (const val of Array.isArray(v) ? v : [v]) parts.push(`${k}=${encodeURIComponent(String(val))}`);
  }
  return parts.join('&');
}

/** Link pixiv -> { kind: 'artwork'|'user'|'collection', id }. Terima juga URL lama (member_illust.php, member.php). */
export function parsePixivUrl(input) {
  if (input == null) return null;
  let u;
  try { u = new URL(String(input).trim()); } catch { return null; }
  if (!/(^|\.)pixiv\.net$/.test(u.hostname)) return null;
  const p = u.pathname;
  let m;
  if ((m = p.match(/\/artworks\/(\d+)/))) return { kind: 'artwork', id: m[1] };
  if ((m = p.match(/\/(?:ajax\/)?illust\/(\d+)/))) return { kind: 'artwork', id: m[1] };
  if ((m = p.match(/\/collections\/(\d+)/))) return { kind: 'collection', id: m[1] };
  if ((m = p.match(/\/users\/(\d+)/))) return { kind: 'user', id: m[1] };
  const illustId = u.searchParams.get('illust_id');
  if (/member_illust\.php/.test(p) && /^\d+$/.test(illustId || '')) return { kind: 'artwork', id: illustId };
  const uid = u.searchParams.get('id');
  if (/member\.php/.test(p) && /^\d+$/.test(uid || '')) return { kind: 'user', id: uid };
  return null;
}

/* ============================== cookie ============================== */

/** Bentuk yang diterima: PHPSESSID mentah, string cookie ("k=v; k2=v2"), atau format Netscape (export "Cookies editor"). */
export function parsePixivCookie(input) {
  const s = String(input || '').trim();
  if (!s) return '';
  if (!s.includes('=') && !s.includes('\t') && !s.includes('\n') && /^\d+_[A-Za-z0-9._-]+$/.test(s)) return 'PHPSESSID=' + s;
  if (!s.includes('\t') && !s.includes('\n')) return s;
  const out = [];
  for (const raw of s.split('\n')) {
    const line = raw.trim();
    if (!line || (line.startsWith('#') && !line.startsWith('#HttpOnly_'))) continue;
    const parts = (line.startsWith('#HttpOnly_') ? line.slice(10) : line).split(/\s+/);
    if (parts.length >= 7) {
      // Hanya cookie domain pixiv (file export "semua cookie" tidak boleh membawa cookie situs lain).
      const domain = (parts[0] || '').replace(/^\.*/, '');
      if (domain.includes('pixiv.net') || domain === '') out.push(parts[5] + '=' + parts.slice(6).join(' '));
    }
  }
  return out.join('; ');
}

const COOKIE_DIR = fileURLToPath(new URL('../../cookie/', import.meta.url));

function readPixivCookieRaw() {
  const files = [
    process.env.PIXIV_COOK_FILE,
    COOKIE_DIR + 'pixiv.txt',
    COOKIE_DIR + 'pixivcook.txt',
  ].filter(Boolean);
  for (const p of files) {
    try {
      if (existsSync(p)) {
        const txt = readFileSync(p, 'utf8').trim();
        if (txt) return txt;
      }
    } catch { /* abaikan */ }
  }
  return process.env.PIXIV_COOKIES || process.env.PIXIV_COOKIE || '';
}

const cookie = () => parsePixivCookie(readPixivCookieRaw());
export const hasCookie = () => !!cookie();

function needLogin(what) {
  if (!hasCookie()) throw new HttpError(403, `${what} needs a Pixiv login session and this server has none.`);
}

/* ============================== mapper (respons pixiv -> objek bersih) ============================== */

const TYPE_NAMES = { 0: 'illust', 1: 'manga', 2: 'ugoira' };
const ratingOf = (x) => (x === 1 ? 'r18' : x === 2 ? 'r18g' : 'all');
const sid = (v) => (v != null ? String(v) : undefined);

function mapSummary(it) {
  if (!it || it.id == null) return null;
  const out = {
    id: String(it.id),
    title: it.title ?? '',
    type: TYPE_NAMES[it.illustType] ?? 'illust',
    rating: ratingOf(it.xRestrict),
    isAI: it.aiType === 2,
    userId: sid(it.userId),
    userName: it.userName,
    profileImageUrl: it.profileImageUrl,
    width: it.width,
    height: it.height,
    pageCount: it.pageCount ?? 1,
    tags: Array.isArray(it.tags) ? it.tags.map((t) => (typeof t === 'string' ? t : t?.tag)).filter(Boolean) : [],
    createDate: it.createDate,
    updateDate: it.updateDate,
    thumb: it.url,
    url: `https://www.pixiv.net/artworks/${it.id}`,
    isUnlisted: !!it.isUnlisted,
    isMasked: !!it.isMasked,
    alt: it.alt,
  };
  if (it.description) out.description = cleanHtml(it.description).slice(0, 300);
  if (it.viewCount != null) out.viewCount = it.viewCount;
  if (it.bookmarkCount != null) out.bookmarkCount = it.bookmarkCount;
  if (it.likeCount != null) out.likeCount = it.likeCount;
  return out;
}

function mapDetail(b, pages = []) {
  const urls = b.urls || {};
  return {
    id: String(b.illustId ?? b.id),
    title: b.illustTitle ?? b.title ?? '',
    description: cleanHtml(b.description ?? b.illustComment),
    alt: b.alt,
    language: b.language,
    type: TYPE_NAMES[b.illustType] ?? 'illust',
    rating: ratingOf(b.xRestrict),
    isAI: b.aiType === 2,
    user: { id: sid(b.userId), name: b.userName, account: b.userAccount, url: b.userId != null ? `https://www.pixiv.net/users/${b.userId}` : undefined },
    tags: (b.tags?.tags || []).map((t) => ({ tag: t.tag, locked: !!t.locked, romaji: t.romaji || undefined, translations: t.translation || undefined })),
    width: b.width,
    height: b.height,
    pageCount: b.pageCount ?? 1,
    series: b.seriesNavData || null,
    images: { original: urls.original, regular: urls.regular, small: urls.small, thumb: urls.thumb, mini: urls.mini },
    pages,
    stats: { view: b.viewCount, like: b.likeCount, bookmark: b.bookmarkCount, comment: b.commentCount },
    dates: { created: b.createDate, updated: b.updateDate, uploaded: b.uploadDate },
    isBookmarkable: !!b.isBookmarkable,
    isUnlisted: !!b.isUnlisted,
    isMasked: !!b.isMasked,
    url: `https://www.pixiv.net/artworks/${b.illustId ?? b.id}`,
  };
}

function mapUser(b) {
  return {
    id: String(b.userId),
    name: b.name,
    image: b.image,
    imageBig: b.imageBig,
    url: `https://www.pixiv.net/users/${b.userId}`,
    isPremium: !!b.premium,
    isOfficial: !!b.official,
    comment: cleanHtml(b.comment),
    webpage: b.webpage,
    social: b.social || {},
    following: b.following,
    mypixivCount: b.mypixivCount,
    region: b.region?.name,
    age: b.age?.name,
    birthDay: b.birthDay?.name,
    gender: b.gender?.name,
    job: b.job?.name,
    background: b.background || null,
    workspace: b.workspace || null,
    commission: b.commission || null,
  };
}

function mapCollectionSummary(c) {
  if (!c || c.id == null) return null;
  return {
    id: String(c.id),
    userId: sid(c.userId),
    userName: c.userName,
    profileImageUrl: c.profileImageUrl,
    title: c.title ?? '',
    caption: cleanHtml(c.caption),
    tags: Array.isArray(c.tags) ? c.tags : [],
    language: c.language,
    rating: ratingOf(c.xRestrict),
    viewCount: c.viewCount,
    bookmarkCount: c.bookmarkCount,
    thumbnailImageUrl: c.thumbnailImageUrl,
    commentOff: !!c.commentOff,
    isSpoiler: !!c.isSpoiler,
    url: `https://www.pixiv.net/collections/${c.id}`,
  };
}

function normalizeUserList(body) {
  const list = body?.users || body?.userList || body?.followers || [];
  return (Array.isArray(list) ? list : [])
    .map((u) => {
      const x = u?.user || u;
      return {
        id: x?.userId != null ? String(x.userId) : x?.id != null ? String(x.id) : undefined,
        name: x?.userName ?? x?.name,
        image: x?.profileImageUrl ?? x?.image ?? x?.img,
        isFollowed: !!(u?.isFollowed ?? x?.isFollowed),
        followDate: u?.followDate ?? undefined,
      };
    })
    .filter((x) => x.id != null);
}

function assertIn(list, value, name) {
  if (!list.includes(value)) throw new PixivError(`${name} must be one of: ${list.join(', ')}.`, { code: 'INVALID_ARGS' });
}

/**
 * Urutan key numerik top-level object `key` sesuai urutan SERVER.
 * JSON.parse di V8 mengurutkan key numerik ASC, padahal pixiv mengirim terbaru-dulu (DESC);
 * tanpa ini paginasi karya user dan bookmarks terbalik.
 */
function orderedIdsFromRaw(raw, key) {
  const start = raw.indexOf(`"${key}":{`);
  if (start === -1) return [];
  let i = raw.indexOf('{', start);
  if (i === -1) return [];
  let depth = 0;
  const ids = [];
  const n = raw.length;
  while (i < n) {
    const ch = raw[i];
    if (ch === '{') { depth++; i++; }
    else if (ch === '}') { depth--; if (depth === 0) break; i++; }
    else if (ch === '"' && depth === 1) {
      const m = /^"(\d+)":/.exec(raw.slice(i, i + 24));
      if (m) { ids.push(m[1]); i += m[0].length; } else i++;
    } else i++;
  }
  return ids;
}

/* ============================== klien ============================== */

class Pixiv {
  #cookie; #lang = 'en'; #timeout; #retries; #minInterval; #lastReq = 0;

  constructor({ cookie: c = '', timeout = 12000, retries = 2, minInterval = 150 } = {}) {
    this.#cookie = c;
    this.#timeout = timeout;
    this.#retries = retries;
    this.#minInterval = minInterval;
  }

  /** Jeda antar request. Slot dipesan dulu, jadi request yang datang barengan tidak menembak pixiv sekaligus. */
  async #throttle() {
    if (this.#minInterval <= 0) return;
    const now = Date.now();
    const at = Math.max(now, this.#lastReq + this.#minInterval);
    this.#lastReq = at;
    if (at > now) await sleep(at - now);
  }

  #resolveId(input, kind, what) {
    if (input == null) throw new PixivError(`${what} is required.`, { code: 'INVALID_ARGS' });
    const s = String(input).trim();
    if (/^\d+$/.test(s)) return s;
    const parsed = parsePixivUrl(s);
    if (parsed && parsed.kind === kind) return parsed.id;
    throw new PixivError(`${what} must be a numeric ID or a pixiv ${kind} link.`, { code: 'INVALID_ARGS' });
  }

  /** Request inti: retry + backoff + jeda + timeout. Return { status, text, json, url }. */
  async #raw(pathname, params = {}) {
    const qs = buildQuery(params);
    const url = `${BASE_URL}${pathname}${qs ? '?' + qs : ''}`;
    const headers = {
      'User-Agent': UA,
      Accept: 'application/json',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: `${BASE_URL}/`,
      ...(this.#cookie ? { Cookie: this.#cookie } : {}),
    };
    let lastErr = null;
    for (let attempt = 1; attempt <= this.#retries; attempt++) {
      await this.#throttle();
      let res, body = '';
      try {
        res = await fetch(url, { headers, signal: AbortSignal.timeout(this.#timeout), redirect: 'follow' });
        body = await res.text();
      } catch (e) {
        lastErr = e?.name === 'TimeoutError' || e?.name === 'AbortError'
          ? new PixivError(`Timeout ${this.#timeout}ms`, { code: 'TIMEOUT', url, retryable: true })
          : new PixivError(`Connection failed: ${e?.message || e}`, { code: 'NETWORK', url, retryable: true });
        if (attempt < this.#retries) await sleep(600 * attempt);
        continue;
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();

      if (ct.includes('json')) {
        let json = null;
        try { json = JSON.parse(body); } catch {}
        // Error semantik dari pixiv (mis. karya dibatasi): jangan di-retry.
        if (json && json.error === true) throw new PixivError(json.message || 'Pixiv API error', { code: 'API', status: res.status, url });
        if (json && res.ok) return { status: res.status, text: body, json, url };
        if (res.status === 404) throw new PixivError('Not found (404)', { code: 'NOT_FOUND', status: 404, url });
        if (res.status === 401 || res.status === 403) throw new PixivError(`Access denied (${res.status})`, { code: 'AUTH_REQUIRED', status: res.status, url });
        if (res.status === 429 || res.status >= 500) {
          lastErr = new PixivError(`HTTP ${res.status}`, { code: 'HTTP', status: res.status, url, retryable: true });
          if (attempt < this.#retries) await sleep(1000 * attempt);
          continue;
        }
        throw new PixivError(`HTTP ${res.status}`, { code: 'HTTP', status: res.status, url });
      }

      // Bukan JSON: halaman HTML (login wall / halaman error).
      if (res.status === 404) throw new PixivError('Not found (404)', { code: 'NOT_FOUND', status: 404, url });
      if (res.status === 429 || res.status >= 500) {
        lastErr = new PixivError(`HTTP ${res.status}`, { code: 'HTTP', status: res.status, url, retryable: true });
        if (attempt < this.#retries) await sleep(1000 * attempt);
        continue;
      }
      throw new PixivError('Response was not JSON, probably a login wall.', { code: 'AUTH_REQUIRED', status: res.status, url });
    }
    throw lastErr || new PixivError('Request failed', { code: 'NETWORK', url });
  }

  async #ajax(pathname, params = {}) {
    const r = await this.#raw(pathname, params);
    return r.json ? r.json.body : undefined;
  }

  async #ajax2(pathname, params = {}) {
    const r = await this.#raw(pathname, params);
    return { body: r.json ? r.json.body : undefined, raw: r.text };
  }

  /* ---------- search ---------- */

  async search(opts = {}) {
    const word = opts.word != null ? String(opts.word).trim() : '';
    const { page = 1, mode = 'safe', order = 'date_d', target = 's_tag', type = 'all', aiType, limit } = opts;
    if (!word) throw new PixivError('q is required.', { code: 'INVALID_ARGS' });
    if (word.length < 2) throw new PixivError('q needs at least 2 characters (Pixiv rule).', { code: 'INVALID_ARGS' });
    assertIn(SEARCH_MODES, mode, 'mode');
    assertIn(SEARCH_ORDERS, order, 'order');
    assertIn(SEARCH_TARGETS, target, 'target');
    assertIn(SEARCH_TYPES, type, 'type');
    const seg = type === 'illust' ? 'illustrations' : type === 'manga' ? 'manga' : 'artworks';
    const p = Math.max(1, page | 0);
    const body = await this.#ajax(`/ajax/search/${seg}/${encodeURIComponent(word)}`, {
      word, order, mode, p, s_mode: target, type: 'all', ai_type: aiType, lang: this.#lang,
    });
    const container = body?.illustManga || body?.illust || body?.manga || {};
    const data = Array.isArray(container.data) ? container.data : [];
    let results = data.filter((d) => d && d.id != null && !d.isMasked).map(mapSummary).filter(Boolean);
    if (limit) results = results.slice(0, Math.max(0, limit));
    const total = container.total ?? null;
    return {
      word, page: p, mode, order, type, total,
      hasMore: data.length >= SEARCH_PAGE_SIZE && (total == null || p * SEARCH_PAGE_SIZE < total),
      relatedTags: Array.isArray(body?.relatedTags) ? body.relatedTags : [],
      results,
    };
  }

  async searchSuggestions(word) {
    if (!word || !String(word).trim()) throw new PixivError('q is required.', { code: 'INVALID_ARGS' });
    const body = await this.#ajax('/ajax/search/suggestion', { word: String(word).trim(), lang: this.#lang });
    const mapTags = (arr) => (Array.isArray(arr) ? arr.map((t) => ({ tag: t.tag, sampleIds: (t.ids || []).map(String) })) : []);
    return {
      word: String(word),
      popular: mapTags(body?.popularTags?.illust),
      recommended: mapTags(body?.recommendTags?.illust),
      recommendedByTag: mapTags(body?.recommendByTags?.illust),
      translations: body?.tagTranslation || {},
      thumbnails: (Array.isArray(body?.thumbnails) ? body.thumbnails : []).map(mapSummary).filter(Boolean),
    };
  }

  async tagInfo(word) {
    if (!word || !String(word).trim()) throw new PixivError('q is required.', { code: 'INVALID_ARGS' });
    const w = String(word).trim();
    const body = await this.#ajax(`/ajax/search/tags/${encodeURIComponent(w)}`, { word: w, lang: this.#lang });
    return {
      tag: body?.tag,
      word: body?.word,
      pixpedia: body?.pixpedia || null,
      related: (body?.breadcrumbs?.successor || []).map((b) => ({ tag: b.tag, translations: b.translation || null })),
    };
  }

  /* ---------- artwork ---------- */

  async artwork(idOrUrl, { includePages = true, includeUgoira = true } = {}) {
    const id = this.#resolveId(idOrUrl, 'artwork', 'id');
    // Halaman diambil barengan dengan detail (kalau gagal, cukup kosong).
    const [body, pages] = await Promise.all([
      this.#ajax(`/ajax/illust/${id}`, { lang: this.#lang }),
      includePages ? this.artworkPages(id).catch(() => []) : [],
    ]);
    const out = mapDetail(body, pages);
    if (includeUgoira && out.type === 'ugoira') {
      try { out.ugoira = await this.ugoira(id); } catch {}
    }
    return out;
  }

  async artworkPages(idOrUrl) {
    const id = this.#resolveId(idOrUrl, 'artwork', 'id');
    const body = await this.#ajax(`/ajax/illust/${id}/pages`, { lang: this.#lang });
    return (Array.isArray(body) ? body : []).map((p, i) => ({
      page: i + 1,
      width: p.width,
      height: p.height,
      original: p.urls?.original,
      regular: p.urls?.regular,
      small: p.urls?.small,
      mini: p.urls?.thumb_mini,
    }));
  }

  /** Metadata ugoira. `zip` = zip ringan 600x600 (buat preview), `zipOriginal` = resolusi asli. */
  async ugoira(idOrUrl) {
    const id = this.#resolveId(idOrUrl, 'artwork', 'id');
    const body = await this.#ajax(`/ajax/illust/${id}/ugoira_meta`, { lang: this.#lang });
    return {
      id,
      zip: body?.src || body?.originalSrc,
      zipOriginal: body?.originalSrc,
      mime: body?.mime_type,
      frames: (body?.frames || []).map((f) => ({ file: f.file, delay: f.delay })),
    };
  }

  async comments(idOrUrl, { limit = 20, offset = 0 } = {}) {
    const id = this.#resolveId(idOrUrl, 'artwork', 'id');
    const body = await this.#ajax('/ajax/illusts/comments/roots', { illust_id: id, limit, offset, lang: this.#lang });
    return {
      id,
      total: body?.total ?? null,
      limit,
      offset,
      comments: (body?.comments || []).map((c) => ({
        id: c.id,
        userId: sid(c.userId),
        userName: c.userName,
        image: c.img,
        comment: c.comment,
        stampId: c.stampId || null,
        date: c.commentDate,
        hasReplies: !!c.hasReplies,
        isDeletedUser: !!c.isDeletedUser,
      })),
    };
  }

  /* ---------- user ---------- */

  async user(idOrUrl) {
    const id = this.#resolveId(idOrUrl, 'user', 'id');
    const body = await this.#ajax(`/ajax/user/${id}`, { full: 1, lang: this.#lang });
    return mapUser(body || {});
  }

  /** Karya user (illust / manga), urutan terbaru-dulu (urutan server dipertahankan). */
  async userArtworks(idOrUrl, { category = 'illust', page = 1, limit = 30 } = {}) {
    const id = this.#resolveId(idOrUrl, 'user', 'id');
    assertIn(WORK_CATEGORIES, category, 'category');
    page = Math.max(1, page | 0);
    limit = Math.max(1, Math.min(limit | 0 || 30, 100));
    const { raw } = await this.#ajax2(`/ajax/user/${id}/profile/all`, { lang: this.#lang });
    const ids = orderedIdsFromRaw(raw, category === 'manga' ? 'manga' : 'illusts');
    const total = ids.length;
    const pageCount = Math.max(1, Math.ceil(total / limit));
    const slice = ids.slice((page - 1) * limit, (page - 1) * limit + limit);
    let results = [];
    if (slice.length) {
      const body = await this.#ajax(`/ajax/user/${id}/profile/illusts`, {
        'ids[]': slice,
        work_category: category,
        is_first_page: page === 1 ? 1 : 0,
        lang: this.#lang,
      });
      const works = body?.works || {};
      results = slice.map((wid) => works[wid]).filter(Boolean).map(mapSummary).filter(Boolean);
    }
    return { id, category, page, limit, total, pageCount, hasMore: page < pageCount, results };
  }

  /* ---------- collections ---------- */

  async userCollections(idOrUrl) {
    const id = this.#resolveId(idOrUrl, 'user', 'id');
    const body = await this.#ajax(`/ajax/user/${id}/profile/top`, { lang: this.#lang });
    return Object.values(body?.collections || {}).map(mapCollectionSummary).filter(Boolean);
  }

  async collection(idOrUrl) {
    const id = this.#resolveId(idOrUrl, 'collection', 'id');
    const body = await this.#ajax(`/ajax/collection/${id}`, { lang: this.#lang });
    const meta = body?.data?.userCollections?.[id] || {};
    return {
      ...mapCollectionSummary({ ...meta, id: meta.id ?? id }),
      works: (body?.thumbnails?.illust || []).map(mapSummary).filter(Boolean),
      tagTranslations: body?.tagTranslation || {},
    };
  }

  async topCollections({ limit = 20, offset = 0 } = {}) {
    const body = await this.#ajax('/ajax/top/collection', { lang: this.#lang });
    return (body?.thumbnails?.collection || []).slice(offset, offset + Math.max(1, limit)).map(mapCollectionSummary).filter(Boolean);
  }

  /* ---------- butuh cookie ---------- */

  async userBookmarks(idOrUrl, { limit = 30, offset = 0, tag = '' } = {}) {
    const id = this.#resolveId(idOrUrl, 'user', 'id');
    const { body, raw } = await this.#ajax2(`/ajax/user/${id}/bookmarks/artworks`, { limit, offset, rest: 'show', tag, lang: this.#lang });
    const worksMap = body?.works || body?.illusts || {};
    const order = orderedIdsFromRaw(raw, 'works');
    const keys = order.length ? order : Object.keys(worksMap);
    return {
      id,
      total: body?.total ?? null,
      limit,
      offset,
      results: keys.map((k) => worksMap[k]).filter(Boolean).map(mapSummary).filter(Boolean),
    };
  }

  async userFollowing(idOrUrl, { limit = 24, offset = 0 } = {}) {
    const id = this.#resolveId(idOrUrl, 'user', 'id');
    const body = await this.#ajax(`/ajax/user/${id}/following`, { limit, offset, rest: 'show', lang: this.#lang });
    return { id, total: body?.total ?? null, results: normalizeUserList(body) };
  }

  async userFollowers(idOrUrl, { limit = 24, offset = 0 } = {}) {
    const id = this.#resolveId(idOrUrl, 'user', 'id');
    const body = await this.#ajax(`/ajax/user/${id}/followers`, { limit, offset, lang: this.#lang });
    return { id, total: body?.total ?? null, results: normalizeUserList(body) };
  }

  /* ---------- ranking & discovery ---------- */

  async ranking({ mode = 'daily', content = 'all', page = 1, date } = {}) {
    assertIn(RANKING_MODES, mode, 'mode');
    assertIn(RANKING_CONTENTS, content, 'content');
    page = Math.max(1, page | 0);
    const r = await this.#raw('/ranking.php', { mode, content, p: page, date, format: 'json', lang: this.#lang });
    const json = r.json || {};
    const items = (json.contents || [])
      .map((c) => ({
        rank: c.rank,
        previousRank: c.yes_rank ?? null,
        id: String(c.illust_id),
        title: c.title,
        type: TYPE_NAMES[c.illust_type] ?? 'illust',
        pageCount: Number(c.illust_page_count) || 1,
        width: Number(c.width) || null,
        height: Number(c.height) || null,
        userId: sid(c.user_id),
        userName: c.user_name,
        tags: c.tags || [],
        thumb: c.url,
        profileImage: c.profile_img,
        viewCount: Number(c.view_count) || 0,
        ratingCount: Number(c.rating_count) || 0,
        date: c.date,
        isMasked: !!c.is_masked,
        url: `https://www.pixiv.net/artworks/${c.illust_id}`,
      }))
      .filter((x) => /^\d+$/.test(x.id));
    const total = json.rank_total ?? null;
    return {
      mode, content, page,
      date: json.date ?? null,
      prevDate: json.prev_date ?? null,
      nextDate: json.next_date ?? null,
      total,
      hasMore: total != null ? page * RANKING_PAGE_SIZE < total : items.length > 0,
      items,
    };
  }

  async discovery({ mode = 'safe', limit = 20 } = {}) {
    assertIn(SEARCH_MODES, mode, 'mode');
    limit = Math.max(1, Math.min(limit | 0 || 20, 100));
    const body = await this.#ajax('/ajax/illust/discovery', { mode, limit, lang: this.#lang });
    return (body?.illusts || []).map(mapSummary).filter(Boolean);
  }
}

/* ============================== instance + cache ============================== */

let inst = null;
let instCookie = null;

/** Instance global (hidup selama function Vercel masih hangat). Ganti otomatis kalau env cookie berubah. */
function client() {
  const c = cookie();
  if (!inst || instCookie !== c) {
    inst = new Pixiv({ cookie: c });
    instCookie = c;
  }
  return inst;
}

/** Cache Redis (dipakai bersama semua instance function). Kalau Redis bermasalah, request tetap jalan tanpa cache. */
async function cached(parts, ttl, fn) {
  const key = 'pixiv:' + parts.map((p) => (p === undefined || p === null ? '' : String(p))).join('|');
  try {
    const hit = await redis().get(key);
    if (hit && typeof hit === 'object') return hit;
  } catch {}
  const data = await fn();
  try { await redis().set(key, data, { ex: ttl }); } catch {}
  return data;
}

const go = (parts, ttl, fn) => run(() => cached(parts, ttl, fn));

/* ============================== fungsi untuk endpoint ============================== */

export function getSearch(o) {
  if (o.mode === 'r18') needLogin('R18 search');
  return go(['search', o.word, o.page, o.mode, o.order, o.target, o.type, o.aiType, o.limit], 120, () => client().search(o));
}
export const getSuggestions = (word) => go(['suggest', word], 300, () => client().searchSuggestions(word));
export const getTag = (word) => go(['tag', word], 600, () => client().tagInfo(word));
export const getArtwork = (id) => go(['artwork', id], 600, () => client().artwork(id));
export const getPages = (id) => go(['pages', id], 3600, () => client().artworkPages(id));
export const getUgoira = (id) => go(['ugoira', id], 3600, () => client().ugoira(id));
export const getComments = (id, limit, offset) => go(['comments', id, limit, offset], 120, () => client().comments(id, { limit, offset }));
export const getUser = (id) => go(['user', id], 600, () => client().user(id));
export const getWorks = (id, category, page, limit) => go(['works', id, category, page, limit], 300, () => client().userArtworks(id, { category, page, limit }));
export const getUserCollections = (id) => go(['ucol', id], 600, () => client().userCollections(id));
export const getCollection = (id) => go(['col', id], 600, () => client().collection(id));
export const getTopCollections = (limit, offset) => go(['topcol', limit, offset], 600, () => client().topCollections({ limit, offset }));
export function getBookmarks(id, limit, offset, tag) {
  needLogin('Bookmarks');
  return go(['bm', id, limit, offset, tag], 120, () => client().userBookmarks(id, { limit, offset, tag }));
}
export function getFollowing(id, limit, offset) {
  needLogin('Following list');
  return go(['fing', id, limit, offset], 300, () => client().userFollowing(id, { limit, offset }));
}
export function getFollowers(id, limit, offset) {
  needLogin('Followers list');
  return go(['fers', id, limit, offset], 300, () => client().userFollowers(id, { limit, offset }));
}
export function getRanking(o) {
  if (o.mode.endsWith('_r18') || o.mode === 'r18g') needLogin(`Ranking "${o.mode}"`);
  return go(['rank', o.mode, o.content, o.page, o.date], 900, () => client().ranking(o));
}
export function getDiscovery(mode, limit) {
  if (mode === 'r18') needLogin('R18 discovery');
  return run(() => client().discovery({ mode, limit })); // acak, sengaja tanpa cache
}

/* ============================== ambil file gambar ============================== */

function sniff(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString('ascii') === 'PNG') return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'image/gif';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) return 'application/zip'; // zip ugoira
  return null;
}

const tooLarge = (max = MAX_IMAGE_BYTES) => new PixivError(`File is larger than ${Math.round(max / 1048576)} MB.${max === MAX_IMAGE_BYTES ? ' Try quality=regular or quality=small, or use the link instead.' : ''}`, { code: 'TOO_LARGE' });

/** Satu kali unduh. null = host menolak / tidak terjangkau (boleh coba relay). */
async function grab(href, max = MAX_IMAGE_BYTES) {
  let res;
  try {
    res = await fetch(href, { headers: { 'User-Agent': UA, Referer: `${BASE_URL}/` }, signal: AbortSignal.timeout(20000), redirect: 'manual' });
  } catch {
    return null;
  }
  if (res.status === 404) throw new PixivError('File not found (404).', { code: 'NOT_FOUND', status: 404 });
  if (!res.ok) return null;
  if (Number(res.headers.get('content-length') || 0) > max) throw tooLarge(max);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > max) throw tooLarge(max);
  return { buf, type: res.headers.get('content-type') || '' };
}

/** Unduh file i.pximg.net (butuh Referer pixiv, jadi tidak bisa dibuka langsung dari browser). Maks 4 MB. */
export function fetchPximg(url, maxBytes = MAX_IMAGE_BYTES) {
  return run(async () => {
    let u;
    try { u = new URL(url); } catch { throw new PixivError('url is not a valid link.', { code: 'INVALID_ARGS' }); }
    if (u.protocol !== 'https:' || !/^[\w-]+(\.[\w-]+)*\.pximg\.net$/.test(u.hostname) || u.username || u.password) {
      throw new PixivError('url must be an i.pximg.net image link (use the links from the other Pixiv endpoints).', { code: 'INVALID_ARGS' });
    }
    // Langsung ke CDN dulu; kalau IP server diblokir, lewat mirror relay (byte identik).
    const got = (await grab(u.href, maxBytes)) || (await grab(RELAY + u.pathname + u.search, maxBytes));
    if (!got) throw new HttpError(502, 'Could not download the file from Pixiv.');
    const sniffed = sniff(got.buf);
    const ct = got.type.split(';')[0].trim().toLowerCase();
    if (!sniffed && !ct.startsWith('image/')) throw new HttpError(502, 'Pixiv did not return an image.');
    return { binary: got.buf, contentType: sniffed || ct };
  });
}
