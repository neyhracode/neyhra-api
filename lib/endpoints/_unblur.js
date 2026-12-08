// Klien unblurimage.ai (API gateway api.unwatermark.ai), diport dari scraper CLI ke modul server.
// Bukan endpoint (berawalan _). Dipakai oleh unblur.js.
// Kuota anonim 3 gambar/hari per IP-family (IPv4 & IPv6 = pool terpisah).
// Fallback berlapis: service chain (image-deblur → text-enhancer → blur-remover) × rotasi serial × family IPv4/IPv6.
// Env opsional: UNBLUR_PROXIES (pisah koma, http://user:pass@host:port) untuk rotasi proxy saat kuota habis.
import crypto from 'node:crypto';
import https from 'node:https';
import http from 'node:http';
import tls from 'node:tls';

const SITE_URL = 'https://unblurimage.ai';
const API_BASE = 'https://api.unwatermark.ai/api';
const PRODUCT_CODE = '067003';
const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36';

export const MAX_UPLOAD = 3 * 1024 * 1024; // 3 MB per gambar (batas payload Vercel)
export const VALID_RESOLUTIONS = ['2K', '4K', '8K'];
export const DEFAULT_RESOLUTION = '2K';
export const UPSCALE = 4;

export const SERVICES = [
  { nama: 'image-deblur',   createJob: '/web/unblurimage/v1/image-deblur/create-job',   getJob: '/web/unblurimage/v1/image-deblur/get-job',   usageStatus: '/web/unblurimage/v1/image-deblur/usage-status' },
  { nama: 'text-enhancer',  createJob: '/web/unblurimage/v1/text-enhancer/create-job',  getJob: '/web/unblurimage/v1/text-enhancer/get-job',  usageStatus: '/web/unblurimage/v1/text-enhancer/usage-status' },
  { nama: 'blur-remover',   createJob: '/web/unblurimage/v1/blur-remover/create-job',   getJob: '/web/unblurimage/v1/blur-remover/get-job',   usageStatus: '/web/unblurimage/v1/blur-remover/usage-status' },
];

const CFG = {
  timeouts: { create: 120000, poll: 30000, download: 180000 },
  poll: { intervalMs: 5000, firstDelayMs: 3000, maxDurationMs: 15 * 60 * 1000, maxPollFail: 5, retriesCreate: 3 },
  netFamilies: [4, 6],
};

const KODE_OK = [100000, 200, 300000, 300007];
const KODE_GAGAL = {
  300001: 'TASK_CREATE_FAILURE', 300008: 'TASK_FAILURE', 300003: 'CONTENT_VIOLATION',
  300023: 'CONTENT_VIOLATION_COMMUNITY', 400000: 'FAILURE', 400301: 'PARAM_ERROR',
  400201: 'TASK_TIMEOUT', 500000: 'SYSTEM_ERROR',
};
const KODE_KUOTA = {
  300017: 'FREE_TIMES_NOT_ENOUGH', 300021: 'FREE_TIMES_EXHAUSTED',
  300018: 'CREDITS_NOT_ENOUGH', 300002: 'CREDITS_EXHAUSTED',
};

export class UnblurError extends Error {
  constructor(message, status = 502, code = null, jobId = null) {
    super(message); this.status = status; this.code = code; this.jobId = jobId;
  }
}

const statusFor = (code) => (KODE_KUOTA[code] ? 429 : code === 400301 ? 400 : code === 400201 ? 504 : 502);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
export const configuredProxies = () => String(process.env.UNBLUR_PROXIES || '').split(',').map((s) => s.trim()).filter(Boolean);

const sleep = delay;
const log = (m) => { if (process.env.UNBLUR_DEBUG) console.error(`[unblur] ${m}`); };

// ---------- Fingerprint (meniru UV() situs) ----------
export function buildProductSerial() {
  const raw = [UA, 'id-ID', '1080x2400', new Date().getTimezoneOffset(), 'Android', Math.random().toFixed(12)].join('|');
  let o = 0;
  for (let i = 0; i < raw.length; i++) o = ((o << 5) - o + raw.charCodeAt(i)) | 0;
  return Math.abs(o).toString(36);
}

