// Klien snapany.com (YouTube 3). Scraper asli oleh FruatreMaou, diport ke modul server.
// Bukan endpoint (berawalan _). Dipakai oleh ytdl3.js. Tanpa dependency baru.
// POST https://api.snapany.com/v1/extract/post dengan header G-Footer = HMAC-SHA256(link + locale + timestamp).
import crypto from 'node:crypto';
import { upstream, parseJson, UA } from './_ytfetch.js';

const API_URL = 'https://api.snapany.com/v1/extract/post';
const HMAC_SECRET = 'a5wU-SVyy5gXIyMbPQIfIz7UP7rCBp76U8Z8i-FtDMU';

export function signedHeaders(link, locale = 'en', timezone = 'Asia/Jakarta') {
  const timestamp = String(Date.now());
  const footer = crypto.createHmac('sha256', HMAC_SECRET).update(link + locale + timestamp).digest('hex');
  return {
    'content-type': 'application/json',
    'accept-language': locale,
    'g-api-version': '2',
    'g-timestamp': timestamp,
    'g-footer': footer,
    'g-timezone': timezone,
    origin: 'https://snapany.com',
    referer: 'https://snapany.com/',
    'user-agent': UA,
  };
}

export async function scrape(link, deadline) {
  const { text } = await upstream('extract', API_URL, {
    method: 'POST',
    headers: signedHeaders(link),
    body: JSON.stringify({ link }),
  }, deadline);
  return parseJson('extract', text);
}
