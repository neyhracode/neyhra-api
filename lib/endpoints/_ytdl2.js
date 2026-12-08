// Klien youtubetoolkit.com (YouTube downloader 1080p). Scraper asli oleh FruatreMaou, diport ke modul server.
// Bukan endpoint (berawalan _). Dipakai oleh ytdl2.js. Tanpa dependency baru.
// Alur: GET halaman (cookie + CSRF) -> POST /analyze -> (opsional) POST /resolve.
import { HttpError } from './_util.js';
import { upstream, parseJson, UA } from './_ytfetch.js';

const PAGE_URL = 'https://youtubetoolkit.com/tools/video-downloader-1080p';
const ORIGIN = 'https://youtubetoolkit.com';

async function initSession(deadline) {
  const { headers, text: html } = await upstream('page', PAGE_URL, { headers: { 'user-agent': UA } }, deadline);

  const cookies = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
  const cookieHeader = cookies.map((c) => c.split(';')[0]).join('; ');

  const m = html.match(/(\{"tool":\{[\s\S]*?"routes":\{[^}]+\}\})/);
  let config;
  try { config = m && JSON.parse(m[1]); } catch { config = null; }
  if (!config?.csrf || !config?.routes?.analyze || !config?.routes?.resolve) {
    throw new HttpError(502, 'YouTube downloader failed.', { detail: 'page: pageConfig (csrf/routes) not found in HTML' });
  }
  return { csrf: config.csrf, downloadApi: config.tool?.download_api || 'video_fast', routes: config.routes, cookieHeader };
}

async function postJson(what, url, session, payload, deadline) {
  const { text } = await upstream(what, url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-csrf-token': session.csrf,
      cookie: session.cookieHeader,
      origin: ORIGIN,
      referer: PAGE_URL,
      'user-agent': UA,
    },
    body: JSON.stringify(payload),
  }, deadline);
  return parseJson(what, text);
}

/** mode kosong -> hanya analisis. mode 'video:720' / 'audio:320' -> analisis + resolve link unduhan. */
export async function scrape(youtubeUrl, mode, deadline) {
  const session = await initSession(deadline);
  const analyze = await postJson('analyze', session.routes.analyze, session, { url: youtubeUrl, download_api: session.downloadApi }, deadline);
  if (!mode) return analyze;

  const data = analyze?.data;
  if (!data?.video_id) throw new HttpError(502, 'YouTube downloader failed.', { detail: `analyze: no data.video_id (${JSON.stringify(analyze).slice(0, 160)})` });

  const resolve = await postJson('resolve', session.routes.resolve, session, {
    video_id: data.video_id,
    download_mode: mode,
    download_api: session.downloadApi,
    title: data.title,
    status_url: null,
  }, deadline);
  return { analyze, resolve };
}