function apiHeaders(serial) {
  return {
    'user-agent': UA,
    accept: 'application/json',
    'product-code': PRODUCT_CODE,
    'product-serial': serial,
    origin: SITE_URL,
    referer: SITE_URL + '/',
  };
}

// ---------- Deteksi format gambar ----------
export function sniffType(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.length >= 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  if (buf.length >= 12 && buf.subarray(4, 8).toString() === 'ftyp') return 'heic';
  return 'jpg';
}

function pngDims(buf) {
  if (buf.length < 33) return null;
  try { return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }; } catch { return null; }
}
function jpegDims(buf) {
  try {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      const len = buf.readUInt16BE(i + 2);
      if (len <= 1) break;
      i += 2 + len;
    }
  } catch {}
  return null;
}
function webpDims(buf) {
  try {
    const fmt = buf.subarray(12, 16).toString();
    if (fmt === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (fmt === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (fmt === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
    }
  } catch {}
  return null;
}
export function dimsOf(buf, fmt) {
  const d = fmt === 'png' ? pngDims(buf) : fmt === 'jpg' ? jpegDims(buf) : webpDims(buf);
  return d && d.width > 0 && d.height > 0 ? d : null;
}

// ---------- Agent (family bind + proxy) ----------
function agentFor(fam) {
  if (Math.abs(Number(fam)) !== 4 && Math.abs(Number(fam)) !== 6) return undefined;
  return new https.Agent({ family: Number(fam), keepAlive: false });
}

class ProxyAgent extends https.Agent {
  constructor(proxy) { super({ keepAlive: false }); this.proxy = new URL(proxy); }
  createConnection(options, callback) {
    const p = this.proxy;
    const host = options.host || options.hostname;
    const port = options.port || 443;
    const headers = { host: `${host}:${port}` };
    if (p.username) headers['proxy-authorization'] = `Basic ${Buffer.from(`${decodeURIComponent(p.username)}:${decodeURIComponent(p.password)}`).toString('base64')}`;
    const req = (p.protocol === 'https:' ? https : http).request({
      host: p.hostname, port: p.port || (p.protocol === 'https:' ? 443 : 80),
      method: 'CONNECT', path: `${host}:${port}`, headers, timeout: 15000,
    });
    req.on('connect', (res, socket) => {
      if (res.statusCode !== 200) { socket.destroy(); callback(new Error(`Proxy CONNECT ${res.statusCode}`)); return; }
      const t = tls.connect({ socket, servername: host }, () => callback(null, t));
      t.on('error', callback);
    });
    req.on('error', callback);
    req.on('timeout', () => req.destroy(new Error('Proxy timeout')));
    req.end();
  }
}

// ---------- HTTP request (fetch + family/proxy) ----------
async function request(url, { method = 'GET', headers = {}, body = null, family = null, proxy = null, timeout = 60000 } = {}) {
  const u = new URL(url.startsWith('http') ? url : API_BASE + url);
  const opts = { method, headers: { ...headers }, signal: AbortSignal.timeout(timeout) };

  // fetch tidak support custom agent; pakai undici dispatcher kalau ada, fallback ke global fetch tanpa family
  // Untuk simplicity di edge runtime, kita pakai fetch biasa; family binding hanya untuk undici (Node 18+).
  try {
    const { Agent, fetch: undiciFetch } = await import('undici');
    let dispatcher;
    if (proxy) dispatcher = new (await import('undici')).ProxyAgent(proxy);
    else if (family) dispatcher = new Agent({ connect: { family: Number(family) } });
    if (dispatcher) {
      const res = await undiciFetch(u, { ...opts, dispatcher, body });
      const buf = Buffer.from(await res.arrayBuffer());
      return { status: res.status, body: buf };
    }
  } catch { /* fallback ke fetch global */ }

  const res = await fetch(u, { ...opts, body });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, body: buf };
}

function parseJson(buf) {
  const t = buf.toString('utf8').trim();
  try { return JSON.parse(t); } catch { return { code: null, message: t.slice(0, 200) || 'Empty response' }; }
}
function msgOf(code, m) {
  if (!m) return '';
  if (typeof m === 'string') return m;
  if (typeof m === 'object') return m.en || m.id || Object.values(m)[0] || '';
  return String(m);
}
const errMsg = (e) => (e && (e.message || e.reason)) || String(e);

// ---------- Kuota ----------
export async function getQuota(serial = buildProductSerial()) {
  const out = {};
  for (const svc of SERVICES) {
    try {
      const r = await request(svc.usageStatus, { headers: apiHeaders(serial), timeout: 15000 });
      const j = parseJson(r.body);
      out[svc.nama] = j?.result?.remaining_free_times ?? 'n/a';
    } catch { out[svc.nama] = 'n/a'; }
  }
  return out;
}

// ---------- Create job (multipart) ----------
function multipart(buf, fmt, fields) {
  const boundary = `----unblur${crypto.randomBytes(8).toString('hex')}`;
  const type = fmt === 'png' ? 'image/png' : fmt === 'webp' ? 'image/webp' : fmt === 'heic' ? 'image/heic' : 'image/jpeg';
  const parts = [];
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="original_image_file"; filename="image.${fmt}"\r\nContent-Type: ${type}\r\n\r\n`), buf, Buffer.from('\r\n'));
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${boundary}` };
}

