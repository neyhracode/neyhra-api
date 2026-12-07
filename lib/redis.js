import { Redis as Upstash } from '@upstash/redis';
import IORedis from 'ioredis';
import { HttpError } from './http.js';

/**
 * Satu antarmuka untuk dua jenis Redis:
 *  - REDIS_URL (redis:// atau rediss://)  -> Redis biasa lewat TCP (ioredis)
 *  - UPSTASH_REDIS_REST_URL/TOKEN (atau KV_REST_API_*) -> Upstash REST (opsional, tetap didukung)
 * Method yang dipakai app: get, set(key, value, { ex }), del, incr, pipeline().incr().expire().exec()
 * Nilai object otomatis di-JSON-kan, jadi perilakunya sama seperti Upstash.
 */

const parse = (v) => {
  if (v === null || v === undefined) return null;
  try { return JSON.parse(v); } catch { return v; }
};
const stringify = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

function wrapTcp(c) {
  return {
    async get(k) { return parse(await c.get(k)); },
    async set(k, v, opts = {}) {
      return opts.ex ? c.set(k, stringify(v), 'EX', opts.ex) : c.set(k, stringify(v));
    },
    del: (...keys) => c.del(...keys),
    incr: (k) => c.incr(k),
    pipeline() {
      const p = c.pipeline();
      const api = {
        incr(k) { p.incr(k); return api; },
        expire(k, s) { p.expire(k, s); return api; },
        async exec() {
          const rows = await p.exec();
          return rows.map(([err, val]) => { if (err) throw err; return val; });
        },
      };
      return api;
    },
  };
}

let client;
export function redis() {
  if (client) return client;

  const tcpUrl = process.env.REDIS_URL;
  if (tcpUrl) {
    const c = new IORedis(tcpUrl, {
      maxRetriesPerRequest: 2,
      connectTimeout: 8000,
      enableReadyCheck: false,
    });
    c.on('error', (e) => console.error('Redis error:', e.message));
    client = wrapTcp(c);
    return client;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new HttpError(500, 'Server is missing REDIS_URL.');
  client = new Upstash({ url, token });
  return client;
}
