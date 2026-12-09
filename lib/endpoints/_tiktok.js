// Scraper TikTok untuk endpoint tiktok-*.js. File berawalan "_" tidak dianggap endpoint.
// Dua engine: tikwm.com (utama) dan SSR halaman web tiktok.com (cadangan, otomatis dipakai saat tikwm gagal).
// Hanya fetch bawaan Node (tanpa proxy/playwright) supaya jalan di Vercel serverless.
import { HttpError } from './_util.js';

const TIKWM = 'https://www.tikwm.com/api';
const WEB = 'https://www.tiktok.com';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIKWM_GAP = 1100; // tikwm membatasi ~1 request/detik
const TIMEOUT = 15000;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB (VPS tidak dibatasi limit 4.5 MB Vercel)

export const REGIONS = ['ID', 'US', 'SG', 'MY', 'JP', 'KR', 'TH', 'PH', 'VN', 'GB', 'DE', 'FR', 'BR', 'AU'];
export const SEARCH_TYPES = ['top', 'users', 'videos', 'photos'];
export const QUALITIES = ['hd', 'sd', 'watermarked'];
export const COVER_VARIANTS = ['static', 'origin', 'dynamic'];

export class TikTokError extends Error {
  constructor(message, code = 'TIKTOK_ERROR') {
    super(message);
    this.name = 'TikTokError';
    this.code = code;
  }
}

/* ============================== util ============================== */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => (v == null ? null : Number(String(v).replace(/\D/g, '')) || 0);
const slugify = (t) => String(t).trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-').slice(0, 90);

export function clean(text) {
  if (!text) return '';
  return String(text)
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

const videoUrl = (user, id, photo = false) => `${WEB}/@${user || 'user'}/${photo ? 'photo' : 'video'}/${id}`;
const musicPage = (title, id) => `${WEB}/music/${slugify(title || 'original-sound')}-${id}`;
const listOf = (d) => (Array.isArray(d) ? d : d?.videos || d?.users || d?.data || []);

async function request(url, { headers = {}, redirect = 'follow' } = {}) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9,id;q=0.8', ...headers },
      redirect,
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* bukan JSON */ }
    return { status: res.status, headers: res.headers, text, json, url: res.url || url };
  } catch (e) {
    const timeout = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw new TikTokError(timeout ? 'Upstream timed out.' : 'Could not reach upstream.', 'NETWORK');
  }
}

/* ============================ parsing input ============================ */

/** Kenali link/ID TikTok. Host dicek ketat (hanya tiktok.com dan subdomainnya). Null kalau bukan TikTok. */
export function parseTiktokUrl(input) {
  const s = String(input ?? '').trim();
  if (!s) return null;
  if (/^\d{15,21}$/.test(s)) return { type: 'videoId', videoId: s, url: s };

  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (host !== 'tiktok.com' && !host.endsWith('.tiktok.com')) return null;
  const path = u.pathname.replace(/\/+$/, '');
  let m;

  if ((host === 'vm.tiktok.com' || host === 'vt.tiktok.com') && (m = path.match(/^\/([\w-]+)$/))) {
    return { type: 'short', url: `https://${host}/${m[1]}` };
  }
  if ((m = path.match(/^\/t\/([\w-]+)$/))) return { type: 'short', url: `${WEB}/t/${m[1]}` };
  if ((m = path.match(/^\/@([\w.-]+)\/(video|photo)\/(\d{15,21})$/))) {
    return { type: m[2], username: m[1], videoId: m[3], url: videoUrl(m[1], m[3], m[2] === 'photo') };
  }
  if ((m = path.match(/^\/(?:v|embed\/v2)\/(\d{15,21})$/))) {
    return { type: 'video', videoId: m[1], url: videoUrl(null, m[1]) };
  }
  if ((m = (u.searchParams.get('item_id') || '').match(/^\d{15,21}$/))) {
    return { type: 'video', videoId: m[0], url: videoUrl(null, m[0]) };
  }
  if ((m = path.match(/^\/music\/([\w\-.%]+)-(\d{15,21})$/))) {
    return { type: 'music', musicId: m[2], url: `${WEB}/music/${m[1]}-${m[2]}` };
  }
  if ((m = path.match(/^\/@([\w.-]+)$/))) return { type: 'profile', username: m[1], url: `${WEB}/@${m[1]}` };
  return null;
}

