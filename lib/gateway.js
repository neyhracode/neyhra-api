import { redis } from './redis.js';
import { HttpError, originOf } from './http.js';
import { uidForKey, planForUid } from './users.js';
import { PLANS, utcDay, secondsToReset, isPaid } from './plans.js';
import { findRoutes, gateReason } from './registry.js';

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

  const matches = await findRoutes(path);
  if (!matches.length) throw new HttpError(404, 'No resource matches that path.');
  const route = matches.find((r) => r.method === req.method);
  if (!route) throw new HttpError(405, 'Method not allowed for this endpoint.');

  const key = req.headers['x-api-key'];
  if (!key || typeof key !== 'string') throw new HttpError(401, 'Missing X-API-Key header.');
  const uid = await uidForKey(key.trim());
  if (!uid) throw new HttpError(401, 'Invalid API key.');
  const plan = await planForUid(uid);
  if (!plan) throw new HttpError(401, 'Invalid API key.');

  // Fitur Premium/NSFW: Free ditolak sebelum kuota dihitung, jadi percobaan ditolak tidak memakan kuota.
  const blocked = gateReason(route, Object.fromEntries(url.searchParams));
  if (blocked && !isPaid(plan)) throw new HttpError(403, blocked);

  const limit = PLANS[plan].limit;
  const free = route.free === true; // free endpoints never count against the quota
  const r = redis();
  const counter = `rl:${uid}:${utcDay()}`;
  let count;
  if (free) {
    count = Number(await r.get(counter)) || 0;
  } else {
    const p = r.pipeline();
    p.incr(counter);
    p.expire(counter, 172800);
    [count] = await p.exec();
  }
  const reset = secondsToReset();

  res.setHeader('X-RateLimit-Limit', limit === null ? 'unlimited' : String(limit));
  res.setHeader('X-RateLimit-Remaining', limit === null ? 'unlimited' : String(Math.max(0, limit - count)));
  res.setHeader('X-RateLimit-Reset', String(reset));
  if (!free && limit !== null && count > limit) {
    res.setHeader('Retry-After', String(reset));
    throw new HttpError(429, 'Daily quota used up. Resets at 00:00 GMT+7 (WIB).');
  }

  const ctx = {
    uid,
    query: Object.fromEntries(url.searchParams),
    body: req.body && typeof req.body === 'object' ? req.body : {},
    origin: originOf(req),
  };
  const [out] = await Promise.all([route.run(ctx), free ? null : r.incr('stats:requests')]);
  res.setHeader('Cache-Control', 'no-store');
  if (Buffer.isBuffer(out.binary)) { // endpoint gambar/file: kirim apa adanya, bukan JSON
    res.setHeader('Content-Type', out.contentType || 'application/octet-stream');
    res.setHeader('Content-Length', String(out.binary.length));
    return res.status(out.status).end(out.binary);
  }
  res.status(out.status).json(out);
}
