// Scraper HappyMod (happymod.to + mirror happymod.net): beranda, katalog, cari, detail, link unduhan.
// Diport dari engine axios ke fetch bawaan + cheerio. File berawalan "_" bukan endpoint.
import * as cheerio from 'cheerio';
import { HttpError, text } from './_util.js';

const BASE_TO = 'https://happymod.to';
const BASE_NET = 'https://happymod.net';
const TIMEOUT = 10000;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

export const CATALOG_TYPES = ['games', 'apps', 'new'];
const CATALOG_PATH = { games: 'game-mod.html', apps: 'app-mod.html', new: 'new-mod.html' };

/* ---------- HTTP ---------- */

// Hanya happymod.to / happymod.net (mencegah SSRF lewat URL buatan pemakai atau isi halaman).
const isHappymodHost = (u) => {
  try {
    const h = new URL(u).hostname.toLowerCase();
    return ['happymod.to', 'happymod.net'].some((d) => h === d || h.endsWith('.' + d));
  } catch { return false; }
};

async function request(url, opts = {}) {
  if (!isHappymodHost(url)) throw new HttpError(400, 'Only happymod.to links are supported.');
  let res;
  try {
    res = await fetch(url, { ...opts, headers: { ...HEADERS, ...(opts.headers || {}) }, signal: AbortSignal.timeout(TIMEOUT), redirect: 'follow' });
  } catch {
    throw new HttpError(502, 'Could not reach HappyMod.');
  }
  return res;
}

async function getHtml(url, { allow500 = false } = {}) {
  const res = await request(url);
  if (res.status === 404) throw new HttpError(404, 'Not found on HappyMod.');
  if (allow500 && res.status === 500) return null; // search.html membalas 500 untuk kueri tertentu
  if (!res.ok) throw new HttpError(502, `HappyMod answered with HTTP ${res.status}.`);
  return res.text();
}

/* ---------- helper ---------- */