/** Ikuti link pendek (vm/vt.tiktok.com, /t/) ke tujuan akhirnya. */
async function resolveShort(shortUrl) {
  const res = await request(shortUrl, { redirect: 'manual', headers: { Accept: 'text/html,*/*' } });
  let target = res.headers.get('location');
  if (!target && res.status === 200) {
    target =
      res.text.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i)?.[1] ||
      res.text.match(/property="og:url"\s+content="([^"]+)"/i)?.[1] ||
      null;
  }
  let parsed = null;
  try { parsed = target ? parseTiktokUrl(new URL(target, shortUrl).toString()) : null; } catch { /* target rusak */ }
  if (!parsed || parsed.type === 'short') throw new TikTokError('Could not resolve that short link.', 'INVALID_URL');
  return parsed;
}

/** Link/ID video atau foto -> { videoId, url, username? } (link pendek ikut di-resolve). */
async function videoRef(input) {
  let p = parseTiktokUrl(input);
  if (!p) throw new TikTokError('url must be a TikTok link or a video id.', 'INVALID_URL');
  if (p.type === 'short') p = await resolveShort(p.url);
  if (!p.videoId) throw new TikTokError('That link is not a video or photo post.', 'INVALID_URL');
  return p;
}

/** "@nama", "nama", atau link profil -> nama user yang valid. */
export function userId(input) {
  const raw = String(input ?? '').trim();
  const p = /tiktok\.com/i.test(raw) ? parseTiktokUrl(raw) : null;
  const name = (p?.username || raw).replace(/^@/, '');
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(name)) throw new TikTokError('username is not valid.', 'INVALID_INPUT');
  return name;
}

/* ============================= engine: tikwm ============================= */

let lastCall = 0;
let queue = Promise.resolve(); // semua request tikwm diantre supaya tidak kena rate limit
const variantMemo = new Map(); // varian path (dengan/tanpa "/") yang terakhir berhasil

function tikwm(path, params = {}) {
  const job = async () => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)]),
    ).toString();
    const base = path ? `${TIKWM}/${path}` : `${TIKWM}/`;
    const urls = path ? [base, `${base}/`] : [base, TIKWM];
    const memo = variantMemo.get(path);
    const order = memo && urls.includes(memo) ? [memo, ...urls.filter((x) => x !== memo)] : urls;

    let lastErr = null;
    for (const u of order) {
      const wait = TIKWM_GAP - (Date.now() - lastCall);
      if (wait > 0) await sleep(wait);
      lastCall = Date.now();

      const res = await request(qs ? `${u}?${qs}` : u, { headers: { Accept: '*/*', Referer: 'https://www.tikwm.com/' } });
      if (res.status === 403 || /Just a moment|challenge-platform|cf-challenge/i.test(res.text)) {
        lastErr = new TikTokError('TikWM blocked this request.', 'CF_CHALLENGED');
        continue;
      }
      if (!res.json) {
        lastErr = new TikTokError(`TikWM sent a non-JSON response (HTTP ${res.status}).`, 'TIKWM_BAD_RESPONSE');
        continue;
      }
      if (res.json.code !== 0) {
        const msg = clean(res.json.msg || 'unknown error');
        if (/rate|limit|too fast|frequently/i.test(msg)) {
          lastErr = new TikTokError(`TikWM: ${msg}`, 'RATE_LIMITED');
          await sleep(TIKWM_GAP);
          continue;
        }
        throw new TikTokError(`TikWM: ${msg}`, /not found|does not exist|no.*user/i.test(msg) ? 'NOT_FOUND' : 'TIKWM_API_ERROR');
      }
      variantMemo.set(path, u);
      return res.json.data;
    }
    throw lastErr || new TikTokError('TikWM failed.', 'TIKWM_API_ERROR');
  };
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

/** Ubah error "user tidak valid" dari tikwm jadi USER_NOT_FOUND (bukan alasan untuk pindah engine). */
async function asUser(uid, fn) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof TikTokError && e.code === 'TIKWM_API_ERROR' && /unique_id is invalid|not found|does not exist/i.test(e.message)) {
      throw new TikTokError(`User @${uid} not found.`, 'USER_NOT_FOUND');
    }
    throw e;
  }
}