// ---------- Poll job ----------
async function pollJob(svc, jobId, { headers, family, proxy, deadline }) {
  const pollStart = Date.now();
  await sleep(CFG.poll.firstDelayMs);
  let fails = 0;
  while (Date.now() - pollStart < CFG.poll.maxDurationMs && Date.now() < deadline) {
    try {
      const r = await request(`${svc.getJob}/${jobId}`, { headers, family, proxy, timeout: 15000 });
      const j = parseJson(r.body);
      const res = j.result || {};
      const ou = Array.isArray(res.output_url) ? res.output_url
        : res.output_url ? [res.output_url]
        : Array.isArray(res.output_image_url) ? res.output_image_url
        : res.output_image_url ? [res.output_image_url] : null;
      if (ou && ou.length && KODE_OK.includes(j.code)) {
        return { outputUrl: ou, serverStatus: res.status, finalCode: j.code, message: msgOf(j.code, j.message) };
      }
      if (KODE_GAGAL[j.code]) {
        throw new UnblurError(`Processing gagal di server (${j.code} ${KODE_GAGAL[j.code]}): ${msgOf(j.code, j.message)}`, statusFor(j.code), j.code, jobId);
      }
      log(`poll ${((Date.now() - pollStart) / 1000) | 0}s status=${res.status}`);
    } catch (e) {
      if (e instanceof UnblurError) throw e;
      fails++;
      if (fails >= CFG.poll.maxPollFail) throw new UnblurError('Polling status gagal berulang: ' + errMsg(e), 502, 'POLL_FAILED', jobId);
      log(`poll error (${errMsg(e)}), retry ${fails}/${CFG.poll.maxPollFail}`);
    }
    await sleep(CFG.poll.intervalMs);
  }
  throw new UnblurError('Processing tidak selesai dalam batas waktu / hasil kosong dari server.', 504, 'TIMEOUT_OR_EMPTY', jobId);
}

// ---------- Main flow ----------
/**
 * buffers: Buffer gambar (sudah divalidasi ≤ MAX_UPLOAD).
 * opts: { resolution, budgetMs }
 * Return: { jobId, service, family, outputUrl[], format, outputDims, elapsed, quotaBefore, trace }
 */
