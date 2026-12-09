// Pesan umum untuk masalah sisi server; detail aslinya hanya masuk log server.
export const SERVER_ERROR = 'Server sedang bermasalah. Coba lagi nanti.';
export const SERVER_BUSY = 'Server sedang sibuk. Coba lagi nanti.';

export class HttpError extends Error {
  // opts.expose: true = pesan boleh sampai ke pemakai API walau statusnya >= 500
  // (dipakai untuk kegagalan yang disebabkan input pemakai, mis. URL gambar yang tidak bisa diunduh).
  // opts.detail: penyebab asli (untuk admin). Pemakai biasa tetap melihat `message` yang disamarkan.
  constructor(status, message, opts) {
    super(message); this.status = status; this.expose = !!(opts && opts.expose);
    if (opts && opts.detail) this.detail = String(opts.detail);
  }
}

/**
 * Error dari handler endpoint: masalah konfigurasi/upstream yang bocor sebagai 401/403/429
 * (cookie server mati, sesi login Pixiv hilang, rate limit upstream) disamarkan jadi pesan umum.
 * Pesan yang memang untuk pemakai ditandai expose: true. Status >= 500 disamarkan di fail().
 */
export function maskEndpointError(e) {
  if (!(e instanceof HttpError) || e.expose) return e;
  if (e.status === 401 || e.status === 403) {
    console.error(`endpoint ${e.status}: ${e.message}`);
    return new HttpError(502, SERVER_ERROR);
  }
  if (e.status === 429) {
    console.error(`endpoint 429: ${e.message}`);
    return new HttpError(429, SERVER_BUSY);
  }
  return e;
}

export const NAMES = {
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found',
  405: 'Method Not Allowed', 409: 'Conflict', 402: 'Payment Required', 429: 'Too Many Requests',
  500: 'Internal Server Error', 501: 'Not Implemented', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
};

export function fail(res, e) {
  const known = e instanceof HttpError;
  const status = known ? e.status : 500;
  if (!known) console.error(e);
  let message = known ? e.message : SERVER_ERROR;
  if (known && status >= 500 && !e.expose) { console.error(`${status}: ${e.message}`); message = SERVER_ERROR; }
  // e.debug diset gateway kalau pemilik API key adalah admin: tampilkan error sebenarnya, tanpa penyamaran.
  const debug = !!(e && e.debug === true);
  if (debug) message = String((known && e.detail) || (e && e.message) || message);
  res.status(status).json({
    status,
    error: NAMES[status] || 'Error',
    message,
    ...(debug ? { admin: true } : {}),
  });
}

export const originOf = (req) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const proto = req.headers['x-forwarded-proto'] || (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'http' : 'https');
  return `${proto}://${host}`;
};
