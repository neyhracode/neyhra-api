// Scraper Otakudesu (otakudesu.blog + mirror komunitas otakudesu.natee.my.id).
// Diport dari scraper CLI tanpa dependency; pakai fetch bawaan. File berawalan "_" bukan endpoint.
//
// Dua lapis: situs asli dicoba dulu; kalau diblok (403/429/Cloudflare), error server, atau halamannya
// kosong (selector tidak cocok), otomatis pindah ke mirror (Next.js flight data). Hasil selalu membawa
// `via: 'blog' | 'mirror'`.
import { HttpError, text } from './_util.js';

const BLOG = 'https://otakudesu.blog';
const MIRROR = 'https://otakudesu.natee.my.id';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIMEOUT = 15000; // per request; dua situs x 15 dtk masih di bawah maxDuration 60 dtk

/* ---------- validasi input ---------- */

const HOST_RE = /^https?:\/\/(?:www\.)?(?:otakudesu\.[a-z]+|otakudesu\.natee\.my\.id)(?=[/?#]|$)/i;

function assertHost(s, name) {
  if (/^https?:/i.test(s) && !HOST_RE.test(s)) throw new HttpError(400, `${name} must be an otakudesu link or a slug.`);
}

/** Slug dari slug polos atau link otakudesu (/anime/<slug>, /batch/<slug>, /genres/<slug>). */
export function slugOf(v, name = 'slug') {
  const s = text(v, 300, name).trim();
  assertHost(s, name);
  const fromUrl = s.match(/\/(?:anime|episode|batch|genres?)\/([a-z0-9-]+)/i);
  const slug = fromUrl ? fromUrl[1] : s.replace(/^\/+|\/+$/g, '');
  if (!/^[a-z0-9][a-z0-9-]{0,150}$/i.test(slug)) throw new HttpError(400, `${name} is not a valid slug.`);
  return slug.toLowerCase();
}

export function genreSlug(v) {
  const s = text(v, 80, 'genre').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(s)) throw new HttpError(400, 'genre is not a valid genre slug.');
  return s;
}

/**
 * Episode bisa dirujuk dengan tiga bentuk (pakai nilai `url` dari endpoint detail):
 *   - link/path blog        .../episode/<slug-episode>   -> hanya blog
 *   - path mirror           /anime/<slug>/episodes/<N>   -> hanya mirror
 *   - ringkas               <slug-anime>/<N>             -> hanya mirror
 *   - slug episode polos    <slug-episode>               -> hanya blog
 */
export function episodeRef(v) {
  const s = text(v, 400, 'url').trim();
  assertHost(s, 'url');
  let m = s.match(/\/episode\/([a-z0-9-]+)/i);
  if (m) return { blog: `/episode/${m[1].toLowerCase()}/`, mirror: null };
  m = s.match(/\/anime\/([a-z0-9-]+)\/episodes\/(\d{1,5})/i);
  if (m) return { blog: null, mirror: `/anime/${m[1].toLowerCase()}/episodes/${m[2]}` };
  m = s.match(/^\/?([a-z0-9-]+)\/(\d{1,5})\/?$/i);
  if (m) return { blog: null, mirror: `/anime/${m[1].toLowerCase()}/episodes/${m[2]}` };
  if (/^[a-z0-9][a-z0-9-]{0,200}$/i.test(s)) return { blog: `/episode/${s.toLowerCase()}/`, mirror: null };
  throw new HttpError(400, 'url must be an episode link, "<anime-slug>/<number>" or an episode slug.');
}

/* ---------- HTTP ---------- */


async function httpGet(url) {
  let res;
  try {
    res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (e) {
    return { error: `network: ${e?.message || e}` };
  }
  const body = await res.text().catch(() => '');
  return { status: res.status, ok: res.ok, body };
}

function isBlockedPage(body) {
  const head = body.slice(0, 3000);
  return /Attention Required!\s*\|?\s*Cloudflare/i.test(body)
    || (/cloudflare|cf-chl|jschl|challenge-platform/i.test(head) && /Just a moment|Attention Required/i.test(head));
}

/**
 * Ambil + parse satu sumber data. paths = { blog, mirror } (null = situs itu tidak punya halaman ini).
 * parse = { blog(html, url) -> data, mirror(flightPayload, url) -> data }, empty(data) -> true kalau hasil kosong.
 */
async function scrape(paths, parse, empty = () => false) {
  const detail = [];
  let emptyHit = null;
  let sawGone = false;
  for (const [site, base] of [['blog', BLOG], ['mirror', MIRROR]]) {
    const path = paths[site];
    if (!path) continue;
    const r = await httpGet(base + path);
    if (r.error) { detail.push(`${site} ${r.error}`); continue; }
    if (r.status === 404) { sawGone = true; continue; }
    if (!r.ok || isBlockedPage(r.body)) { detail.push(`${site} HTTP ${r.status}`); continue; }
    let data;
    try {
      if (site === 'mirror') {
        const flight = extractFlight(r.body);
        if (!flight) { detail.push('mirror no flight data'); continue; }
        data = parse.mirror(flight, base + path);
      } else {
        data = parse.blog(r.body, base + path);
      }
    } catch (e) {
      detail.push(`${site} parse: ${e?.message || e}`);
      continue;
    }
    if (empty(data)) { emptyHit ||= { ...data, via: site }; continue; }
    return { ...data, via: site };
  }
  if (emptyHit) return emptyHit; // halaman memang kosong (mis. nomor halaman melewati batas)
  if (sawGone && !detail.length) throw new HttpError(404, 'Not found on Otakudesu.');
  throw new HttpError(502, 'Could not read Otakudesu.', { detail: detail.join('; ') });
}

/* ---------- mini DOM (tanpa cheerio) ---------- */

function decodeEntities(s = '') {
  return String(s)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}
const stripTags = (html = '') => decodeEntities(String(html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const attrOf = (tagStr, name) => {
  const m = String(tagStr).match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i'));
  return m ? decodeEntities(m[1]) : null;
};

function findTags(html, tag) {
  const out = [];
  const re = new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi');
  let m;
  while ((m = re.exec(html))) out.push({ attrs: m[1] || '', inner: m[2] });
  return out;
}

/** <tag ...> yang attribut-nya cocok classRe, lengkap dengan isi sampai penutup seimbang. */
function findBlocks(html, tag, classRe) {
  const out = [];
  const openRe = new RegExp(`<${tag}(\\s[^>]*?)>`, 'gi');
  let m;
  while ((m = openRe.exec(html))) {
    if (!classRe.test(m[1] || '')) continue;
    let depth = 1;
    const scan = new RegExp(`<${tag}(\\s[^>]*)?>|</${tag}>`, 'gi');
    scan.lastIndex = openRe.lastIndex;
    let end = html.length;
    let s;
    while ((s = scan.exec(html))) {
      if (s[0] === `</${tag}>`) depth--; else depth++;
      if (depth === 0) { end = scan.lastIndex; break; }
    }
    out.push({ attrs: m[1] || '', inner: html.slice(openRe.lastIndex, Math.max(openRe.lastIndex, end - `</${tag}>`.length)) });
  }
  return out;
}

const tagAttr = (t, name) => (t ? attrOf(`<x${t.attrs}>`, name) : null);

/** <img> tidak punya penutup, jadi findTags tidak bisa dipakai: ambil src (atau data-src) tag img pertama. */
const firstImg = (html) => {
  const m = String(html).match(/<img\b([^>]*)>/i);
  return m ? attrOf(m[0], 'data-src') || attrOf(m[0], 'src') : null;
};

export function slugFromUrl(u = '') {
  const m = String(u).match(/\/(?:anime|episode|batch|genres?)\/([a-z0-9-]+)/i);
  return m ? m[1] : null;
}

function findUl(html, classRe) {
  const openRe = /<ul([^>]*)>/gi;
  let m;
  while ((m = openRe.exec(html))) {
    if (!classRe.test(m[1])) continue;
    const close = html.indexOf('</ul>', openRe.lastIndex);
    if (close < 0) continue;
    return html.slice(openRe.lastIndex, close);
  }
  return null;
}

/* ---------- parser blog (WordPress otakudesu.blog) ---------- */

function parseVenzCard(li, kind) {
  const a = findTags(li, 'a')[0];
  const h2 = findTags(li, 'h2')[0];
  const divs = findTags(li, 'div');
  const epz = divs.find((d) => /\bepz\b/.test(d.attrs));
  const tipe = divs.find((d) => /epztipe/.test(d.attrs));
  const date = divs.find((d) => /newnime/.test(d.attrs));
  const href = tagAttr(a, 'href');
  const tipeText = tipe ? stripTags(tipe.inner) : null;
  const epNum = epz ? stripTags(epz.inner).replace(/\D/g, '') : '';
  return {
    title: stripTags(h2 ? h2.inner : (a ? a.inner : '')),
    slug: slugFromUrl(href || ''),
    url: href,
    thumbnail: firstImg(li),
    episode: epNum ? Number(epNum) : null,
    day: kind === 'ongoing' ? tipeText : null, // ongoing: hari rilis
    rating: kind !== 'ongoing' && tipeText && !Number.isNaN(parseFloat(tipeText)) ? parseFloat(tipeText) : null,
    releasedAt: date ? stripTags(date.inner) || null : null,
  };
}

const venzList = (kind) => (html) => {
  const venz = findBlocks(html, 'div', /\bvenz\b/)[0];
  return { animes: venz ? findTags(venz.inner, 'li').map((li) => parseVenzCard(li.inner, kind)).filter((c) => c.slug) : [] };
};

function parseSearchLi(li) {
  const h2 = findTags(li, 'h2')[0];
  const a = h2 ? findTags(h2.inner, 'a')[0] : null;
  let genres = [];
  let status = null;
  let rating = null;
  for (const d of findTags(li, 'div')) {
    if (!/set/.test(d.attrs)) continue;
    const label = stripTags((findTags(d.inner, 'b')[0] || {}).inner || '');
    const value = () => stripTags(d.inner.replace(/<b>[\s\S]*?<\/b>/, '')).replace(/^[\s:]+/, '');
    if (/genre/i.test(label)) genres = findTags(d.inner, 'a').map((g) => stripTags(g.inner)).filter(Boolean);
    else if (/status/i.test(label)) status = value();
    else if (/rating/i.test(label)) rating = value();
  }
  const href = tagAttr(a, 'href');
  return {
    title: a ? stripTags(a.inner) : '',
    slug: slugFromUrl(href || ''),
    url: href,
    thumbnail: firstImg(li),
    genres,
    status: status ? status.toLowerCase() : null,
    rating: rating && !Number.isNaN(parseFloat(rating)) ? parseFloat(rating) : null,
  };
}

function parseInfozingle(html) {
  const box = findBlocks(html, 'div', /infozingle/)[0];
  const out = {};
  if (!box) return { out, box: null };
  for (const p of findTags(box.inner, 'p')) {
    const t = stripTags(p.inner);
    const i = t.indexOf(':');
    if (i > 0) out[t.slice(0, i).trim().toLowerCase()] = t.slice(i + 1).trim();
  }
  return { out, box };
}

function blogDetail(html, url) {
  const title = stripTags(findTags(html, 'h1')[0]?.inner || '');
  const foto = findBlocks(html, 'div', /fotoanime/)[0];
  const { out: info, box } = parseInfozingle(html);
  const sinop = findBlocks(html, 'div', /sinopc/)[0];
  let genres = [];
  if (box) {
    for (const p of findTags(box.inner, 'p')) {
      const links = findTags(p.inner, 'a')
        .map((a) => ({ name: stripTags(a.inner), slug: slugFromUrl(tagAttr(a, 'href') || ''), url: tagAttr(a, 'href') }))
        .filter((g) => /genre/i.test(g.url || ''));
      if (links.length) { genres = links; break; }
    }
  }
  const episodes = [];
  let batchUrl = null;
  for (const b of findBlocks(html, 'div', /episodelist/)) {
    for (const li of findTags(b.inner, 'li')) {
      const a = findTags(li.inner, 'a')[0];
      if (!a) continue;
      const href = tagAttr(a, 'href') || '';
      const name = stripTags(a.inner);
      if (/batch/i.test(name) || /\/batch\//i.test(href)) { batchUrl = href; continue; }
      const date = stripTags(findTags(li.inner, 'span').pop()?.inner || '');
      episodes.push({ title: name, slug: slugFromUrl(href), url: href, uploadedAt: date || null });
    }
  }
  return {
    title,
    slug: slugFromUrl(url),
    url,
    thumbnail: foto ? firstImg(foto.inner) : null,
    japanese: info.japanese || null,
    type: info.tipe || info.type || null,
    status: (info.status || '').toLowerCase() || null,
    totalEpisode: info['total episode'] || null,
    duration: info.durasi || info.duration || null,
    studio: info.studio || info.studios || null,
    producer: info.produser || info.producer || null,
    releasedAt: info['tanggal rilis'] || info.aired || null,
    score: info.skor || info.score || null,
    genres,
    synopsis: sinop ? stripTags(sinop.inner) : null,
    episodes,
    batchUrl,
  };
}

function linksPerQuality(inner) {
  const downloads = [];
  for (const li of findTags(inner, 'li')) {
    const strong = findTags(li.inner, 'strong')[0];
    const size = findTags(li.inner, 'i')[0];
    for (const a of findTags(li.inner, 'a')) {
      downloads.push({
        quality: strong ? stripTags(strong.inner) : null,
        size: size ? stripTags(size.inner) : null,
        host: stripTags(a.inner),
        url: tagAttr(a, 'href'),
      });
    }
  }
  return downloads;
}

function blogEpisode(html, url) {
  const h1 = findTags(html, 'h1')[0];
  const kats = findBlocks(html, 'div', /kategoz/)[0];
  const spans = kats ? findTags(kats.inner, 'span') : [];
  const foto = findBlocks(html, 'div', /cukder|fotoanime/)[0];
  const dlBox = findBlocks(html, 'div', /class\s*=\s*["'][^"']*\bdownload\b/)[0];
  const mirBox = findBlocks(html, 'div', /mirrorstream/)[0];
  const mirrors = [];
  if (mirBox) {
    for (const li of findTags(mirBox.inner, 'li')) {
      const a = findTags(li.inner, 'a')[0];
      if (!a) continue;
      const raw = tagAttr(a, 'data-content');
      let meta = null;
      if (raw) { try { meta = JSON.parse(Buffer.from(raw, 'base64').toString('utf8')); } catch { meta = null; } }
      mirrors.push({ name: stripTags(a.inner), quality: meta?.q || null, raw, meta });
    }
  }
  return {
    title: h1 ? stripTags(h1.inner) : null,
    url,
    slug: slugFromUrl(url),
    postedBy: spans[0] ? stripTags(spans[0].inner).replace(/^posted by/i, '').trim() : null,
    releasedAt: spans[1] ? stripTags(spans[1].inner).replace(/^release on/i, '').trim() : null,
    thumbnail: foto ? firstImg(foto.inner) : null,
    downloads: dlBox ? linksPerQuality(dlBox.inner) : [],
    mirrors,
  };
}

function blogBatch(html, url) {
  const h1 = findTags(html, 'h1')[0];
  const box = findBlocks(html, 'div', /batchlink/)[0] || findBlocks(html, 'div', /download2/)[0];
  return { title: h1 ? stripTags(h1.inner) : null, url, slug: slugFromUrl(url), downloads: box ? linksPerQuality(box.inner) : [] };
}

/* ---------- parser mirror (Next.js flight data) ---------- */

/** Gabungkan semua self.__next_f.push([1,"..."]) jadi satu payload teks RSC. */
function extractFlight(html) {
  const chunks = [...html.matchAll(/self\.__next_f\.push\((\[1,.*?\])\)\s*<\/script>/gs)].map((m) => m[1]);
  if (!chunks.length) return null;
  let p = '';
  for (const c of chunks) {
    try {
      const arr = JSON.parse(c);
      if (typeof arr?.[1] === 'string') p += arr[1];
    } catch {
      for (const s of c.match(/"((?:[^"\\]|\\.)*)"/g) || []) p += s.slice(1, -1);
    }
  }
  return p
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}

function flightCards(p) {
  const out = [];
  const parts = p.split('"href":"');
  for (let i = 1; i < parts.length; i++) {
    const seg = '"href":"' + parts[i].slice(0, 4000);
    if (!seg.includes('"article"')) continue;
    const hrefM = seg.match(/^"href":"(\/[^"]+)"/);
    if (!hrefM || !/^\/(anime|batch)\//.test(hrefM[1])) continue;
    const srcM = seg.match(/"src":"(https:\/\/[^"]+)"/);
    const titleM = seg.match(/"h3",null,\{"className":"[^"]*","children":"([^"]{2,120})"\}/) || seg.match(/"children":"([^"]{2,120})"\}\]\]\}?\]?/);
    const badgeM = seg.match(/text-primary-foreground","children":"(Episode \d+|Eps \d+)"/);
    const badge2 = seg.match(/text-background","children":"(Ongoing|Completed|Hiatus|Pending|Airing)"/);
    const dayM = seg.match(/tabular-nums","children":"(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu)"/);
    out.push({
      title: titleM ? titleM[1] : null,
      slug: hrefM[1].split('/').pop(),
      url: hrefM[1],
      thumbnail: srcM ? srcM[1] : null,
      episode: badgeM ? Number(badgeM[1].replace(/\D/g, '')) : null,
      status: badge2 ? badge2[1].toLowerCase() : null,
      day: dayM ? dayM[1] : null,
    });
  }
  return out;
}

const mirrorCards = (p) => ({ animes: flightCards(p).filter((c) => c.url.includes('/anime/')) });

function flightDetail(p, url) {
  const title = p.match(/font-extrabold tracking-tight uppercase sm:text-3xl","children":"([^"]+)"/)?.[1] || null;
  const poster = p.match(/"poster":"(https:\/\/[^"]+)"/)?.[1] || p.match(/"src":"(https:\/\/otakudesu\.blog\/wp-content[^"]+)"/)?.[1] || null;
  const meta = {};
  for (const seg of p.split('["$","div","')) {
    if (!/^[A-Z][a-zA-Z ]{1,19}",\{"className":"p-3"/.test(seg)) continue;
    const label = seg.slice(0, seg.indexOf('",'));
    const ddAt = seg.indexOf('["$","dd",null,{');
    if (ddAt < 0) continue;
    const valM = seg.slice(ddAt).match(/"children":"([^"]*)"/);
    if (label && valM) meta[label.toLowerCase()] = valM[1];
  }
  const genres = [];
  for (const m of p.matchAll(/"href":"(\/genres\/[^"]+)","className":"chip[^"]*","children":"([^"]+)"/g)) {
    genres.push({ name: m[2], slug: m[1].split('/').pop(), url: m[1] });
  }
  const episodes = [];
  for (const m of p.matchAll(/"href":"(\/anime\/[^"]+\/episodes\/\d+)","className":"hover:bg-accent[\s\S]{0,200}?"children":"([^"]{2,120})"/g)) {
    episodes.push({ title: m[2], slug: m[1].split('/').pop(), url: m[1], uploadedAt: null });
  }
  return {
    title,
    slug: slugFromUrl(url),
    url,
    thumbnail: poster,
    japanese: meta.japanese || null,
    type: meta.type || null,
    status: (meta.status || '').toLowerCase() || null,
    totalEpisode: p.match(/"eyebrow":"(\d+) episode/)?.[1] || meta['daftar episode'] || null,
    duration: meta.duration || null,
    studio: meta.studio || null,
    producer: meta.producer || null,
    releasedAt: meta.release || null,
    score: null,
    genres,
    synopsis: p.match(/whitespace-pre-line","children":"([\s\S]{40,3000}?)"\}\]\]\}?/)?.[1] || null,
    episodes,
    batchUrl: p.match(/"href":"(\/batch\/[^"]+)"/)?.[1] || null,
  };
}

/** Link download dikelompokkan per kualitas: penanda = "children":"<q>"}] + pembuka blok berikutnya. */
function flightDownloads(p, markerSuffix) {
  const marks = [];
  for (const q of ['360p', '480p', '720p', '1080p']) {
    const needle = `"children":"${q}"}]${markerSuffix}`;
    let at = p.indexOf(needle);
    while (at >= 0) { marks.push({ q, at }); at = p.indexOf(needle, at + 1); }
  }
  marks.sort((a, b) => a.at - b.at);
  marks.push({ q: null, at: p.length });
  const downloads = [];
  for (let i = 0; i < marks.length - 1; i++) {
    const seg = p.slice(marks[i].at, marks[i + 1].at);
    const size = seg.match(/tabular-nums","children":"([0-9.]+ [GMK]B)"/)?.[1] || null;
    for (const a of seg.matchAll(/"href":"(https:\/\/link\.desustream\.com\/\?id=[^"]+)"[\s\S]{0,200}?"children":"([A-Za-z0-9]+)"/g)) {
      downloads.push({ quality: marks[i].q, size, host: a[2], url: a[1] });
    }
  }
  return downloads;
}

function flightEpisode(p, url) {
  const nav = (word) => p.match(new RegExp(`"href":"(/anime/[^"]+/episodes/\\d+)","children":\\[\\["\\$","[^\\]]*"[^"]*","aria-hidden":true\\],"${word}"`))?.[1] || null;
  const mirrors = [];
  for (const m of p.matchAll(/\{"provider":"([^"]+)","quality":"([^"]+)","content":"([^"]+)"\}/g)) {
    mirrors.push({ name: m[1], quality: m[2], raw: m[3], meta: null });
  }
  return {
    title: p.match(/"name":"([^"]{3,120})","episodeNumber"/)?.[1] || p.match(/"title":"([^"]{3,120})","initialSrc"/)?.[1] || null,
    url,
    slug: slugFromUrl(url),
    thumbnail: p.match(/"image":"(https:\/\/[^"]+)"/)?.[1] || null,
    streamUrl: p.match(/"initialSrc":"(https:\/\/[^"]+)"/)?.[1] || null,
    downloads: flightDownloads(p, ',null,["$","ul"'),
    mirrors,
    prevEpisode: nav('Sebelumnya'),
    nextEpisode: nav('Selanjutnya'),
  };
}

function flightBatch(p, url) {
  return {
    title: p.match(/font-extrabold tracking-tight uppercase sm:text-3xl","children":"([^"]+)"/)?.[1] || null,
    url,
    slug: slugFromUrl(url),
    downloads: flightDownloads(p, ',["$","span"'),
  };
}

/* ---------- API publik ---------- */

const noAnimes = (d) => !d.animes.length;

export const getOngoing = (page = 1) => scrape(
  { blog: `/ongoing-anime/page/${page}/`, mirror: `/ongoing-anime/${page}` },
  { blog: venzList('ongoing'), mirror: mirrorCards }, noAnimes,
).then((r) => ({ page, ...r }));

export const getCompleted = (page = 1) => scrape(
  { blog: `/complete-anime/page/${page}/`, mirror: `/completed-anime/${page}` },
  { blog: venzList('completed'), mirror: mirrorCards }, noAnimes,
).then((r) => ({ page, ...r }));

export const searchAnime = (q) => scrape(
  { blog: `/?s=${encodeURIComponent(q)}&post_type=anime`, mirror: `/search?q=${encodeURIComponent(q)}` },
  {
    blog: (html) => {
      const ul = findUl(html, /chivsrc/);
      const results = ul ? ul.split(/<li[^>]*>/).slice(1).map((raw) => parseSearchLi(raw.slice(0, raw.lastIndexOf('</li>') >= 0 ? raw.lastIndexOf('</li>') : raw.length))).filter((r) => r.slug) : [];
      return { results };
    },
    mirror: (p) => ({ results: flightCards(p) }),
  },
  (d) => !d.results.length,
).then((r) => ({ query: q, ...r }));

export const getGenres = () => scrape(
  { blog: '/genre-list/', mirror: '/genres' },
  {
    blog: (html) => ({
      genres: findBlocks(html, 'ul', /genrelist|genres/).flatMap((ul) => findTags(ul.inner, 'a')).map((a) => ({
        name: stripTags(a.inner), slug: slugFromUrl(tagAttr(a, 'href') || ''), url: tagAttr(a, 'href'),
      })).filter((g) => g.slug),
    }),
    mirror: (p) => ({
      genres: [...p.matchAll(/"href":"(\/genres\/[a-z0-9-]+)","className":"[^"]*","children":"([^"]+)"/g)].map((m) => ({ name: m[2], slug: m[1].split('/').pop(), url: m[1] })),
    }),
  },
  (d) => !d.genres.length,
);

export const getGenreAnimes = (genre, page = 1) => scrape(
  { blog: `/genres/${genre}/page/${page}/`, mirror: `/genres/${genre}/page/${page}` },
  { blog: venzList('genre'), mirror: mirrorCards }, noAnimes,
).then((r) => ({ genre, page, ...r }));

export const getSchedule = () => scrape(
  { blog: '/jadwal-rilis/', mirror: '/schedules' },
  {
    blog: (html) => ({
      schedule: findBlocks(html, 'div', /kglist321/).map((d) => ({
        day: stripTags(findTags(d.inner, 'h2')[0]?.inner || ''),
        animes: findTags(d.inner, 'li').map((li) => findTags(li.inner, 'a')[0]).filter(Boolean).map((a) => {
          const href = tagAttr(a, 'href');
          return { title: stripTags(a.inner), slug: slugFromUrl(href || ''), url: href };
        }),
      })),
    }),
    mirror: (p) => {
      const schedule = [];
      const parts = p.split(',"section","');
      for (let i = 1; i < parts.length; i++) {
        const day = parts[i].slice(0, 12).split('"')[0];
        if (!/^(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu|Random)$/i.test(day)) continue;
        const animes = [...parts[i].matchAll(/"href":"(\/anime\/[^"]+)","className":"[^"]*","children":"([^"]{2,100})"/g)]
          .map((a) => ({ title: a[2], slug: a[1].split('/').pop(), url: a[1] }));
        schedule.push({ day, animes });
      }
      return { schedule };
    },
  },
  (d) => !d.schedule.length,
);

export const getAnimeList = () => scrape(
  { blog: '/anime-list/', mirror: '/anime-list' },
  {
    blog: (html) => ({
      list: findBlocks(html, 'div', /az-list|azlis/).map((b) => ({
        letter: stripTags(findTags(b.inner, 'h3')[0]?.inner || ''),
        animes: findTags(b.inner, 'li').map((li) => findTags(li.inner, 'a')[0]).filter(Boolean).map((a) => {
          const href = tagAttr(a, 'href');
          return { title: stripTags(a.inner), slug: slugFromUrl(href || ''), url: href };
        }),
      })).filter((l) => l.animes.length),
    }),
    mirror: (p) => {
      const list = [];
      const re = /\[\["\$","section","([^"]{1,2})",\{"id":"huruf-[^"]+"[\s\S]*?(?=\[\["\$","section"|$)/g;
      let m;
      while ((m = re.exec(p))) {
        const animes = [...m[0].matchAll(/"href":"(\/anime\/[^"]+)","className":"[^"]*text-sm[^"]*","children":"([^"]{1,120})"/g)]
          .map((a) => ({ title: a[2], slug: a[1].split('/').pop(), url: a[1] }));
        list.push({ letter: m[1], animes });
      }
      return { list };
    },
  },
  (d) => !d.list.length,
);

export const getAnime = (slug) => scrape(
  { blog: `/anime/${slug}/`, mirror: `/anime/${slug}` },
  { blog: (html, url) => blogDetail(html, url), mirror: (p, url) => flightDetail(p, url) },
  (d) => !d.title,
);

export const getEpisode = (ref) => scrape(
  ref,
  { blog: (html, url) => blogEpisode(html, url), mirror: (p, url) => flightEpisode(p, url) },
  (d) => !d.title || (!d.downloads.length && !d.mirrors.length && !d.streamUrl),
);

export const getBatch = (slug) => scrape(
  { blog: `/batch/${slug}/`, mirror: `/batch/${slug}` },
  { blog: (html, url) => blogBatch(html, url), mirror: (p, url) => flightBatch(p, url) },
  (d) => !d.downloads.length,
);
