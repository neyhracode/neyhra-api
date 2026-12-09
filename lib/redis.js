import { Redis as Upstash } from '@upstash/redis';
import IORedis from 'ioredis';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Antarmuka key-value untuk app (get, set, del, incr, pipeline).
 * Mode:
 *  - REDIS_MODE=local (atau tidak ada REDIS_URL / UPSTASH_*) -> Local in-memory store + auto-save ke .data/store.json (0ms, tanpa Redis eksternal)
 *  - REDIS_URL (redis:// atau rediss://) -> Redis via TCP (ioredis)
 *  - UPSTASH_REDIS_REST_URL/TOKEN (atau KV_REST_API_*) -> Upstash REST
 */

const STORE_FILE = fileURLToPath(new URL('../.data/store.json', import.meta.url));

const parse = (v) => {
  if (v === null || v === undefined) return null;
  try { return JSON.parse(v); } catch { return v; }
};
const stringify = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

function createLocalStore() {
  const map = new Map(); // key -> { v, exp }
  let dirty = false;
  let saveTimer = null;

  // Muat data tersimpan dari disk jika ada
  try {
    if (existsSync(STORE_FILE)) {
      const raw = JSON.parse(readFileSync(STORE_FILE, 'utf8'));
      const now = Date.now();
      for (const [k, entry] of Object.entries(raw)) {
        if (!entry || (entry.exp && entry.exp <= now)) continue;
        map.set(k, entry);
      }
    }
  } catch (e) {
    console.error('Local store load failed:', e.message);
  }

  function flushSync() {
    if (!dirty) return;
    dirty = false;
    try {
      mkdirSync(dirname(STORE_FILE), { recursive: true });
      const now = Date.now();
      const obj = {};
      for (const [k, entry] of map.entries()) {
        if (entry.exp && entry.exp <= now) { map.delete(k); continue; }
        obj[k] = entry;
      }
      const tmp = STORE_FILE + '.tmp';
      writeFileSync(tmp, JSON.stringify(obj), 'utf8');
      renameSync(tmp, STORE_FILE);
    } catch (e) {
      console.error('Local store save failed:', e.message);
    }
  }

  function scheduleSave() {
    dirty = true;
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flushSync();
    }, 5000);
    saveTimer.unref();
  }

  // Bersihkan key kedaluwarsa tiap 10 menit
  setInterval(() => {
    const now = Date.now();
    for (const [k, entry] of map.entries()) {
      if (entry.exp && entry.exp <= now) map.delete(k);
    }
  }, 600_000).unref();

  process.on('beforeExit', flushSync);
  process.on('exit', flushSync);

  function getEntry(k) {
    const e = map.get(k);
    if (!e) return null;
    if (e.exp && e.exp <= Date.now()) {
      map.delete(k);
      return null;
    }
    return e;
  }

  function doIncr(k) {
    const e = getEntry(k);
    const next = (Number(e ? e.v : 0) || 0) + 1;
    map.set(k, { v: next, exp: e ? e.exp : 0 });
    scheduleSave();
    return next;
  }

  function doExpire(k, seconds) {
    const e = getEntry(k);
    if (!e) return 0;
    e.exp = Date.now() + Number(seconds) * 1000;
    scheduleSave();
    return 1;
  }

  return {
    async get(k) {
      const e = getEntry(k);
      return e ? e.v : null;
    },
    async set(k, v, opts = {}) {
      const exp = opts.ex ? Date.now() + Number(opts.ex) * 1000 : 0;
      map.set(k, { v, exp });
      scheduleSave();
      return 'OK';
    },
    async del(...keys) {
      let n = 0;
      for (const k of keys) {
        if (map.delete(k)) n++;
      }
      if (n) scheduleSave();
      return n;
    },
    async incr(k) {
      return doIncr(k);
    },
    pipeline() {
      const ops = [];
      const api = {
        incr(k) { ops.push(() => doIncr(k)); return api; },
        expire(k, s) { ops.push(() => doExpire(k, s)); return api; },
        async exec() { return ops.map((fn) => fn()); },
      };
      return api;
    },
  };
}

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

  if (String(process.env.REDIS_MODE || '').toLowerCase() === 'local') {
    client = createLocalStore();
    return client;
  }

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
  if (url && token) {
    client = new Upstash({ url, token });
    return client;
  }

  // Default di VPS: pakai local store bawaan tanpa perlu Redis eksternal
  client = createLocalStore();
  return client;
}