function shapeTikwmVideo(d) {
  const username = d.author?.unique_id || d.author?.uniqueId || null;
  const id = d.id || d.video_id || d.aweme_id;
  const images = Array.isArray(d.images) ? d.images : [];
  const music = d.music_info || null;
  return {
    id,
    url: username ? videoUrl(username, id, images.length > 0) : d.share_url || null,
    title: clean(d.title || d.content_desc || ''),
    description: clean(d.content_desc || d.title || ''),
    region: d.region || null,
    duration: d.duration ?? null,
    cover: d.cover || d.origin_cover || null,
    covers: {
      static: d.cover || d.origin_cover || null,
      origin: d.origin_cover || d.cover || null,
      dynamic: d.dynamic_cover || d.ai_dynamic_cover || null,
      aiDynamic: d.ai_dynamic_cover || d.dynamic_cover || null,
    },
    author: {
      id: d.author?.id || null,
      username,
      nickname: clean(d.author?.nickname || ''),
      avatar: d.author?.avatar || null,
    },
    stats: {
      likes: d.digg_count ?? 0,
      comments: d.comment_count ?? 0,
      shares: d.share_count ?? 0,
      saves: d.collect_count ?? 0,
      downloads: d.download_count ?? 0,
      plays: d.play_count ?? 0,
    },
    music: music
      ? {
          id: music.id || null,
          title: clean(music.title || ''),
          author: clean(music.author || ''),
          album: music.album || null,
          original: !!music.original,
          duration: music.duration ?? null,
          cover: music.cover || null,
          playUrl: d.music || music.play || null,
          pageUrl: music.id ? musicPage(music.title, music.id) : null,
        }
      : null,
    downloads: {
      sd: d.play || null,
      hd: d.hdplay || null,
      watermarked: d.wmplay || null,
      sdSize: d.size ?? null,
      hdSize: d.hd_size ?? null,
      wmSize: d.wm_size ?? null,
    },
    images,
    createTime: d.create_time ?? null,
    engine: 'tikwm',
  };
}

function shapeTikwmUser(d, fallbackName) {
  const u = d?.user || d || {};
  const s = d?.stats || {};
  return {
    username: u.unique_id || u.uniqueId || fallbackName,
    nickname: clean(u.nickname || ''),
    bio: clean(u.signature || ''),
    bioLink: u.bio_link?.link || u.bioLink || null,
    following: s.followingCount ?? u.following_count ?? null,
    followers: s.followerCount ?? u.follower_count ?? null,
    likes: s.heartCount ?? s.heart ?? u.heart ?? null,
    videoCount: s.videoCount ?? u.aweme_count ?? null,
    avatar: u.avatarMedium || u.avatarLarger || u.avatar || null,
    avatarThumb: u.avatarThumb || u.avatar_thumb || null,
    verified: !!u.verified,
    private: !!(u.privateAccount ?? u.private_account),
    likesPublic: u.openFavorite ?? null,
    secUid: u.secUid || u.sec_uid || null,
    region: u.region || null,
    engine: 'tikwm',
  };
}

const basicAuthor = (a) => ({
  username: a.unique_id || a.uniqueId || null,
  nickname: clean(a.nickname || ''),
  bio: '', bioLink: null, following: null, followers: null, likes: null, videoCount: null,
  avatar: typeof a.avatar === 'string' ? a.avatar : a.avatar?.medium || a.avatar?.larger || null,
  avatarThumb: typeof a.avatar === 'string' ? a.avatar : a.avatar?.thumb || null,
  verified: !!a.verified, private: null, secUid: a.sec_uid || a.secUid || null, region: null,
  engine: 'tikwm(search)',
});

async function tikwmVideo(url, hd = true) {
  const d = await tikwm('', { url, hd: hd ? 1 : 0 });
  if (!d || (!d.id && !d.video_id)) throw new TikTokError('Video not found or already deleted.', 'VIDEO_NOT_FOUND');
  return shapeTikwmVideo(d);
}

async function tikwmUser(name) {
  const d = await asUser(name, () => tikwm('user/info', { unique_id: name }));
  const u = d?.user || d || {};
  if (!u.unique_id && !u.uniqueId && !u.nickname) throw new TikTokError(`User @${name} not found.`, 'USER_NOT_FOUND');
  return shapeTikwmUser(d, name);
}

async function tikwmPosts(name, { count = 10, cursor = 0 } = {}) {
  const d = await asUser(name, () => tikwm('user/posts', { unique_id: name, count, cursor }));
  return { videos: listOf(d).map(shapeTikwmVideo), hasMore: !!d?.hasMore, cursor: d?.cursor ?? null, engine: 'tikwm' };
}

async function tikwmTab(name, tab, { count = 10, cursor = 0 } = {}) {
  const d = await asUser(name, () => tikwm(tab === 'liked' ? 'user/favorite' : 'user/reposts', { unique_id: name, count, cursor }));
  const items = listOf(d);
  if (tab === 'liked' && !items.length) {
    let open = null;
    try { open = !!(await tikwm('user/info', { unique_id: name }))?.user?.openFavorite; } catch { /* abaikan */ }
    if (open === false) throw new TikTokError(`@${name} keeps liked videos private.`, 'LIKES_NOT_PUBLIC');
  }
  return { videos: items.map(shapeTikwmVideo), hasMore: !!d?.hasMore, cursor: d?.cursor ?? null, engine: 'tikwm' };
}

