// Helper scraper Shinigami (api.shinigami.io). Dipakai semua endpoint shinigami-*.js.
// File berawalan "_" tidak dianggap endpoint.
import { HttpError, text } from './_util.js';

const BASE_API_URL = 'https://api.shinigami.io/v1';
const COMMENT_API_URL = 'https://api.shinigami.io/comment/api/v2';
const HIDDEN_TITLES = ['shinigami news'];

const HEADERS = {
  Accept: 'application/json',
  'Content-Type': 'application/json',
  Origin: 'https://s1.shinigami.mx',
  Referer: 'https://s1.shinigami.mx/',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36',
};

/* ---------- validasi input (dipakai endpoint) ---------- */

export const FORMATS = ['manga', 'manhwa', 'manhua'];
export const TOP_FILTERS = ['daily', 'weekly', 'all_time'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const empty = (v) => v === undefined || v === null || v === '';

export function int(v, name, def, min, max) {
  if (empty(v)) return def;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new HttpError(400, `${name} must be a whole number from ${min} to ${max}.`);
  }
  return n;
}

export function oneOf(v, name, list, def) {
  if (empty(v)) return def;
  const s = String(v).trim().toLowerCase();
  if (!list.includes(s)) throw new HttpError(400, `${name} must be one of: ${list.join(', ')}.`);
  return s;
}

export function flag(v, name) {
  if (empty(v)) return undefined;
  const s = String(v).toLowerCase();
  if (!['true', 'false', '1', '0'].includes(s)) throw new HttpError(400, `${name} must be true or false.`);
  return s === 'true' || s === '1';
}

export function opt(v, name, max = 100) {
  if (empty(v)) return undefined;
  const s = String(v).trim();
  if (s.length > max) throw new HttpError(400, `${name} is too long (max ${max} characters).`);
  return s || undefined;
}

export function uuid(v, name) {
  const s = text(v, 64, name).trim();
  if (!UUID_RE.test(s)) throw new HttpError(400, `${name} must be a valid UUID.`);
  return s;
}

/* ---------- HTTP ---------- */

