// Scraper XNXX (search + detail + download). Tanpa axios: pakai fetch bawaan; parsing HTML pakai cheerio.
// Akses langsung dicoba dulu; kalau gagal, otomatis lewat proxy cadangan (uncors.netlify.app), tanpa env.
import * as cheerio from 'cheerio';
import { HttpError } from './_util.js';

const BASE = 'https://www.xnxx.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PROXY = 'https://uncors.netlify.app/?destination=';

async function getHtml(url) {
  const tries = [url, PROXY + url]; // langsung dulu, proxy sebagai cadangan
  for (const href of tries) {
    try {
      const res = await fetch(href, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(15000),
        redirect: 'follow',
      });
      if (res.status === 404) throw new HttpError(404, 'Not found on XNXX.');
      if (!res.ok) continue;
      const html = await res.text();
      if (html) return html;
    } catch (e) {
      if (e instanceof HttpError) throw e;
    }
  }
  throw new HttpError(502, 'Could not get a response from XNXX. Try again in a moment.');
}

const num = (s) => {
  const m = String(s || '').match(/([\d,]+)/);
  return m ? parseInt(m[1].replace(/,/g, ''), 10) : null;
};

export async function xnxxSearch(query, page = 1) {
  const html = await getHtml(`${BASE}/search/${encodeURIComponent(query)}/${page}`);
  const $ = cheerio.load(html);

  const results = [];
  $('div[id*="video_"]').each((_, el) => {
    const $el = $(el);
    const isChannel = $el.attr('data-is-channel') === '1';
    const link = $el.find('.thumb-under p:first-of-type a');
    const title = link.attr('title') || link.text().trim();
    const url = $el.find('.thumb-inside .thumb a').attr('href');
    const img = $el.find('.thumb-inside .thumb img');
    const uploaderUrl = isChannel ? $el.find('.uploader a').attr('href') : null;

    const metaEl = $el.find('.thumb-under p.metadata');
    const textOf = (sel) => sel.contents().filter((_, n) => n.type === 'text').map((_, n) => $(n).text().trim()).get().filter(Boolean).join('').trim();

    results.push({
      id: $el.attr('data-id'),
      eid: $el.attr('data-eid'),
      title,
      channel: isChannel ? { name: $el.find('.uploader a .name').text().trim(), url: uploaderUrl ? `${BASE}${uploaderUrl}` : null } : null,
      duration: textOf(metaEl),
      views: metaEl.find('span.right').contents().filter((_, n) => n.type === 'text').text().trim(),
      rating: metaEl.find('span.superfluous').first().text().trim(),
      resolution: textOf(metaEl.find('span.video-hd')),
      thumbnail: { cover: img.attr('data-src') || null, preview: img.attr('data-pvv') || null },
      url: url ? `${BASE}${url}` : null,
    });
  });

  const totalResults = num($('span.free-plate').attr('title'));
  const lastPage = $('div.pagination ul li a.last-page').first();
  const totalPages = lastPage.length ? parseInt(lastPage.text().trim(), 10) || null : null;
  if (totalPages && page > totalPages) throw new HttpError(404, `Page ${page} exceeds total pages (${totalPages}).`);

  return { page, totalResults, totalPages, results };
}

/** Hanya link halaman video xnxx.com (https) yang diterima, supaya endpoint tidak bisa dipakai membuka situs lain. */
export function checkXnxxUrl(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { throw new HttpError(400, 'url is not a valid link.'); }
  if (u.protocol !== 'https:' || !/^(www\.)?xnxx\.com$/i.test(u.hostname) || u.username || u.password) {
    throw new HttpError(400, 'url must be a https://www.xnxx.com/ video link.');
  }
  u.hostname = 'www.xnxx.com';
  return u.href;
}

