// Klien youtubedownloader.com.in. Scraper asli oleh FruatreMaou, diport ke modul server.
// Bukan endpoint (berawalan _). Dipakai oleh ytdl4.js. Tanpa dependency baru.
// POST https://www.youtubedownloader.com.in/api.php?action=resolve (form: url, mode = video | audio).
import { upstream, parseJson, UA } from './_ytfetch.js';

const API_URL = 'https://www.youtubedownloader.com.in/api.php?action=resolve';
const ORIGIN = 'https://www.youtubedownloader.com.in';

export async function scrape(url, mode, deadline) {
  const body = new URLSearchParams({ url, mode });
  const { text } = await upstream('resolve', API_URL, {
    method: 'POST',
    headers: { 'user-agent': UA, origin: ORIGIN, referer: `${ORIGIN}/` },
    body,
  }, deadline);
  return parseJson('resolve', text);
}
