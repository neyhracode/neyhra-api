/* Scan AI Slop
   untuk cek website buatan ai apa ga
   by: yuor
   tags: scrape, ai slop
*/
// GET /api/tools/scanslop?url=<link website>  -> hasil scan dari sniffslop.com
// Tanpa dependency baru (fetch bawaan Node 20+, scraper asli memakai axios).
import { text, HttpError } from './_util.js';

const API_URL = 'https://www.sniffslop.com/api/scan';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';
const TIMEOUT_MS = 120_000; // batas waktu penuh 120 detik (VPS tidak dibatasi maxDuration 60 s Vercel)
const short = (s) => JSON.stringify(String(s ?? '').slice(0, 160));

function normalizeSiteUrl(input) {
  let u;
  try { u = new URL(String(input).trim()); } catch { throw new HttpError(400, 'url is not a valid URL.'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new HttpError(400, 'url must start with http:// or https://.');
  return u.toString();
}

async function scan(url) {
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        accept: '*/*',
        'content-type': 'application/json',
        origin: 'https://www.sniffslop.com',
        referer: 'https://www.sniffslop.com/',
        'user-agent': UA,
      },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e.name === 'TimeoutError';
    throw new HttpError(504, 'The scanner took too long. Try again later.', { detail: `scan: ${timedOut ? 'request timed out' : `network error (${e.message})`}` });
  }

  const raw = await res.text().catch(() => '');
  if (!res.ok) {
    const detail = `scan failed: HTTP ${res.status}, body=${short(raw)}`;
    console.error('scanslop upstream:', detail);
    if ([429, 502, 503].includes(res.status)) throw new HttpError(429, 'The scanner is busy right now. Try again later.', { detail });
    if ([400, 404, 422].includes(res.status)) throw new HttpError(400, 'This website could not be scanned. Check that the URL is public and reachable.', { detail });
    throw new HttpError(502, 'Scanner failed.', { detail });
  }
  try { return raw ? JSON.parse(raw) : {}; } catch {
    throw new HttpError(502, 'Scanner failed.', { detail: `scan: response is not JSON (${short(raw)})` });
  }
}

export default {
  name: 'scanslop',
  category: 'Tools',
  desc: 'Check whether a website looks AI-generated ("AI slop") with sniffslop.com.',
  codes: ['400', '429', '502', '504'],
  params: [{ n: 'url', req: 1, ph: 'https://example.com' }],
  example: { status: 200, result: {} },
  run: async (ctx) => {
    const url = normalizeSiteUrl(text(ctx.query.url, 500, 'url'));
    return { status: 200, result: await scan(url) };
  },
};
