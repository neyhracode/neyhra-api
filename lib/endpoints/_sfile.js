// Helper bersama untuk endpoint sfile.co (berawalan "_" sehingga tidak dianggap endpoint).
import { Sfile, SfileError } from '../assets/sfileScrape.js';
import { HttpError } from './_util.js';

const CLIENT_CODES = new Set([
  'EMPTY_QUERY',
  'INVALID_INPUT',
  'INVALID_URL',
  'INVALID_TYPE',
  'TOO_LARGE',
  'UPLOAD_BLOCKED',
]);

const NOT_FOUND_CODES = new Set(['NOT_FOUND', 'NO_DOWNLOAD_BUTTON']);

export async function withSfile(fn, opts = {}) {
  const client = new Sfile({ timeoutMs: 12000, retries: 1, ...opts });
  try {
    return await fn(client);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err instanceof SfileError) {
      if (CLIENT_CODES.has(err.code)) throw new HttpError(400, err.message);
      if (NOT_FOUND_CODES.has(err.code)) throw new HttpError(404, err.message);
      throw new HttpError(502, err.message);
    }
    throw new HttpError(502, err?.message || 'Gagal menghubungi sfile.co.');
  } finally {
    client.http.close();
  }
}