async function tikwmSearchUsers(query, count, enrich) {
  const out = [];
  const seen = new Set();
  const push = (u) => {
    const k = u?.username?.toLowerCase();
    if (k && !seen.has(k)) { seen.add(k); out.push(u); }
  };
  const q = String(query).trim();
  const bare = q.replace(/^@/, '');
  if (/^[A-Za-z0-9._]{2,30}$/.test(bare)) { try { push(await tikwmUser(bare)); } catch { /* lanjut */ } }

  let searchErr = null;
  try {
    const d = await tikwm('feed/search', { keywords: q, search_type: 1, count: Math.max(count * 3, 20), cursor: 0 });
    for (const it of listOf(d)) {
      if (out.length >= count) break;
      const a = it?.author;
      const name = a?.unique_id || a?.uniqueId;
      if (!name || seen.has(name.toLowerCase())) continue;
      if (enrich) { try { push(await tikwmUser(name)); } catch { push(basicAuthor(a)); } }
      else push(basicAuthor(a));
    }
  } catch (e) {
    searchErr = e;
  }
  if (!out.length) {
    if (searchErr && searchErr.code !== 'TIKWM_API_ERROR') throw searchErr;
    throw new TikTokError('No matching accounts.', 'USERS_UNAVAILABLE');
  }
  return out.slice(0, count);
}

async function tikwmSearch(query, { type, count, cursor = 0, enrich = true }) {
  if (type === 'users') return { type, query, users: await tikwmSearchUsers(query, count, enrich), engine: 'tikwm' };

  const d = await tikwm('feed/search', { keywords: query, search_type: type === 'photos' ? 4 : 1, count, cursor });
  const items = listOf(d);

  if (type === 'photos') { // hasil foto dari tikwm tidak lengkap: lengkapi satu-satu
    const photos = [];
    for (const c of items.filter((x) => (x.duration ?? -1) === 0).slice(0, 6)) {
      const user = c.author?.unique_id || c.author?.uniqueId;
      const id = c.video_id || c.id || c.aweme_id;
      if (!user || !id) continue;
      try {
        const full = await tikwm('', { url: videoUrl(user, id, true), hd: 1 });
        if (Array.isArray(full?.images) && full.images.length) photos.push(shapeTikwmVideo(full));
      } catch { /* lewati */ }
    }
    if (!photos.length) throw new TikTokError('No photo posts found for that query.', 'SEARCH_EMPTY');
    return { type, query, videos: photos, engine: 'tikwm(enrich)' };
  }
  return { type, query, videos: items.map(shapeTikwmVideo), hasMore: !!d?.hasMore, cursor: d?.cursor ?? null, engine: 'tikwm' };
}

async function tikwmMusic(url) {
  const d = await tikwm('music/info', { url });
  if (!d) throw new TikTokError('Music not found.', 'NOT_FOUND');
  return {
    id: d.id || null,
    title: clean(d.title || ''),
    author: clean(d.author || ''),
    album: d.album || null,
    original: !!d.original,
    duration: d.duration ?? null,
    cover: d.cover || null,
    playUrl: d.play_url || d.play || null,
    pageUrl: d.id ? musicPage(d.title, d.id) : url,
    engine: 'tikwm',
  };
}

/* ============================ engine: web (SSR) ============================ */

async function webPage(path) {
  const res = await request(`${WEB}${path}`, {
    headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', Referer: `${WEB}/` },
  });
  if (res.status >= 400) throw new TikTokError(`TikTok answered HTTP ${res.status}.`, 'WEB_HTTP_ERROR');

  let finalPath = '';
  try { finalPath = new URL(res.url).pathname; } catch { /* abaikan */ }
  const wanted = path.split('?')[0];
  if (/^\/(?:[a-z]{2}\/)?(?:about|login)\/?$/i.test(finalPath) && !finalPath.includes(wanted)) {
    throw new TikTokError('TikTok redirected this request to a login or geo wall.', 'WEB_BLOCKED');
  }
  const m = res.text.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) {
    if (/Please wait|Something went wrong|verify/i.test(res.text.slice(0, 4000))) {
      throw new TikTokError('TikTok served a captcha or wall page.', 'WEB_BLOCKED');
    }
    throw new TikTokError('TikTok page has no readable data.', 'WEB_NO_DATA');
  }
  try {
    return { json: JSON.parse(m[1]), finalUrl: res.url };
  } catch {
    throw new TikTokError('TikTok page data is broken.', 'WEB_PARSE_ERROR');
  }
}

function collect(json, test, keyOf) {
  const out = [];
  const seen = new Set();
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(visit); return; }
    if (test(n)) {
      const k = keyOf(n);
      if (!seen.has(k)) { seen.add(k); out.push(n); }
    }
    Object.values(n).forEach(visit);
  };
  visit(json);
  return out;
}

