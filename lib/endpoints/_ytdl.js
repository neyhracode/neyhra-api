// Klien saveyt.net (YouTube downloader), diport dari scraper CLI ke modul server.
// Bukan endpoint (berawalan _). Dipakai oleh ytdl.js. Tanpa dependency baru (fetch bawaan Node 20+).
// Alur: GET /session -> token, POST /analyze -> jobId, poll GET /jobs/:id -> daftar format,
// lalu POST /download -> poll sampai ada downloadUrl (signed URL CloudFront, kedaluwarsa).
// Rute: langsung dulu, lalu proxy web cadangan (uncors.netlify.app, sama seperti _xnxx.js, tanpa env), lalu proxy env
// (pola _editimg.js). Kalau upstream menolak/sibuk/jaringan gagal, seluruh alur diulang lewat rute berikutnya. Isi env YTDL_PROXIES (pisah koma, http://user:pass@host:port);
// kalau kosong, memakai UNWATERMARK_PROXIES. Satu alur selalu memakai satu rute (token sesi + job terikat).
import { HttpError } from './_util.js';
import { proxyFetch, proxiesFromEnv } from './_proxy.js';

const BASE = 'https://api.saveyt.net';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
export const BUDGET_MS = 120_000; // total waktu satu request di VPS (tidak dibatasi maxDuration 60 s Vercel)

const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// kind: 'job' (video gagal diproses), 'busy' (upstream sibuk), 'timeout' (kehabisan waktu), 'network' (gagal konek), 'upstream'
export class YtdlError extends Error {
  constructor(message, kind = 'upstream', code = null) { super(message); this.kind = kind; this.code = code; }
}

export function normalizeYoutubeUrl(input) {
  let u;
  try { u = new URL(String(input).trim()); } catch { throw new HttpError(400, 'url is not a valid URL.'); }
  if (!['http:', 'https:'].includes(u.protocol) || !YT_HOSTS.has(u.hostname.toLowerCase())) {
    throw new HttpError(400, 'url must be a YouTube link (youtube.com, music.youtube.com, youtu.be).');
  }
  return u.toString();
}

const MAX_TRIES = 4; // jangan menggempur upstream yang sedang membatasi
const WEB_PROXY = 'https://uncors.netlify.app/?destination=';
export const configuredProxies = () => proxiesFromEnv('YTDL_PROXIES', 'UNWATERMARK_PROXIES');
const ROTATE_KINDS = new Set(['busy', 'upstream', 'network']); // layak dicoba lewat proxy lain

// Ringkasan respons yang gagal, untuk admin (status, Retry-After, server/CDN, potongan isi).
const describe = (res, body) => [
  `HTTP ${res.status}`,
  res.headers.get('retry-after') ? `retry-after=${res.headers.get('retry-after')}` : '',
  res.headers.get('server') ? `server=${res.headers.get('server')}` : '',
  res.headers.get('cf-ray') ? 'cf-ray=yes' : '',
  body ? `body=${JSON.stringify(body.slice(0, 160))}` : '',
].filter(Boolean).join(', ');

async function request(method, path, { auth, json, what, deadline, route }) {
  const { proxy = null, web = false, maxTries = MAX_TRIES } = route ?? {};
  const via = proxy || web;
  for (let attempt = 1; ; attempt++) {
    const left = deadline - Date.now();
    if (left < 1500) throw new YtdlError(`${what}: out of time`, 'timeout');
    let res;
    try {
      const init = {
        method,
        headers: {
          'user-agent': UA,
          origin: 'https://saveyt.net',
          referer: 'https://saveyt.net/',
          accept: 'application/json, text/plain, */*',
          ...(json ? { 'content-type': 'application/json' } : {}),
          ...(auth ? { authorization: `Bearer ${auth}` } : {}),
        },
        ...(json ? { body: JSON.stringify(json) } : {}),
      };
      const ms = Math.min(20_000, left);
      res = proxy
        ? await proxyFetch(BASE + path, { ...init, proxy, timeout: ms })
        : await fetch((web ? WEB_PROXY : '') + BASE + path, { ...init, signal: AbortSignal.timeout(ms) });
    } catch (e) {
      const timedOut = e.name === 'TimeoutError';
      throw new YtdlError(`${what}: ${timedOut ? 'request timed out' : `network error (${e.message})`}${via ? ' [via proxy]' : ''}`, timedOut && !via ? 'timeout' : 'network');
    }

    if (res.status === 200) {
      const raw = await res.text();
      try { return raw ? JSON.parse(raw) : {}; } catch { throw new YtdlError(`${what}: response is not JSON`); }
    }
    const body = (await res.text().catch(() => '')).slice(0, 300);
    if ([429, 502, 503].includes(res.status)) {
      // Hormati Retry-After. Kalau jedanya tidak muat di sisa waktu, atau sudah beberapa kali, menyerah (jangan spam).
      const ra = Number(res.headers.get('retry-after'));
      const wait = (Number.isFinite(ra) && ra > 0 ? ra : 3 * attempt) * 1000;
      if (attempt >= maxTries || deadline - Date.now() < wait + 1500) {
        throw new YtdlError(`${what}: upstream busy (${describe(res, body)}, attempts=${attempt})`, 'busy');
      }
      await sleep(wait);
      continue;
    }
    throw new YtdlError(`${what} failed: ${describe(res, body)}`);
  }
}