function absUrl(href, base = BASE_TO) {
  if (!href) return '';
  if (href.startsWith('http://') || href.startsWith('https://')) return href;
  if (href.startsWith('//')) return 'https:' + href;
  if (href.startsWith('/')) return base + href;
  return base.replace(/\/$/, '') + '/' + href.replace(/^\.\//, '');
}

function parseSlugAndPkg(href) {
  if (!href) return { slug: '', packageName: '' };
  const clean = href
    .replace(/^https?:\/\/[^/]+/, '')
    .replace(/\/?(download|downloading|fast-download)\.html.*$/, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = clean.split('/').filter(Boolean);
  return { slug: clean, packageName: parts.length >= 2 ? parts[parts.length - 1] : '' };
}

/** Terima slug ("nama-mod/com.paket"), nama paket/kata kunci, atau link happymod.to. Mengembalikan string bersih. */
export function appRef(v) {
  const raw = text(v, 300, 'slug').trim();
  if (/^https?:\/\//i.test(raw)) {
    if (!isHappymodHost(raw)) throw new HttpError(400, 'slug must be a happymod.to link, a slug, or a package name.');
    return raw;
  }
  if (raw.includes('..') || !/^[A-Za-z0-9._\-/ ]+$/.test(raw)) throw new HttpError(400, 'slug has invalid characters.');
  return raw;
}

function normalizeAppUrl(slugOrUrl) {
  const raw = String(slugOrUrl).trim();
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw.replace(/\/(download|downloading)\.html.*$/, '/');
  return `${BASE_TO}/${raw.replace(/^\/+|\/+$/g, '')}/`;
}

function extractCardsFromContainer($, $container) {
  const seen = new Set();
  const items = [];
  $container.find("a[href*='-mod/']").each((_, el) => {
    const $a = $(el);
    const href = $a.attr('href') || '';
    if (!href || href.includes('happymod-app-856-8-mod') || href.endsWith('.html')) return;
    const fullUrl = absUrl(href, BASE_TO);
    if (seen.has(fullUrl)) return;
    seen.add(fullUrl);

    const { slug, packageName } = parseSlugAndPkg(href);
    const title = $a.find('p, h3, .title').first().text().trim() || $a.attr('title') || $a.find('img').attr('alt') || '';
    if (!title) return;

    const icon = $a.find('img').attr('data-src') || $a.find('img').attr('data-original') || $a.find('img').attr('src') || '';
    const rating = $a.find('.stars span, .a-search-num').first().text().trim() || null;
    const modInfo = $a.children('span').last().text().trim() || $a.find('.pdt-app-mod').text().trim() || null;
    items.push({ title, slug, packageName, url: fullUrl, icon: absUrl(icon, BASE_TO), rating, modInfo });
  });
  return items;
}

/* ---------- scraper ---------- */

/** Beranda: bagian latest / popular / featured (+ bagian lain apa adanya). */
export async function getHome() {
  const html = await getHtml(`${BASE_TO}/`);
  const $ = cheerio.load(html);
  const sections = {};
  $('section.appie-list, section.article-list-section').each((_, sec) => {
    const $sec = $(sec);
    const heading = $sec.find('h2, h3, .appie-title').first().text().trim();
    const items = extractCardsFromContainer($, $sec);
    if (!items.length) return;
    const h = heading.toLowerCase();
    const key = h.includes('latest') ? 'latest' : h.includes('popular') ? 'popular' : h.includes('video') ? 'featured'
      : h.replace(/[^a-z0-9]+/g, '_') || 'other';
    sections[key] = items;
  });
  return { source: 'happymod.to', url: `${BASE_TO}/`, latest: sections.latest || [], popular: sections.popular || [], featured: sections.featured || [], sections };
}

/** Katalog per jenis: games | apps | new. */
export async function getCatalog(type, page = 1) {
  const pageUrl = `${BASE_TO}/${CATALOG_PATH[type]}${page > 1 ? `?p=${page}` : ''}`;
  const $ = cheerio.load(await getHtml(pageUrl));
  const items = extractCardsFromContainer($, $('main, body').first());
  return { source: 'happymod.to', type, page, url: pageUrl, total: items.length, items };
}

export async function search(query, page = 1) {
  const q = String(query).trim();
  const searchUrl = `${BASE_TO}/search.html?q=${encodeURIComponent(q)}${page > 1 ? `&p=${page}` : ''}`;
  const html = await getHtml(searchUrl, { allow500: true });
  if (!html) return { source: 'happymod.to', query: q, page, url: searchUrl, total: 0, items: [] };
  const $ = cheerio.load(html);

  const seen = new Set();
  const items = [];
  $('.pdt-app-box').each((_, el) => {
    const $box = $(el);
    const $link = $box.find('a[href]').first();
    const href = $link.attr('href') || '';
    if (!href) return;
    const fullUrl = absUrl(href, BASE_TO);
    if (seen.has(fullUrl)) return;
    seen.add(fullUrl);

    const { slug, packageName } = parseSlugAndPkg(href);
    const title = $box.find('h3, .pdt-app-h3').first().text().trim() || $link.attr('title') || '';
    const icon = $box.find('img').attr('data-original') || $box.find('img').attr('data-src') || $box.find('img').attr('src') || '';
    const ratingMatch = $box.find('.a-search-num, .pdt-app-msg').text().match(/\b([0-5]\.\d)\b/);
    const modInfo = $box.find('.pdt-app-mod').text().trim() || null;
    items.push({ title, slug, packageName, url: fullUrl, icon: absUrl(icon, BASE_TO), rating: ratingMatch ? ratingMatch[1] : null, modInfo });
  });
  if (!items.length) items.push(...extractCardsFromContainer($, $('main, body').first())); // cadangan: kartu -mod/ biasa
  return { source: 'happymod.to', query: q, page, url: searchUrl, total: items.length, items };
}

/** slug / nama paket / link -> URL detail kanonik. */
async function resolveDetailUrl(ref) {
  const raw = String(ref).trim();
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.includes('/')) return normalizeAppUrl(raw);
  // search.html membalas 500 untuk nama paket bertitik; coba bagian paketnya dulu.
  const candidates = raw.includes('.')
    ? [raw.split('.').pop().replace(/pe$|apk$/i, ''), raw.split('.').slice(1).join(' ')]
    : [raw];
  let items = [];
  for (const q of candidates) {
    if (!q) continue;
    const res = await search(q);
    if (res.items.length) { items = res.items; break; }
  }
  if (!items.length) throw new HttpError(404, `App '${raw}' was not found on HappyMod.`);
  return (items.find((i) => i.packageName === raw) || items[0]).url;
}

export async function getApp(ref) {
  const detailUrl = await resolveDetailUrl(ref);
  const html = await getHtml(detailUrl);
  const $ = cheerio.load(html);

  const specs = {};
  $('table tr').each((_, tr) => {
    const $tds = $(tr).find('th, td');
    if ($tds.length >= 2) {
      const k = $tds.eq(0).text().trim().toLowerCase().replace(/\s+/g, '_');
      const v = $tds.eq(1).text().trim().replace(/\s+/g, ' ');
      if (k && v) specs[k] = v;
    }
  });

  const title = $('h1').first().clone().children().remove().end().text().trim() || specs.app_name || $('title').text().trim();

  const imgs = [];
  $("img[data-src*='git99'], img[data-original*='git99'], img[src*='git99']").each((_, img) => {
    const src = $(img).attr('data-src') || $(img).attr('data-original') || $(img).attr('src');
    if (src && !imgs.includes(src)) imgs.push(src);
  });

  const downloadRel = $("a[href*='download.html']").first().attr('href') || './download.html';
  const netHref = $("a[href*='happymod.net']").first().attr('href') || null;
  const { slug, packageName } = parseSlugAndPkg(detailUrl);

  return {
    source: 'happymod.to',
    title,
    slug,
    packageName,
    url: detailUrl,
    icon: imgs[0] || $("meta[property='og:image']").attr('content') || '',
    version: specs.version || null,
    updatedAt: specs.update_on || null,
    size: specs.size || null,
    price: specs.price || 'Free',
    rating: specs.rating || null,
    system: specs.system || null,
    modInfo: specs.mod_info || null,
    developer: specs.developer || null,
    category: specs.category || null,
    description: $("meta[name='description']").attr('content') || null,
    screenshots: imgs.slice(1),
    downloadPageUrl: absUrl(downloadRel, detailUrl),
    happymodNetUrl: netHref && isHappymodHost(netHref) ? netHref : null,
    specs,
    relatedMods: extractCardsFromContainer($, $('body')).filter((i) => i.url !== detailUrl).slice(0, 12),
  };
}

/** Link unduhan: halaman unduh, versi di happymod.net, dan APK langsung kalau bisa di-resolve. */
export async function getDownloadLinks(ref) {
  const detail = await getApp(ref);
  const result = {
    source: 'happymod.to',
    title: detail.title,
    packageName: detail.packageName,
    version: detail.version,
    size: detail.size,
    modInfo: detail.modInfo,
    detailUrl: detail.url,
    downloadPageUrl: detail.downloadPageUrl,
    happymodNetUrl: detail.happymodNetUrl,
    directApkUrl: null,
    happyModInstallerUrl: null,
    versions: [],
  };

  // 1. Halaman unduh happymod.to (hanya dibaca, reCAPTCHA tidak ditembus)
  try {
    const dlHtml = await getHtml(detail.downloadPageUrl);
    const m = dlHtml.match(/dlink\s*=\s*"([^"]+)"/);
    if (m) result.happyModInstallerUrl = m[1];
    result.recaptchaProtected = dlHtml.includes('recaptcha/api.js');
  } catch { /* tidak fatal, lanjut ke mirror */ }

  // 2. Mirror happymod.net: daftar versi + resolusi /api_v
  if (detail.happymodNetUrl) {
    try {
      const $net = cheerio.load(await getHtml(detail.happymodNetUrl));
      $net('a.download-item').each((_, el) => {
        const $el = $net(el);
        const href = absUrl($el.attr('href'), BASE_NET);
        const label = $el.find('.download-list-info div').first().text().trim() || $el.attr('title') || '';
        const modText = $el.find('.download-list-text').text().trim().replace(/\s+/g, ' ');
        if (href && isHappymodHost(href)) result.versions.push({ label, modInfo: modText || null, url: href });
      });

      const item = result.versions.find((v) => v.url.endsWith('/downloading.html')) || result.versions[0];
      if (item) {
        const ingHtml = await getHtml(item.url);
        const openData = ingHtml.match(/open_app_data\s*=\s*"([^"]+)"/);
        const dlink = ingHtml.match(/dlink\s*=\s*"([^"]+)"/);
        if (dlink && !result.happyModInstallerUrl) result.happyModInstallerUrl = dlink[1];

        if (openData) {
          const res = await request(`${BASE_NET}/api_v`, {
            method: 'POST',
            body: new URLSearchParams({ id: openData[1] }).toString(),
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: item.url, 'X-Requested-With': 'XMLHttpRequest' },
          });
          let api = null;
          try { api = await res.json(); } catch { /* bukan JSON */ }
          if (api && api.status === 1 && typeof api.url === 'string' && /^https?:\/\//i.test(api.url)) {
            try {
              const head = await fetch(api.url, { method: 'HEAD', headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(8000) });
              if (head.status >= 200 && head.status < 400) result.directApkUrl = api.url;
              else result.directApkError = `Origin server returned HTTP ${head.status}`;
            } catch (err) {
              result.directApkError = err?.message || 'Direct APK URL unreachable';
            }
          }
        }
      }
    } catch { /* tidak fatal */ }
  }
  return result;
}
