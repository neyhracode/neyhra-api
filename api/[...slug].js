import { fail, HttpError } from '../lib/http.js';
import { me, rotateKey, purchase, orders } from '../lib/account.js';
import { gateway, redirectShort } from '../lib/gateway.js';
import { ENDPOINT_COUNT } from '../lib/endpoints/index.js';
import { db } from '../lib/firebase.js';
import { redis } from '../lib/redis.js';

// One catch-all function keeps us far below Vercel's per-deployment function limit.
export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');

    if (path === 'health') {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ ok: true, time: new Date().toISOString() });
    }

    if (path === 'stats') {
      const [users, requests] = await Promise.all([
        db().collection('users').count().get().then((s) => s.data().count),
        redis().get('stats:requests'),
      ]);
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
      return res.status(200).json({ users, requests: Number(requests) || 0, endpoints: ENDPOINT_COUNT });
    }

    if (path === 'me') {
      if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed.');
      return await me(req, res);
    }
    if (path === 'me/key') {
      if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
      return await rotateKey(req, res);
    }

    if (path === 'me/purchase') {
      if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
      return await purchase(req, res);
    }
    if (path === 'me/orders') {
      if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed.');
      return await orders(req, res);
    }

    if (path.startsWith('s/')) return await redirectShort(req, res, path.slice(2));

    return await gateway(req, res, path, url);
  } catch (e) {
    fail(res, e);
  }
}