async function pollJob(jobId, token, deadline, route, { untilDownload = false } = {}) {
  for (;;) {
    const d = await request('GET', `/jobs/${encodeURIComponent(jobId)}`, { auth: token, what: 'job', deadline, route });
    if (d.status === 'FAILED') throw new YtdlError(`job failed: ${d.errorCode ?? ''} ${d.error ?? ''}`.trim(), 'job', d.errorCode ?? null);
    if (d.status === 'SUCCESS' && (!untilDownload || d.downloadUrl)) return d;
    if (deadline - Date.now() < 3500) throw new YtdlError(`job still ${d.status ?? 'pending'} (${d.progress ?? 0}%)`, 'timeout');
    await sleep(2000);
  }
}

function buildOptions(result) {
  const opts = [];
  for (const f of result.formats ?? []) {
    opts.push({ key: f.label, type: 'video', formatId: f.id, label: f.label, extension: f.extension, fps: f.fps ?? null, filesizeBytes: f.filesizeApprox ?? null, audioOnly: false, audioFormat: null, shownOnSite: true });
  }
  for (const f of result.m4aAudioFormats ?? []) {
    opts.push({ key: 'm4a', type: 'audio', formatId: f.id, label: `M4A ${f.label}`, extension: 'm4a', bitrateKbps: f.bitrate ?? null, filesizeBytes: f.filesizeApprox ?? null, audioOnly: true, audioFormat: 'm4a', shownOnSite: true });
  }
  const vbr = result.mp3VbrFormat;
  if (vbr) {
    opts.push({ key: 'mp3-vbr', type: 'audio', formatId: vbr.id, label: vbr.label, extension: 'mp3', filesizeBytes: vbr.filesizeApprox ?? null, audioOnly: true, audioFormat: 'mp3', shownOnSite: true });
  }
  for (const f of result.audioFormats ?? []) {
    opts.push({ key: `mp3-${Math.trunc(f.bitrate)}`, type: 'audio', formatId: f.id, label: `MP3 ${f.label} (CBR, legacy tier)`, extension: 'mp3', bitrateKbps: f.bitrate ?? null, filesizeBytes: f.filesizeApprox ?? null, audioOnly: true, audioFormat: 'm4a', shownOnSite: false });
  }
  return opts;
}

async function analyzeVia(url, deadline, route) {
  const { token } = await request('GET', '/session', { what: 'session', deadline, route });
  if (!token) throw new YtdlError('session token is empty');
  const { jobId } = await request('POST', '/analyze', { auth: token, json: { url }, what: 'analyze', deadline, route });
  if (!jobId) throw new YtdlError('analyze returned no jobId');
  const d = await pollJob(jobId, token, deadline, route);
  const raw = d.result;
  if (!raw) throw new YtdlError('analysis returned no result');
  const video = Object.fromEntries(['videoId', 'title', 'duration', 'liveStatus', 'thumbnail'].map((k) => [k, raw[k] ?? null]));
  return { video, options: buildOptions(raw), ctx: { token, jobId, route: { proxy: route.proxy, web: route.web } } };
}

/**
 * Analisis video: metadata + daftar opsi unduhan. ctx dipakai untuk requestDownload.
 * Langsung dulu, lalu proxy satu per satu kalau upstream menolak/sibuk/jaringan gagal.
 */
export async function analyzeVideo(url, deadline) {
  const proxies = configuredProxies();
  const routes = [{}, { web: true }, ...proxies.map((proxy) => ({ proxy }))]; // langsung, proxy web, proxy env
  let last = null;
  for (let i = 0; i < routes.length; i++) {
    if (i > 0 && deadline - Date.now() < 6000) break; // sisa waktu tidak cukup untuk satu alur lagi
    const more = i < routes.length - 1;
    // Masih ada rute cadangan: jangan menunggu Retry-After, langsung ganti rute.
    const route = { ...routes[i], maxTries: more ? 1 : MAX_TRIES };
    try {
      return await analyzeVia(url, deadline, route);
    } catch (e) {
      if (!(e instanceof YtdlError) || !ROTATE_KINDS.has(e.kind)) throw e;
      if (i > 0) e.message += ` [route ${i}/${routes.length - 1}${route.web ? ' web' : ''}]`;
      last = e;
    }
  }
  throw last;
}

/** Minta signed URL unduhan untuk satu opsi (lewat rute yang sama dengan analisis). */
export async function requestDownload({ token, jobId, route }, opt, deadline) {
  const payload = { jobId, formatId: opt.formatId, audioOnly: opt.audioOnly };
  if (opt.audioFormat) payload.audioFormat = opt.audioFormat;
  const resp = await request('POST', '/download', { auth: token, json: payload, what: 'download', deadline, route: { ...route, maxTries: MAX_TRIES } });
  const d = await pollJob(resp.jobId ?? jobId, token, deadline, route, { untilDownload: true });
  if (!d.downloadUrl) throw new YtdlError('downloadUrl missing from the final job');
  return d.downloadUrl;
}

/** YtdlError -> HttpError (detail asli hanya terlihat admin). */
export async function run(fn) {
  try {
    return await fn();
  } catch (e) {
    if (!(e instanceof YtdlError)) throw e;
    console.error('ytdl failed:', e.kind, e.message);
    if (e.kind === 'job') {
      throw new HttpError(400, `This video could not be processed${e.code ? ` (${String(e.code).slice(0, 40)})` : ''}. It may be private, age-restricted, live, or unavailable.`, { detail: e.message });
    }
    if (e.kind === 'busy') throw new HttpError(429, 'The YouTube downloader is busy right now. Try again later.', { detail: e.message });
    if (e.kind === 'timeout' || e.kind === 'network') throw new HttpError(504, 'The YouTube downloader took too long. Try again later.', { detail: e.message });
    throw new HttpError(502, 'YouTube downloader failed.', { detail: e.message });
  }
}
