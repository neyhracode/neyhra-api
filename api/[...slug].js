import { fail, HttpError } from '../lib/http.js';
import { me, rotateKey, purchase, orders } from '../lib/account.js';
import { gateway } from '../lib/gateway.js';
import { adminUsers, adminGrant } from '../lib/admin.js';
import { endpointCount, catalog, skippedEndpoints } from '../lib/registry.js';
import { db } from '../lib/firebase.js';
import { redis } from '../lib/redis.js';

let ogCache = null;
let statsCache = null;
let statsExp = 0;

// One catch-all handler for all /api/* routes.
export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    let path = url.pathname.replace(/^\/api\/?/, '').replace(/^\/+|\/+$/g, '');
    // Account routes are single-segment (me-key) so they never depend on nested routing; me/key still works too.
    if (/^me-(key|purchase|orders)$/.test(path)) path = path.replace('me-', 'me/');

    // Endpoint publik /api/<kategori>/<nama> dikirim vercel.json ke /api/gw?k=<kategori>/<nama>
    // (satu segmen, tidak bergantung pada nested routing). k dibuang supaya tidak ikut jadi query endpoint.
    const k = url.searchParams.get('k');
    if (path === 'gw') {
      path = (k || '').replace(/^\/+|\/+$/g, '');
      url.searchParams.delete('k');
    } else if (k !== null && k.replace(/^\/+|\/+$/g, '') === path) {
      url.searchParams.delete('k');
    }

    if (path === 'health') {
      res.setHeader('Cache-Control', 'no-store');
      const out = { ok: true, time: new Date().toISOString() };
      if (url.searchParams.get('debug') === '1') { // sementara: lihat endpoint yang gagal dimuat
        out.skipped = await skippedEndpoints().catch((e) => [{ registry: String(e.message).split('\n')[0] }]);
      }
      return res.status(200).json(out);
    }

    if (path === 'catalog') {
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      return res.status(200).json(await catalog());
    }

    if (path === 'og') { // gambar Open Graph dinamis (/og.png), di-cache di memori VPS
      try {
        if (!ogCache) {
          const { renderOg } = await import('../lib/og.js');
          ogCache = await renderOg();
        }
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=600');
        return res.status(200).send(ogCache);
      } catch (e) {
        console.error('og render failed:', e && e.message);
        res.setHeader('Cache-Control', 'public, max-age=60');
        res.setHeader('Location', '/og-static.png');
        return res.status(302).end();
      }
    }

    if (path === 'stats') {
      const now = Date.now();
      if (!statsCache || now > statsExp) {
        const [users, requests, endpoints] = await Promise.all([
          db().collection('users').count().get().then((s) => s.data().count),
          redis().get('stats:requests'),
          endpointCount(),
        ]);
        statsCache = { users, requests: Number(requests) || 0, endpoints };
        statsExp = now + 60_000;
      }
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=300');
      return res.status(200).json(statsCache);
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

    if (path === 'admin-users') {
      if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed.');
      return await adminUsers(req, res, url);
    }
    if (path === 'admin-grant') {
      if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
      return await adminGrant(req, res);
    }

    return await gateway(req, res, path, url);
  } catch (e) {
    fail(res, e);
  }
}