export async function runUnblur(buffer, opts = {}) {
  const t0 = Date.now();
  const resolution = VALID_RESOLUTIONS.includes(String(opts.resolution || '').toUpperCase())
    ? String(opts.resolution).toUpperCase()
    : DEFAULT_RESOLUTION;
  const budgetMs = opts.budgetMs || 50000;
  const deadline = Date.now() + budgetMs;
  const fmt = sniffType(buffer);
  const dims = dimsOf(buffer, fmt);
  const proxies = [null, ...configuredProxies()];

  const serial0 = buildProductSerial();
  const quotaBefore = await getQuota(serial0);
  log(`quota: ${JSON.stringify(quotaBefore)}`);

  const mp = multipart(buffer, fmt, { upscale: String(UPSCALE), output_resolution: resolution, file_format: 'jpg' });

  let chosen = null;
  let lastQuota = null;
  const trace = [];

  for (const proxy of proxies) {
    if (chosen) break;
    for (const fam of CFG.netFamilies) {
      if (chosen) break;
      for (const svc of SERVICES) {
        if (chosen) break;
        for (let attempt = 0; attempt < 2; attempt++) {
          if (Date.now() >= deadline - 4000) break;
          const serial = attempt === 0 ? serial0 : buildProductSerial();
          const headers = { ...apiHeaders(serial), 'content-type': mp.type, 'content-length': String(mp.body.length) };
          try {
            const r = await request(svc.createJob, { method: 'POST', headers, body: mp.body, family: fam, proxy, timeout: 25000 });
            const j = parseJson(r.body);
            trace.push({ proxy: !!proxy, family: 'IPv' + fam, service: svc.nama, code: j.code, message: msgOf(j.code, j.message) });
            if (KODE_OK.includes(j.code) && j.result?.job_id) {
              chosen = { svc, fam, proxy, serial, headers, jobId: j.result.job_id, createCode: j.code, createResult: j.result };
              break;
            }
            if (KODE_KUOTA[j.code]) { lastQuota = { code: j.code, tech: KODE_KUOTA[j.code], service: svc.nama, family: 'IPv' + fam, proxy: !!proxy }; await sleep(1200); continue; }
            break; // error non-kuota: lanjut layanan/family berikutnya
          } catch (e) {
            trace.push({ proxy: !!proxy, family: 'IPv' + fam, service: svc.nama, error: errMsg(e) });
            break;
          }
        }
      }
    }
  }

  if (!chosen) {
    if (lastQuota) {
      throw new UnblurError(
        `Kuota anonim habis di semua layanan (${lastQuota.family}/${lastQuota.service}, ${lastQuota.tech}). ` +
        `Kuota reset ±17 jam, atau pakai proxy/IP lain via env UNBLUR_PROXIES.`,
        429, 'QUOTA_EXHAUSTED',
      );
    }
    throw new UnblurError('Gagal membuat job di semua layanan: ' + JSON.stringify(trace.slice(-3)), 502, 'CREATE_FAILED');
  }

  log(`chosen: ${chosen.svc.nama} IPv${chosen.fam} proxy=${!!chosen.proxy} job=${chosen.jobId}`);

  const polled = await pollJob(chosen.svc, chosen.jobId, { headers: chosen.headers, family: chosen.fam, proxy: chosen.proxy, deadline });

  // unduh hasil
  const dl = await request(polled.outputUrl[0], {
    headers: { 'user-agent': UA, accept: 'image/*,*/*', referer: SITE_URL + '/' },
    family: chosen.fam, proxy: chosen.proxy, timeout: 60000,
  });
  if (!dl.body.length) throw new UnblurError('Unduhan hasil kosong.', 502, 'EMPTY_DOWNLOAD');
  const outFmt = sniffType(dl.body);
  const outDims = dimsOf(dl.body, outFmt);

  return {
    jobId: chosen.jobId,
    service: chosen.svc.nama,
    family: 'IPv' + chosen.fam,
    proxy: !!chosen.proxy,
    outputUrl: polled.outputUrl,
    format: outFmt,
    outputDims,
    inputDims: dims,
    inputFormat: fmt,
    outputBuffer: dl.body,
    outputSize: dl.body.length,
    resolution,
    upscale: UPSCALE,
    elapsed: +((Date.now() - t0) / 1000).toFixed(2),
    quotaBefore,
    trace,
    createCode: chosen.createCode,
    createResult: chosen.createResult,
    serverStatus: polled.serverStatus,
    serverMessage: polled.message,
  };
}