const collectVideos = (json) =>
  collect(json, (n) => typeof n.id === 'string' && /^\d{15,21}$/.test(n.id) && typeof n.author?.uniqueId === 'string', (n) => n.id);
const collectUsers = (json) =>
  collect(
    json,
    (n) => typeof n.uniqueId === 'string' && n.uniqueId && (n.stats || n.signature !== undefined) && typeof n.nickname === 'string',
    (n) => n.uniqueId,
  );

function shapeWebVideo(it) {
  const images = [];
  for (const im of it.imagePost?.images || []) {
    const u = im?.imageURL?.urlList?.[0] || im?.imageURL?.url;
    if (u) images.push(u);
  }
  const st = it.stats || it.statsV2 || {};
  const v = it.video || {};
  const m = it.music || {};
  return {
    id: it.id,
    url: videoUrl(it.author?.uniqueId, it.id, images.length > 0),
    title: clean(it.desc || ''),
    description: clean(it.desc || ''),
    region: null,
    duration: v.duration ?? m.duration ?? null,
    cover: v.cover || v.dynamicCovers?.[0] || v.originCover || null,
    covers: {
      static: v.cover || v.originCover || null,
      origin: v.originCover || v.cover || null,
      dynamic: v.dynamicCovers?.[0] || v.aiDynamicCover?.[0] || null,
      aiDynamic: v.aiDynamicCover?.[0] || v.dynamicCovers?.[0] || null,
    },
    author: {
      id: it.author?.id || null,
      username: it.author?.uniqueId || null,
      nickname: clean(it.author?.nickname || ''),
      avatar: it.author?.avatarLarger || it.author?.avatarMedium || it.author?.avatarThumb || null,
    },
    stats: {
      likes: num(st.diggCount),
      comments: num(st.commentCount),
      shares: num(st.shareCount),
      saves: num(st.collectCount ?? st.favouriteCountForFriends ?? 0),
      downloads: num(st.downloadCount ?? 0),
      plays: num(st.playCount),
    },
    music: m.id
      ? {
          id: m.id,
          title: clean(m.title || ''),
          author: clean(m.authorName || ''),
          album: m.album || null,
          original: !!m.original,
          duration: m.duration ?? null,
          cover: m.coverLarge || m.coverMedium || null,
          playUrl: m.playUrl || null,
          pageUrl: musicPage(m.title, m.id),
        }
      : null,
    downloads: {
      sd: v.playAddr || v.downloadAddr || null,
      hd: v.bitwiseApiAddress || v.playAddr || null,
      watermarked: v.downloadAddr || null,
      sdSize: null, hdSize: null, wmSize: null,
    },
    images,
    createTime: it.createTime ?? null,
    engine: 'web',
  };
}

const shapeWebUser = (u) => {
  const s = u.stats || {};
  return {
    username: u.uniqueId,
    nickname: clean(u.nickname || ''),
    bio: clean(u.signature || ''),
    bioLink: u.bioLink?.link || null,
    following: num(s.followingCount),
    followers: num(s.followerCount),
    likes: num(s.heartCount ?? s.heart),
    videoCount: num(s.videoCount),
    avatar: u.avatarLarger || u.avatarMedium || null,
    avatarThumb: u.avatarThumb || null,
    verified: !!u.verified,
    private: !!u.privateAccount,
    secUid: u.secUid || null,
    region: u.region || null,
    engine: 'web',
  };
};

