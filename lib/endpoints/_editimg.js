// Klien unwatermark.ai AI Photo Editor (single + fusion), diport dari scraper CLI ke modul server.
// Bukan endpoint (berawalan _). Dipakai oleh editimg.js.
// Proxy: TIDAK ada proxy publik bawaan (foto pengguna tidak boleh lewat proxy acak). Isi env UNWATERMARK_PROXIES
// (pisah koma, contoh http://user:pass@host:port) kalau mau rotasi proxy saat kuota gratis per-IP habis.
// Env opsional lain: UNWATERMARK_TOKEN (untuk model berbayar).
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';

const SITE = 'https://unwatermark.ai';
const API_BASE = 'https://api.unwatermark.ai/api';
const PRODUCT_CODE = '067003';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export const DEFAULT_SINGLE_PROMPT = 'Remove original background, replace with beautiful sunset beach with palm trees, seamless compositing, clean edges, professional';
export const DEFAULT_FUSION_PROMPT = 'Merge all people from uploaded images into one natural group photo, consistent lighting and perspective, seamless composition, professional photography';
export const MAX_PROMPT_LENGTH = 1000;
export const RATIOS = ['match_input_image', '1:1', '3:2', '2:3', '9:16', '16:9', '3:4', '4:3'];

export const MODELS = {
  flux_kontext: { name: 'Flux Kontext', free: true, fusion: false, create: '/web/v1/photo-editor-flux-kontext/create-job', get: '/web/v1/photo-editor-flux-kontext/get-job' },
  nano_banana: { name: 'Nano Banana', free: true, fusion: true, create: '/web/v1/photo-editor-nano-banana/create-job', get: '/web/v1/photo-editor-nano-banana/get-job' },
  seedream: { name: 'Seedream', free: false, fusion: true, create: '/web/v1/photo-editor-seedream/create-job', get: '/web/v1/photo-editor-seedream/get-job' },
  flux_2_pro: { name: 'Flux 2 Pro', free: false, fusion: true, create: '/web/v1/photo-editor-flux-2-pro/create-job', get: '/web/v1/photo-editor-flux-2-pro/get-job' },
  nano_banana_pro: { name: 'Nano Banana Pro', free: false, fusion: true, create: '/web/v1/photo-editor-nano-banana-pro/create-job', get: '/web/v1/photo-editor-nano-banana-pro/get-job' },
};

const CODES = { SUCCESS: 100000, CREATED: 300000, PROCESSING: 300006, FAILED: 300008, NO_FREE: 300017, SUSPENDED: 400000, LIMIT: 400101, TIMEOUT: 400201, NOT_FOUND: 400202, LOGIN_LIMIT: 200008 };
const ROTATE = new Set([CODES.NO_FREE, CODES.LIMIT, CODES.LOGIN_LIMIT]);
const FINAL_FAIL = new Set([CODES.FAILED, CODES.TIMEOUT, CODES.NOT_FOUND]);

export class EditError extends Error {
  constructor(message, status = 502, code = null, jobId = null) {
    super(message); this.status = status; this.code = code; this.jobId = jobId;
  }
}

const statusFor = (code, fb = 502) => (ROTATE.has(code) ? 429 : code === CODES.SUSPENDED ? 403 : code === CODES.NOT_FOUND ? 404 : code === CODES.TIMEOUT ? 504 : code === CODES.FAILED ? 502 : fb);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
export const configuredProxies = () => String(process.env.UNWATERMARK_PROXIES || '').split(',').map((s) => s.trim()).filter(Boolean);
export const configuredToken = () => process.env.UNWATERMARK_TOKEN || null;

