// Scraper Mirainime (https://mirainime.com): beranda, daftar, genre, cari, detail, stream episode.
// Diport dari scraper CLI; pakai fetch bawaan. File berawalan "_" bukan endpoint.
import { HttpError, text } from './_util.js';

const BASE_URL = 'https://mirainime.com';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
const TIMEOUT = 15000;

/* ---------- validasi input ---------- */

/** Terima slug atau link mirainime.com/anime/<slug>[/episode/N]. */
export function animeSlug(v, name = 'slug') {
  let s = text(v, 300, name).trim().replace(/^https?:\/\/(?:www\.)?mirainime\.com\/anime\//i, '');
  if (/^https?:/i.test(s)) throw new HttpError(400, `${name} must be a mirainime.com link or a slug.`);
  s = s.replace(/[/?#].*$/, '');
  if (!/^[a-z0-9][a-z0-9._-]{0,150}$/i.test(s)) throw new HttpError(400, `${name} is not a valid anime slug.`);
  return s;
}

export function genreSlug(v) {
  const s = text(v, 80, 'genre').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(s)) throw new HttpError(400, 'genre is not a valid genre slug.');
  return s;
}

export function episodeNo(v) {
  const s = text(String(v ?? ''), 12, 'episode').trim();
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s) || Number(s) <= 0) throw new HttpError(400, 'episode must be a positive number.');
  return Number(s);
}

/* ---------- helper ---------- */