const web = {
  async video(ref) {
    const { json } = await webPage(new URL(ref.url.startsWith('http') ? ref.url : videoUrl(null, ref.videoId)).pathname);
    const all = collectVideos(json);
    const hit = all.find((v) => v.id === ref.videoId) || all[0];
    if (!hit) throw new TikTokError('Video not found on the page.', 'VIDEO_NOT_FOUND');
    return shapeWebVideo(hit);
  },

  async user(name) {
    const { json } = await webPage(`/@${encodeURIComponent(name)}`);
    const users = collectUsers(json);
    const hit = users.find((u) => u.uniqueId.toLowerCase() === name.toLowerCase()) || users[0];
    if (!hit) throw new TikTokError(`User @${name} not found.`, 'USER_NOT_FOUND');
    return { ...shapeWebUser(hit), videos: collectVideos(json).map(shapeWebVideo) };
  },

  async posts(name, { count = 10 } = {}) {
    const u = await this.user(name);
    return { videos: u.videos.slice(0, count), hasMore: false, cursor: null, engine: 'web' };
  },

  async tab(name, tab, { count = 10 } = {}) {
    const { json, finalUrl } = await webPage(`/@${encodeURIComponent(name)}/${tab}`);
    const final = String(finalUrl || '').split('?')[0].replace(/\/+$/, '');
    const locked = tab === 'liked' ? 'LIKES_NOT_PUBLIC' : 'REPOSTS_UNAVAILABLE';
    if (finalUrl && !final.endsWith(`/${tab}`)) throw new TikTokError(`The ${tab} tab of @${name} is not available.`, locked);

    let videos = collectVideos(json).map(shapeWebVideo);
    const own = (v) => (v.author?.username || '').toLowerCase() === name.toLowerCase();
    if (tab === 'liked') {
      if (videos.length && videos.every(own)) throw new TikTokError(`Liked videos of @${name} are not public.`, 'LIKES_NOT_PUBLIC');
    } else {
      videos = videos.filter((v) => !own(v));
    }
    if (!videos.length) {
      throw new TikTokError(`No ${tab} data for @${name} (private, or loaded by JavaScript).`, tab === 'liked' ? 'LIKES_UNAVAILABLE' : 'REPOSTS_UNAVAILABLE');
    }
    return { videos: videos.slice(0, count), hasMore: false, cursor: null, engine: 'web' };
  },

  async search(query, { type }) {
    const q = encodeURIComponent(query);
    const path = { top: `/search?q=${q}`, users: `/search/user?q=${q}`, videos: `/search/video?q=${q}`, photos: `/search/photo?q=${q}` }[type];
    const { json } = await webPage(path);
    const users = collectUsers(json).map(shapeWebUser);
    const videos = collectVideos(json).map(shapeWebVideo);
    return {
      type,
      query,
      users: type === 'users' || type === 'top' ? users : [],
      videos: type === 'photos' ? videos.filter((v) => v.images.length) : videos,
      engine: 'web',
    };
  },

  async music(ref) {
    const { json } = await webPage(new URL(ref.url).pathname);
    const scope = json.__DEFAULT_SCOPE__?.['webapp.music-detail'];
    let m = scope?.musicInfo?.music || scope?.musicDetail?.music || null;
    if (!m) {
      const found = collectVideos(json).map((v) => v.music).filter(Boolean);
      m = found.find((x) => String(x.id) === ref.musicId) || found[0] || null;
    }
    if (!m) throw new TikTokError('Music not found on the page.', 'NOT_FOUND');
    return {
      id: m.id || ref.musicId,
      title: clean(m.title || ''),
      author: clean(m.authorName || ''),
      album: m.album || null,
      original: !!m.original,
      duration: m.duration ?? null,
      cover: m.coverLarge || null,
      playUrl: m.playUrl || null,
      pageUrl: musicPage(m.title, m.id || ref.musicId),
      engine: 'web',
    };
  },
};

/* ============================ failover ============================ */

const TIKWM_FAILS = [
  'CF_CHALLENGED', 'TIKWM_API_ERROR', 'TIKWM_BAD_RESPONSE', 'RATE_LIMITED', 'NETWORK',
  'USERS_UNAVAILABLE', 'SEARCH_EMPTY', 'LIKES_UNAVAILABLE', 'REPOSTS_UNAVAILABLE',
];
const WEB_FAILS = [...TIKWM_FAILS, 'WEB_BLOCKED', 'WEB_HTTP_ERROR', 'WEB_NO_DATA', 'WEB_PARSE_ERROR'];

async function withFallback(label, primary, secondary) {
  try {
    return await primary();
  } catch (e) {
    if (!(e instanceof TikTokError) || !TIKWM_FAILS.includes(e.code)) throw e;
    try {
      return await secondary();
    } catch (e2) {
      if (e2 instanceof TikTokError && WEB_FAILS.includes(e2.code)) {
        throw new TikTokError(`${label}: both engines failed (${e.code}, ${e2.code}). Try again shortly.`, 'ALL_ROUTES_FAILED');
      }
      throw e2;
    }
  }
}

/* ============================ API publik ============================ */

export async function getVideo(input, { hd = true } = {}) {
  const ref = await videoRef(input);
  const video = await withFallback('video', () => tikwmVideo(ref.url, hd), () => web.video(ref));
  if (ref.url !== String(input).trim() && /^https?:/i.test(String(input))) video.resolvedFrom = String(input).trim();
  return video;
}

