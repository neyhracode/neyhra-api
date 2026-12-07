import { redis } from '../redis.js';
import { HttpError } from '../http.js';
import { randomCode } from '../keys.js';

export const text = (v, max, name) => {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, `Missing parameter: ${name}.`);
  if (v.length > max) throw new HttpError(400, `${name} is too long (max ${max} characters).`);
  return v;
};

export function cleanUrl(v) {
  const s = text(v, 2048, 'url');
  let u;
  try { u = new URL(s); } catch { throw new HttpError(400, 'url is not a valid URL.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:')
    throw new HttpError(400, 'url must start with http:// or https://.');
  return u.toString();
}

export async function makeLink(ctx, url, alias) {
  const r = redis();
  const record = { url, uid: ctx.uid, createdAt: Date.now() };
  if (alias !== undefined && alias !== null && alias !== '') {
    if (typeof alias !== 'string' || !/^[A-Za-z0-9_-]{3,32}$/.test(alias))
      throw new HttpError(400, 'alias must be 3 to 32 characters: letters, numbers, - and _.');
    const ok = await r.set('link:' + alias, record, { nx: true });
    if (!ok) throw new HttpError(409, 'That alias is already taken.');
    return alias;
  }
  for (let i = 0; i < 5; i++) {
    const code = randomCode(7);
    if (await r.set('link:' + code, record, { nx: true })) return code;
  }
  throw new HttpError(500, 'Could not create a short link. Try again.');
}