async function fetchJson(baseUrl, path, params = {}) {
  const url = new URL(`${baseUrl}${path}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  let res;
  try {
    res = await fetch(url.toString(), { method: 'GET', headers: HEADERS, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new HttpError(502, 'Could not reach Shinigami.');
  }
  if (res.status === 404) throw new HttpError(404, 'Not found on Shinigami.');
  if (!res.ok) throw new HttpError(502, `Shinigami answered with HTTP ${res.status}.`);
  try {
    return await res.json();
  } catch {
    throw new HttpError(502, 'Shinigami returned an invalid response.');
  }
}

async function apiGet(path, params = {}) {
  const body = await fetchJson(BASE_API_URL, path, params);
  if (body?.retcode !== 0) {
    throw new HttpError(502, String(body?.message || 'Shinigami API error.').slice(0, 160));
  }
  return body;
}

function filterHidden(data) {
  if (!Array.isArray(data)) return [];
  return data.filter((item) => !HIDDEN_TITLES.includes(String(item?.title || '').toLowerCase()));
}

const wrap = (body) => ({ meta: body.meta || {}, data: filterHidden(body.data) });
const wrapRaw = (body) => ({ meta: body.meta || {}, data: Array.isArray(body.data) ? body.data : [] });

/* ---------- scraper ---------- */

/** Daftar manga + filter fleksibel. */
export async function getMangaList(o = {}) {
  const {
    page = 1, pageSize = 24, format, status, country, genreInclude, genreExclude,
    genreIncludeMode = 'or', genreExcludeMode = 'or', isUpdate, isRecommended,
    sort = 'latest', sortOrder = 'desc', q,
  } = o;
  const body = await apiGet('/manga/list', {
    page,
    page_size: pageSize,
    format,
    status,
    country_id: country,
    genre_include: genreInclude,
    genre_exclude: genreExclude,
    genre_include_mode: genreInclude ? genreIncludeMode : undefined,
    genre_exclude_mode: genreExclude ? genreExcludeMode : undefined,
    is_update: isUpdate,
    is_recommended: isRecommended,
    sort,
    sort_order: sortOrder,
    q,
  });
  return wrap(body);
}

export const getLatest = (page = 1, pageSize = 24) =>
  getMangaList({ page, pageSize, isUpdate: true, sort: 'latest', sortOrder: 'desc' });

export async function getTop(filter = 'all_time', page = 1, pageSize = 10) {
  return wrap(await apiGet('/manga/top', { filter, page, page_size: pageSize }));
}

export const getRecommend = (format = 'manga', page = 1, pageSize = 10) =>
  getMangaList({ format, page, pageSize, isRecommended: true, sort: 'latest', sortOrder: 'desc' });

export async function getRecommendationLists() {
  return wrapRaw(await apiGet('/manga/recommendation/lists'));
}

export const searchManga = (q, page = 1, pageSize = 24) =>
  getMangaList({ page, pageSize, sort: 'latest', sortOrder: 'desc', q });

export async function getTaxonomy(type = 'genre', page = 1, pageSize = 50) {
  return wrapRaw(await apiGet('/taxonomy/list', { type, page, page_size: pageSize }));
}

export async function getMangaDetail(id) {
  const body = await apiGet(`/manga/detail/${encodeURIComponent(id)}`);
  const d = body.data;
  if (!d) throw new HttpError(404, 'Series not found.');
  return {
    id: d.id,
    manga_id: d.manga_id,
    title: d.title,
    alternative_title: d.alternative_title,
    description: d.description,
    release_year: d.release_year,
    status: d.status,
    country: d.country_id,
    cover: d.cover_image_url,
    portrait: d.cover_portrait_url,
    rating: d.user_rate,
    views: d.view_count,
    bookmarks: d.bookmark_count,
    latest_chapter: { id: d.latest_chapter_id, number: d.latest_chapter_number, time: d.latest_chapter_time },
    taxonomy: d.taxonomy,
    recommended: d.is_recommended,
    created_at: d.created_at,
    updated_at: d.updated_at,
  };
}

export async function getChapters(id, page = 1, pageSize = 24, sortOrder = 'desc') {
  const body = await apiGet(`/chapter/${encodeURIComponent(id)}/list`, {
    page, page_size: pageSize, sort_by: 'chapter_number', sort_order: sortOrder,
  });
  const list = Array.isArray(body.data) ? body.data : [];
  return {
    meta: body.meta || {},
    data: list.map((v) => ({
      chapter_id: v.chapter_id,
      manga_id: v.manga_id,
      chapter_number: v.chapter_number,
      chapter_title: v.chapter_title || null,
      thumbnail: v.thumbnail_image_url,
      views: v.view_count,
      release_date: v.release_date,
    })),
  };
}

export async function getChapterImages(chapterId) {
  const body = await apiGet(`/chapter/detail/${encodeURIComponent(chapterId)}`);
  const d = body.data;
  if (!d || !d.chapter || !Array.isArray(d.chapter.data)) {
    throw new HttpError(502, 'Shinigami returned an invalid chapter response.');
  }
  return {
    chapter_id: d.chapter_id,
    manga_id: d.manga_id,
    chapter_number: d.chapter_number,
    chapter_title: d.chapter_title || null,
    thumbnail: d.thumbnail_image_url,
    release_date: d.release_date,
    prev_chapter: d.prev_chapter_id ? { id: d.prev_chapter_id, number: d.prev_chapter_number } : null,
    next_chapter: d.next_chapter_id ? { id: d.next_chapter_id, number: d.next_chapter_number } : null,
    images: d.chapter.data.map((img) => `${d.base_url}${d.chapter.path}${img}`),
  };
}

export const getComments = (pageKey, limit = 20, offset = 0) =>
  fetchJson(COMMENT_API_URL, '/comments', { page_key: pageKey, limit, offset });

/** Detail + chapter (otomatis paginasi). includeImages = ikut ambil gambar tiap chapter. */
export async function scrapeMangaFull(id, { includeImages = false, maxChapters = 20 } = {}) {
  const started = Date.now();
  const detail = await getMangaDetail(id);
  const chapters = [];
  let page = 1;
  let hasNext = true;

  while (hasNext && chapters.length < maxChapters && Date.now() - started < 40000) {
    const res = await getChapters(id, page, Math.min(50, maxChapters), 'desc');
    if (!res.data.length) break;
    const batch = res.data.slice(0, maxChapters - chapters.length);
    if (includeImages) {
      for (let i = 0; i < batch.length; i += 5) { // 5 chapter paralel
        const part = batch.slice(i, i + 5);
        const imgs = await Promise.all(part.map((c) => getChapterImages(c.chapter_id)));
        part.forEach((c, j) => chapters.push({ ...c, images: imgs[j].images }));
        if (Date.now() - started > 40000) break;
      }
    } else {
      chapters.push(...batch);
    }
    hasNext = Boolean(res.meta?.has_next);
    page += 1;
  }
  return { detail, total_chapters: chapters.length, chapters };
}

export { BASE_API_URL, COMMENT_API_URL };