export async function getComments(input, { count = 20, cursor = 0 } = {}) {
  const ref = await videoRef(input);
  const d = await tikwm('comment/list', { url: ref.url, count, cursor });
  const comments = (d?.comments || []).map((c) => ({
    id: c.id,
    text: clean(c.text || ''),
    likes: c.digg_count ?? 0,
    replies: c.reply_total ?? 0,
    createTime: c.create_time ?? null,
    user: {
      username: c.user?.unique_id || null,
      nickname: clean(c.user?.nickname || ''),
      avatar: c.user?.avatar || null,
      verified: !!c.user?.verified,
      followers: c.user?.follower_count ?? null,
    },
    images: Array.isArray(c.images) ? c.images : [],
  }));
  return { videoId: ref.videoId, total: d?.total ?? comments.length, hasMore: !!d?.has_more, cursor: d?.cursor ?? cursor + count, comments };
}

export async function getFeed({ region = 'ID', count = 10 } = {}) {
  const retryable = ['TIKWM_API_ERROR', 'RATE_LIMITED', 'TIKWM_BAD_RESPONSE'];
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      const d = await tikwm('feed/list', { region, count });
      if (Array.isArray(d) && d.length) return { region, videos: d.map(shapeTikwmVideo) };
    } catch (e) {
      if (!retryable.includes(e.code)) throw e;
      lastErr = e;
    }
    await sleep(1500);
  }
  if (lastErr) throw lastErr;
  throw new TikTokError(`The feed for region ${region} is empty. Try another region.`, 'EMPTY_FEED');
}

export async function search(query, { type = 'top', count = 10, cursor = 0, users = 3, videos = 5, enrich = true } = {}) {
  if (type === 'top') {
    const [u, v] = await Promise.allSettled([
      search(query, { type: 'users', count: users * 2, enrich: false }),
      search(query, { type: 'videos', count: videos * 2 }),
    ]);
    const userList = u.status === 'fulfilled' ? u.value.users : [];
    const videoList = v.status === 'fulfilled' ? v.value.videos : [];
    if (!userList.length && !videoList.length) {
      throw new TikTokError('No users or videos found (or this server is blocked by TikTok).', 'SEARCH_EMPTY');
    }
    return { type, query, users: userList.slice(0, users), videos: videoList.slice(0, videos), engine: 'tikwm+web' };
  }
  return withFallback(`search(${type})`, () => tikwmSearch(query, { type, count, cursor, enrich }), () => web.search(query, { type }));
}

export async function getUser(input, { videos = 0 } = {}) {
  const name = userId(input);
  const info = await withFallback('user', () => tikwmUser(name), () => web.user(name));
  if (videos > 0 && !info.videos?.length) {
    try { info.videos = (await getUserVideos(name, { count: videos })).videos; } catch { /* profil tetap dikirim */ }
  } else if (info.videos) {
    info.videos = info.videos.slice(0, videos);
  }
  return info;
}

export const getUserVideos = (input, opts = {}) => {
  const name = userId(input);
  return withFallback('videos', () => tikwmPosts(name, opts), () => web.posts(name, opts));
};
export const getUserReposts = (input, opts = {}) => {
  const name = userId(input);
  return withFallback('reposts', () => tikwmTab(name, 'reposts', opts), () => web.tab(name, 'reposts', opts));
};
export const getUserLiked = (input, opts = {}) => {
  const name = userId(input);
  return withFallback('liked', () => tikwmTab(name, 'liked', opts), () => web.tab(name, 'liked', opts));
};

/** Info musik dari link musik, atau dari video (link/ID video). */
export async function getMusic(input) {
  const p = parseTiktokUrl(input);
  if (p?.type === 'music') return withFallback('music', () => tikwmMusic(p.url), () => web.music(p));
  const video = await getVideo(input);
  if (!video.music) throw new TikTokError('That video has no music data.', 'NOT_FOUND');
  return { ...video.music, videoUrl: video.url, engine: 'video->music' };
}

function pickCover(video, variant) {
  if (video.images?.length && variant !== 'dynamic') return { url: video.images[0], source: 'photo' };
  const order = {
    static: ['static', 'origin', 'aiDynamic', 'dynamic'],
    origin: ['origin', 'static', 'aiDynamic', 'dynamic'],
    dynamic: ['dynamic', 'aiDynamic', 'static', 'origin'],
  }[variant] || ['static'];
  for (const k of order) if (video.covers?.[k]) return { url: video.covers[k], source: k };
  return video.cover ? { url: video.cover, source: 'cover' } : { url: null, source: null };
}

export async function getThumbnail(input, { variant = 'static' } = {}) {
  const video = await getVideo(input);
  const picked = pickCover(video, variant);
  if (!picked.url) throw new TikTokError('This post has no thumbnail.', 'NOT_FOUND');
  return {
    videoId: video.id,
    videoUrl: video.url,
    title: video.title,
    author: video.author?.username || null,
    isPhoto: video.images.length > 0,
    variant,
    url: picked.url,
    source: picked.source,
    urls: {
      static: video.covers?.static || video.cover || null,
      origin: video.covers?.origin || null,
      dynamic: video.covers?.dynamic || null,
      aiDynamic: video.covers?.aiDynamic || null,
      photo: video.images[0] || null,
    },
    engine: video.engine,
  };
}

