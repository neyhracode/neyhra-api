// Helper fetch bersama untuk ytdl2, ytdl3, ytdl4. Bukan endpoint (berawalan _).
// Satu tempat untuk timeout, batas waktu total, dan pemetaan error upstream -> HttpError.
import { HttpError } from './_util.js';

export const BUDGET_MS = 120_000; // total waktu satu request di VPS (tidak dibatasi maxDuration 60 s Vercel)
export const UA = 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

const PER_REQUEST_MS = 20_000;
const short = (s) => JSON.stringify(String(s ?? '').slice(0, 160));

/**
 * Satu request ke upstream. Mengembalikan { headers, text } kalau HTTP 2xx.
 * Gagal -> HttpError: 504 (timeout/jaringan), 429 (upstream sibuk), 400 (video tidak bisa diproses), 502 (lainnya).
 * Detail asli (status + potongan isi) hanya terlihat admin lewat `detail`.
 */
export async function upstream(what, url, init, deadline) {
  const left = deadline - Date.now();
  if (left < 1500) throw new HttpError(504, 'The YouTube downloader took too long. Try again later.', { detail: `${what}: out of time` });

  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(Math.min(PER_REQUEST_MS, left)) });
  } catch (e) {
    const timedOut = e.name === 'TimeoutError';
    throw new HttpError(504, 'The YouTube downloader took too long. Try again later.', {
      detail: `${what}: ${timedOut ? 'request timed out' : `network error (${e.message})`}`,
    });
  }

  const text = await res.text().catch(() => '');
  if (res.ok) return { headers: res.headers, text };

  const detail = `${what} failed: HTTP ${res.status}, body=${short(text)}`;
  console.error('ytdl upstream:', detail);
  if ([429, 502, 503].includes(res.status)) {
    throw new HttpError(429, 'The YouTube downloader is busy right now. Try again later.', { detail });
  }
  if ([400, 404, 422].includes(res.status)) {
    throw new HttpError(400, 'This video could not be processed. It may be private, age-restricted, live, or unavailable.', { detail });
  }
  throw new HttpError(502, 'YouTube downloader failed.', { detail });
}

export function parseJson(what, text) {
  try { return text ? JSON.parse(text) : {}; } catch {
    throw new HttpError(502, 'YouTube downloader failed.', { detail: `${what}: response is not JSON (${short(text)})` });
  }
}