function decodeHtml(str) {
  return String(str || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ').trim();
}
const stripTags = (html) => decodeHtml(String(html || '').replace(/<[^>]+>/g, ' '));

async function fetchHtml(pathOrUrl, extraHeaders = {}) {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${BASE_URL}${pathOrUrl}`;
  let res;
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', ...extraHeaders },
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch {
    throw new HttpError(502, 'Could not reach Mirainime.');
  }
  if (res.status === 404) throw new HttpError(404, 'Not found on Mirainime.');
  if (!res.ok) throw new HttpError(502, `Mirainime answered with HTTP ${res.status}.`);
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  const cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  return { html: await res.text(), cookie };
}

/** Kartu anime dan episode dari sebuah halaman HTML. */
function extractCards(html) {
  const animeMap = new Map();
  const episodeMap = new Map();
  const anchorRe = /<a\b[^>]*href="((?:https:\/\/mirainime\.com)?\/anime\/([^"#?]+))"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = anchorRe.exec(html)) !== null) {
    const url = m[1].startsWith('http') ? m[1] : `${BASE_URL}${m[1]}`;
    const rest = m[2];
    const inner = m[3];

    const imgMatch = inner.match(/<img[^>]+(?:data-src|src)="([^"]+)"[^>]*>/i);
    const altMatch = inner.match(/alt="([^"]+)"/i);
    const titleAttr = m[0].match(/title="([^"]+)"/i);
    const title = decodeHtml(titleAttr?.[1] || altMatch?.[1] || stripTags(inner));
    const poster = imgMatch?.[1] || null;

    const epMatch = rest.match(/^([^/]+)\/episode\/(\d+(?:\.\d+)?)$/);
    if (epMatch) {
      if (!episodeMap.has(url)) episodeMap.set(url, { slug: epMatch[1], episode: Number(epMatch[2]), title: title || epMatch[1], poster, url });
      continue;
    }
    if (!rest.includes('/')) {
      const existing = animeMap.get(rest);
      if (!existing) animeMap.set(rest, { slug: rest, title: title || rest, poster, url });
      else {
        if (!existing.poster && poster) existing.poster = poster;
        if ((!existing.title || existing.title === rest) && title) existing.title = title;
      }
    }
  }
  return { anime: [...animeMap.values()], episodes: [...episodeMap.values()] };
}

/* ---------- scraper ---------- */

export async function getHome() {
  return extractCards((await fetchHtml('/')).html);
}
export async function getOngoing(page = 1) {
  return { page, ...extractCards((await fetchHtml(`/ongoing?page=${page}`)).html) };
}
export async function getUpcoming(page = 1) {
  return { page, ...extractCards((await fetchHtml(`/upcoming?page=${page}`)).html) };
}
export async function getAnimeList(page = 1) {
  return { page, ...extractCards((await fetchHtml(`/anime-list?page=${page}`)).html) };
}
export async function getByGenre(slug, page = 1) {
  return { genre: slug, page, ...extractCards((await fetchHtml(`/genre/${encodeURIComponent(slug)}?page=${page}`)).html) };
}
export async function searchAnime(query, page = 1) {
  return { query, page, ...extractCards((await fetchHtml(`/search?q=${encodeURIComponent(query)}&page=${page}`)).html) };
}

export async function getGenres() {
  const { html } = await fetchHtml('/');
  const genres = new Map();
  const re = /<a\b[^>]*href="https:\/\/mirainime\.com\/genre\/([^"#?]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (!genres.has(m[1])) genres.set(m[1], { slug: m[1], name: stripTags(m[2]) || m[1], url: `${BASE_URL}/genre/${m[1]}` });
  }
  return [...genres.values()];
}

export async function getDetail(slug) {
  const { html } = await fetchHtml(`/anime/${encodeURIComponent(slug)}`);

  let schema = null;
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(m[1]);
      const graph = Array.isArray(parsed?.['@graph']) ? parsed['@graph'] : [parsed];
      const tv = graph.find((i) => i?.['@type'] === 'TVSeries' || i?.['@type'] === 'Movie');
      if (tv) { schema = tv; break; }
    } catch { /* blok JSON-LD rusak diabaikan */ }
  }

  const episodes = extractCards(html).episodes.filter((ep) => ep.slug === slug).sort((a, b) => a.episode - b.episode);
  return {
    slug,
    url: `${BASE_URL}/anime/${slug}`,
    title: schema?.name || slug,
    alternative_titles: schema?.alternateName || [],
    type: schema?.['@type'] || null,
    description: schema?.description ? decodeHtml(schema.description) : null,
    image: schema?.image?.url || schema?.image || null,
    genres: Array.isArray(schema?.genre) ? schema.genre : [],
    rating: schema?.aggregateRating?.ratingValue || null,
    rating_count: schema?.aggregateRating?.ratingCount || null,
    total_episodes: schema?.numberOfEpisodes || episodes.length,
    episodes,
  };
}

/** URL stream (MP4 gdrive, HLS .m3u8, sumber B2) untuk satu episode. */
export async function getEpisodeStreams(slug, ep) {
  const watchUrl = `${BASE_URL}/anime/${encodeURIComponent(slug)}/episode/${ep}`;
  const { html, cookie } = await fetchHtml(watchUrl);

  const optsMatch = html.match(/window\.b2PlayerOptions\s*=\s*(\{[\s\S]*?\});/);
  if (!optsMatch) throw new HttpError(404, 'No player found for this episode.');
  let opts;
  try { opts = JSON.parse(optsMatch[1]); } catch { throw new HttpError(502, 'Mirainime returned an unreadable player config.'); }

  const sig = opts?.streamTokens?.sigs?.[String(opts.currentEp || ep)];
  const exp = opts?.streamTokens?.exp;
  if (!sig || !exp) throw new HttpError(502, 'Mirainime stream token missing.');

  // Slug dari konfigurasi halaman dipakai ulang di URL; pastikan tetap slug yang aman.
  const safeSlug = /^[a-z0-9][a-z0-9._-]{0,150}$/i.test(String(opts.slug || '')) ? opts.slug : slug;
  const streamsUrl = `${BASE_URL}/anime/${encodeURIComponent(safeSlug)}/episode/${encodeURIComponent(opts.currentEp || ep)}/streams`;

  let sRes;
  try {
    sRes = await fetch(streamsUrl, {
      headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-Stream-Token': `${exp}.${sig}`, Cookie: cookie, Referer: watchUrl, 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch {
    throw new HttpError(502, 'Could not reach Mirainime.');
  }
  if (!sRes.ok) throw new HttpError(502, `Mirainime streams answered with HTTP ${sRes.status}.`);
  let streamData;
  try { streamData = await sRes.json(); } catch { throw new HttpError(502, 'Mirainime returned an invalid streams response.'); }

  return {
    slug: safeSlug,
    episode_id: opts.episodeId,
    episode_number: opts.currentEp || ep,
    title: opts.title,
    poster_url: opts.posterUrl || null,
    prev_url: opts.prevUrl || null,
    next_url: opts.nextUrl || null,
    sources: streamData.sources || [],
    gdrive_sources: streamData.gdriveSources || [],
    hls_url: streamData.hlsUrl || null,
    sprite_url: streamData.spriteUrl || null,
    episodes: opts.episodes || [],
  };
}