class ProxyAgent extends https.Agent {
  constructor(proxy) { super({ keepAlive: false }); this.proxy = new URL(proxy); }
  createConnection(options, callback) {
    const p = this.proxy;
    const host = options.host || options.hostname;
    const port = options.port || 443;
    const headers = { host: `${host}:${port}` };
    if (p.username) headers['proxy-authorization'] = `Basic ${Buffer.from(`${decodeURIComponent(p.username)}:${decodeURIComponent(p.password)}`).toString('base64')}`;
    const req = (p.protocol === 'https:' ? https : http).request({
      host: p.hostname, port: p.port || (p.protocol === 'https:' ? 443 : 80), method: 'CONNECT', path: `${host}:${port}`, headers, timeout: 15000,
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

function request(url, { method = 'GET', headers = {}, body = null, proxy = null, timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const opts = { method, headers: { 'accept-encoding': 'identity', ...headers }, timeout };
    if (proxy && u.protocol === 'https:') opts.agent = new ProxyAgent(proxy);
    const req = https.request(u, opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Request timeout')));
    if (body) req.write(body);
    req.end();
  });
}

const apiHeaders = (serial, token) => ({ origin: SITE, referer: `${SITE}/`, 'user-agent': UA, 'Product-Serial': serial, 'Product-Code': PRODUCT_CODE, ...(token ? { authorization: token } : {}) });

function parseJson(buf) {
  const t = buf.toString('utf8').trim();
  try { return JSON.parse(t); } catch { return { code: null, message: t.slice(0, 200) || 'Empty response' }; }
}
function apiMessage(j) {
  if (!j) return 'Unknown API error';
  const m = j.message;
  if (typeof m === 'string') return m;
  if (m && typeof m === 'object') return m.en || m.zh || m.id || JSON.stringify(m);
  return j.detail ? JSON.stringify(j.detail) : 'Unknown API error';
}

function sniffType(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (b.subarray(0, 3).toString() === 'GIF') return 'image/gif';
  return 'image/png';
}
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

function multipart(buffers, fields) {
  const boundary = `----unwatermark${crypto.randomBytes(8).toString('hex')}`;
  const parts = [];
  buffers.forEach((data, i) => {
    const type = sniffType(data);
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="target_images"; filename="input_${i + 1}.${EXT[type]}"\r\nContent-Type: ${type}\r\n\r\n`), data, Buffer.from('\r\n'));
  });
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${boundary}` };
}

async function pollJob(model, jobId, { serial, token, proxy, deadline }) {
  while (Date.now() < deadline) {
    await delay(2000);
    try {
      const res = await request(`${API_BASE}${model.get}/${jobId}`, { headers: apiHeaders(serial, token), proxy, timeout: 15000 });
      const j = parseJson(res.body);
      if (j.code === CODES.SUCCESS && j.result && j.result.output_url && j.result.output_url.length) return j.result;
      if (FINAL_FAIL.has(j.code)) throw new EditError(apiMessage(j), statusFor(j.code), j.code, jobId);
      if (j.code !== CODES.PROCESSING && j.code !== CODES.SUCCESS && !ROTATE.has(j.code)) throw new EditError(apiMessage(j), statusFor(j.code, 400), j.code, jobId);
    } catch (e) {
      if (e instanceof EditError) throw e; // error jaringan sesaat: coba lagi sampai deadline
    }
  }
  throw new EditError('The edit is taking too long. Try again, or use a smaller image.', 504, null, jobId);
}

/**
 * buffers: array Buffer gambar (1 = single, 2-5 = fusion). Mengembalikan hasil job.
 * Melempar EditError (status HTTP yang sesuai).
 */
export async function runEdit({ modelId, buffers, prompt, ratio, budgetMs = 50000 }) {
  const model = MODELS[modelId];
  const token = configuredToken();
  const proxies = [null, ...configuredProxies()];
  const deadline = Date.now() + budgetMs;
  const mp = multipart(buffers, { prompt, ratio });
  let last = null;

  for (const proxy of proxies) {
    if (Date.now() >= deadline - 4000) break;
    const serial = crypto.randomBytes(16).toString('hex');
    try {
      const res = await request(API_BASE + model.create, {
        method: 'POST',
        headers: { ...apiHeaders(serial, token), 'content-type': mp.type, 'content-length': String(mp.body.length) },
        body: mp.body, proxy, timeout: 25000,
      });
      const j = parseJson(res.body);
      if (j.code === CODES.CREATED && j.result && j.result.job_id) {
        const job = await pollJob(model, j.result.job_id, { serial, token, proxy, deadline });
        return {
          jobId: job.job_id || j.result.job_id,
          status: job.status || null,
          inputUrl: job.input_url || null,
          outputUrl: Array.isArray(job.output_url) ? job.output_url : [job.output_url],
          creditsCost: job.credits_cost ?? j.result.credits_cost ?? null,
          remainingFreeTimes: job.remaining_free_times ?? j.result.remaining_free_times ?? null,
        };
      }
      last = new EditError(apiMessage(j), statusFor(j.code, res.status >= 400 ? res.status : 400), j.code);
      if (ROTATE.has(j.code) || res.status === 403 || res.status === 429) { await delay(500); continue; } // coba proxy berikutnya
      throw last;
    } catch (e) {
      if (e instanceof EditError && (e.jobId || !ROTATE.has(e.code))) throw e;
      last = e;
    }
  }
  if (last instanceof EditError) throw last;
  throw new EditError(last && last.message ? last.message : 'The photo editor is unavailable right now.', 502);
}