// Ambil halaman video + helper ekstraksi html5player.*, dipakai bersama oleh detail dan download.
async function loadVideoPage(url) {
  const data = await getHtml(url);
  const $ = cheerio.load(data);
  // Semua nilai html5player.* dibaca dari seluruh HTML (selector script ke-6 di versi lama gampang patah).
  const ex = (re) => (data.match(re) || [])[1] || null;

  let conf = {};
  const confMatch = data.match(/window\.xv\.conf\s*=\s*(\{.+?\});\s*<\/script>/s);
  if (confMatch) { try { conf = JSON.parse(confMatch[1]); } catch { /* biarkan kosong */ } }
  const v = conf?.data || {};

  const low = ex(/html5player\.setVideoUrlLow\('(.*?)'\);/);
  const high = ex(/html5player\.setVideoUrlHigh\('(.*?)'\);/);
  const hls = ex(/html5player\.setVideoHLS\('(.*?)'\);/);
  if (!low && !high && !hls && !v.id_video) throw new HttpError(404, 'No video found at that link.');

  return { data, $, ex, v, low, high, hls };
}

/** Metadata saja (tanpa link video). Link unduhan ada di xnxxDownload. */
export async function xnxxDetail(url) {
  const { $, ex, v } = await loadVideoPage(url);

  const metaEl = $('#video-content-metadata');
  const metaText = metaEl.find('.clear-infobar .metadata').text();
  const durationRaw = metaText.match(/(\d+(?:h\s*)?\d*\s*min(?:\s*\d+\s*sec)?|\d+\s*sec)/i)?.[1]?.trim() || null;
  const resolutionRaw = metaText.match(/(\d{3,4}p)/i)?.[1] || null;
  const viewsRaw = metaText.match(/(\d[\d,\.]+(?:[kMB])?)\s*(?:views)?$/i)?.[1]?.trim() || metaText.match(/([\d,]+(?:\.\d+)?[kMB]?)\s*$/)?.[1]?.trim() || null;

  const tags = [];
  metaEl.find('.video-tags a.is-keyword').each((_, el) => tags.push($(el).text().trim()));

  let uploadDate = null, durationISO = null;
  const ld = $('script[type="application/ld+json"]').first().html();
  if (ld) { try { const j = JSON.parse(ld); uploadDate = j.uploadDate || null; durationISO = j.duration || null; } catch { /* abaikan */ } }

  return {
    id: String(v.id_video || ''),
    eid: v.encoded_id_video || null,
    title: ex(/html5player\.setVideoTitle\('(.*?)'\);/) || $('meta[property="og:title"]').attr('content') || null,
    uploader: { name: v.uploader || ex(/html5player\.setUploaderName\('(.*?)'\);/) || null, url: v.uploader_url ? `${BASE}${v.uploader_url}` : null },
    description: metaEl.find('.video-description').text().trim() || null,
    duration: durationRaw || durationISO || null,
    views: viewsRaw,
    resolution: resolutionRaw,
    rating: metaEl.find('#video-votes .rating-box').text().trim() || null,
    votes: { good: metaEl.find('.vote-action-good .value').text().trim() || null, bad: metaEl.find('.vote-action-bad .value').text().trim() || null },
    uploadDate,
    tags,
    thumbnail: {
      cover: ex(/html5player\.setThumbUrl\('(.*?)'\);/),
      cover169: ex(/html5player\.setThumbUrl169\('(.*?)'\);/),
      slide: ex(/html5player\.setThumbSlide\('(.*?)'\);/),
      slideBig: ex(/html5player\.setThumbSlideBig\('(.*?)'\);/),
    },
  };
}

/** Link unduhan saja: low, high, HLS. */
export async function xnxxDownload(url) {
  const { ex, v, low, high, hls } = await loadVideoPage(url);
  const resOf = (u) => u?.match(/video_(\d+p)/)?.[1] || null;
  const videos = {};
  if (low) videos[resOf(low) || 'low'] = low;
  if (high) videos[resOf(high) || 'high'] = high;
  if (hls) videos.HLS = hls;
  return {
    id: String(v.id_video || ''),
    eid: v.encoded_id_video || null,
    title: ex(/html5player\.setVideoTitle\('(.*?)'\);/),
    videos,
  };
}