/** Avatar dari username, link profil, atau link/ID video. */
export async function getAvatar(input) {
  const p = parseTiktokUrl(input);
  let user = null;
  if (p && p.type !== 'profile') {
    const v = await getVideo(input);
    user = { username: v.author?.username, avatar: v.author?.avatar, avatarThumb: null };
  } else {
    user = await getUser(input, { videos: 0 });
  }
  const url = user.avatar || user.avatarThumb;
  if (!url) throw new TikTokError('Avatar is not available.', 'NOT_FOUND');
  return { username: user.username || null, url, thumb: user.avatarThumb || null };
}

/** Link unduhan video (atau error PHOTO_POST kalau ini postingan foto). */
export async function getDownload(input, { quality = 'hd' } = {}) {
  const video = await getVideo(input);
  const d = video.downloads;
  const url = d[quality] || d.hd || d.sd || d.watermarked;
  if (!url) {
    if (video.images.length) throw new TikTokError('This is a photo post. Use /downloader/tiktok/images instead.', 'PHOTO_POST');
    throw new TikTokError('No download link is available for this video.', 'DOWNLOAD_FAILED');
  }
  const used = d[quality] ? quality : d.hd ? 'hd' : d.sd ? 'sd' : 'watermarked';
  return {
    id: video.id,
    url: video.url,
    title: video.title,
    duration: video.duration,
    author: video.author,
    stats: video.stats,
    quality: used,
    download: url,
    downloads: d,
    cover: video.cover,
    music: video.music,
    engine: video.engine,
  };
}

export async function getImages(input) {
  const video = await getVideo(input);
  if (!video.images.length) throw new TikTokError('That post has no photos (it is a video).', 'NOT_FOUND');
  return { id: video.id, url: video.url, title: video.title, author: video.author, count: video.images.length, images: video.images, engine: video.engine };
}

export async function getAudio(input) {
  const music = await getMusic(input);
  if (!music.playUrl) throw new TikTokError('No audio link is available for this music.', 'DOWNLOAD_FAILED');
  return music;
}

/* ============================ ambil file gambar ============================ */

function sniffImage(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return ['image/jpeg', 'jpg'];
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return ['image/webp', 'webp'];
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString('ascii') === 'PNG') return ['image/png', 'png'];
  return null;
}

/** Unduh gambar (cover/avatar) dari URL hasil scraping, maks 4 MB, dikembalikan sebagai respons biner. */
export async function fetchImage(url) {
  let u;
  try { u = new URL(url); } catch { throw new TikTokError('Image URL is invalid.', 'DOWNLOAD_FAILED'); }
  if (u.protocol !== 'https:') throw new TikTokError('Image URL must use https.', 'DOWNLOAD_FAILED');

  let res;
  try {
    res = await fetch(u.href, { headers: { 'User-Agent': UA, Referer: `${WEB}/` }, signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw new TikTokError('Could not download the image.', 'DOWNLOAD_FAILED');
  }
  if (!res.ok) throw new TikTokError(`Image host answered HTTP ${res.status}.`, 'DOWNLOAD_FAILED');
  if (Number(res.headers.get('content-length') || 0) > MAX_IMAGE_BYTES) {
    throw new TikTokError('Image is larger than 4 MB. Use the link instead of file=true.', 'TOO_LARGE');
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_IMAGE_BYTES) throw new TikTokError('Image is larger than 4 MB. Use the link instead of file=true.', 'TOO_LARGE');
  const sniffed = sniffImage(buffer);
  return { binary: buffer, contentType: sniffed ? sniffed[0] : res.headers.get('content-type') || 'application/octet-stream' };
}

/* ============================ error -> HTTP ============================ */

const STATUS = {
  INVALID_INPUT: 400, INVALID_URL: 400, PHOTO_POST: 400,
  NOT_FOUND: 404, USER_NOT_FOUND: 404, VIDEO_NOT_FOUND: 404,
  LIKES_NOT_PUBLIC: 403, TOO_LARGE: 413,
};

/** Bungkus pemanggilan scraper: TikTokError -> HttpError dengan status yang pas. */
export async function run(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e instanceof TikTokError) {
      const status = STATUS[e.code] || 502;
      if (status === 502) console.error(`tiktok ${e.code}:`, e.message);
      throw new HttpError(status, e.message);
    }
    console.error('tiktok failed:', e && e.message);
    throw new HttpError(502, 'Could not read TikTok right now. Try again in a moment.');
  }
}
