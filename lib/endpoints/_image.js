// Ambil gambar dari URL publik dengan aman (dipakai endpoint yang menerima URL foto).
// File berawalan "_" tidak dianggap endpoint.
import dns from 'node:dns/promises';
import net from 'node:net';
import { HttpError } from '../http.js';

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 10000;
const MAX_REDIRECTS = 3;

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  const v6 = ip.toLowerCase();
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIp(mapped[1]);
  return v6 === '::' || v6 === '::1' || v6.startsWith('fc') || v6.startsWith('fd') || /^fe[89ab]/.test(v6);
}

async function assertPublicHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '');
  let addrs;
  try {
    addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  } catch {
    throw new HttpError(400, 'url host could not be resolved.');
  }
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
    throw new HttpError(400, 'url must point to a public host.');
  }
}

function sniff(buf) {
  if (buf.length < 12) return false;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true; // png
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // jpg
  if (buf.subarray(0, 3).toString('ascii') === 'GIF') return true;
  return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
}

/** Mengembalikan Buffer gambar (png/jpg/gif/webp, maks 5 MB). Melempar HttpError 400/502. */
export async function fetchImageBuffer(rawUrl, label = 'url') {
  let url;
  try { url = new URL(rawUrl); } catch { throw new HttpError(400, `${label} is not a valid URL.`); }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new HttpError(400, `${label} must use http or https.`);
    }
    await assertPublicHost(url.hostname); // tiap redirect dicek ulang (catatan: DNS rebinding tidak ditangani)

    let res;
    try {
      res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new HttpError(502, e.name === 'TimeoutError' ? `${label} timed out.` : `Could not fetch ${label}.`, { expose: true });
    }

    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location'), url);
      continue;
    }
    if (!res.ok) throw new HttpError(502, `${label} returned HTTP ${res.status}.`, { expose: true });

    const declared = Number(res.headers.get('content-length'));
    if (declared > MAX_BYTES) throw new HttpError(400, `Image is too large (max ${MAX_BYTES / 1048576} MB).`);

    const chunks = [];
    let total = 0;
    try {
      for await (const chunk of res.body) {
        total += chunk.length;
        if (total > MAX_BYTES) throw new HttpError(400, `Image is too large (max ${MAX_BYTES / 1048576} MB).`);
        chunks.push(chunk);
      }
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(502, `Could not read ${label}.`, { expose: true });
    }
    const buf = Buffer.concat(chunks);
    if (!sniff(buf)) throw new HttpError(400, `${label} is not a supported image (png, jpg, gif, webp).`);
    return buf;
  }
  throw new HttpError(400, `${label} redirected too many times.`);
}
