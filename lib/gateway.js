import { redis } from './redis.js';
import { HttpError, originOf } from './http.js';
import { uidForKey, planForUid } from './users.js';
import { PLANS, utcDay, secondsToReset } from './plans.js';
import { ROUTES } from './endpoints/index.js';

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'X-API-Key, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After');
}

/** Public API: X-API-Key auth + per-day quota (Upstash) + route dispatch. */
export async function gateway(req, res, path, url) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const matches = ROUTES.map((r) => ({ r, m: path.match(r.path) })).filter((x) => x.m);
  if (!matches.length) throw new HttpError(404, 'No resource matches that path.');
  const hit = matches.find((x) => x.r.method === req.method);
  if (!hit) throw new HttpError(405, 'Method not allowed for this endpoint.');

  const key = req.headers['x-api-key'];
  if (!key || typeof key !== 'string') throw new HttpError(401, 'Missing X-API-Key header.');
  const uid = await uidForKey(key.trim());
  if (!uid) throw new HttpError(401, 'Invalid API key.');
  const plan = await planForUid(uid);
  if (!plan) throw new HttpError(401, 'Invalid API key.');

  const limit = PLANS[plan].limit;
  const r = redis();
  const counter = `rl:${uid}:${utcDay()}`;
  const p = r.pipeline();
  p.incr(counter);
  p.expire(counter, 172800);
  const [count] = await p.exec();
  const reset = secondsToReset();

  res.setHeader('X-RateLimit-Limit', limit === null ? 'unlimited' : String(limit));
  res.setHeader('X-RateLimit-Remaining', limit === null ? 'unlimited' : String(Math.max(0, limit - count)));
  res.setHeader('X-RateLimit-Reset', String(reset));
  if (limit !== null && count > limit) {
    res.setHeader('Retry-After', String(reset));
    throw new HttpError(429, 'Daily quota used up. Resets at 00:00 GMT.');
  }

  const ctx = {
    uid,
    query: Object.fromEntries(url.searchParams),
    body: req.body && typeof req.body === 'object' ? req.body : {},
    origin: originOf(req),
  };
  const [out] = await Promise.all([hit.r.handler(ctx, ...hit.m.slice(1)), r.incr('stats:requests')]);
  res.setHeader('Cache-Control', 'no-store');
  res.status(out.status).json(out);
}

/** GET /s/:code (rewritten to /api/s/:code) */
export async function redirectShort(req, res, code) {
  const rec = await redis().get('link:' + code);
  if (!rec) throw new HttpError(404, 'This short link does not exist.');
  await redis().incr('clicks:' + code);
  res.setHeader('Cache-Control', 'no-store');
  res.redirect(302, rec.url);
}
