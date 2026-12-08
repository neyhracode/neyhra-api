// Proxy HTTP(S) bersama (CONNECT tunnel). Bukan endpoint (berawalan _).
// Dipakai oleh _editimg.js dan _ytdl.js. Tanpa dependency baru.
// Format proxy: http://user:pass@host:port (https:// untuk proxy ber-TLS).
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';

/** Baca daftar proxy (pisah koma) dari env pertama yang terisi. */
export const proxiesFromEnv = (...names) => {
  for (const n of names) {
    const list = String(process.env[n] || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (list.length) return list;
  }
  return [];
};

export class ProxyAgent extends https.Agent {
  constructor(proxy) { super({ keepAlive: false }); this.proxy = new URL(proxy); }
  createConnection(options, callback) {
    const p = this.proxy;
    const host = options.host || options.hostname;
    const port = options.port || 443;
    const headers = { host: `${host}:${port}` };
    if (p.username) headers['proxy-authorization'] = `Basic ${Buffer.from(`${decodeURIComponent(p.username)}:${decodeURIComponent(p.password)}`).toString('base64')}`;
    const req = (p.protocol === 'https:' ? https : http).request({
      host: p.hostname, port: p.port || (p.protocol === 'https:' ? 443 : 80), method: 'CONNECT', path: `${host}:${port}`, headers, timeout: 15000,
    });
    req.on('connect', (res, socket) => {
      if (res.statusCode !== 200) { socket.destroy(); callback(new Error(`Proxy CONNECT ${res.statusCode}`)); return; }
      const t = tls.connect({ socket, servername: host }, () => callback(null, t));
      t.on('error', callback);
    });
    req.on('error', callback);
    req.on('timeout', () => req.destroy(new Error('Proxy timeout')));
    req.end();
  }
}

/**
 * fetch() lewat proxy. Mengembalikan objek mirip Response (status, headers.get, text()).
 * Error jaringan dilempar apa adanya; timeout -> Error bernama 'TimeoutError'.
 */
export function proxyFetch(url, { method = 'GET', headers = {}, body = null, proxy, timeout = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request(u, { method, headers: { 'accept-encoding': 'identity', ...headers }, agent: new ProxyAgent(proxy), timeout }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({
          status: res.statusCode,
          headers: { get: (k) => { const v = res.headers[String(k).toLowerCase()]; return Array.isArray(v) ? v.join(', ') : v ?? null; } },
          text: async () => buf.toString('utf8'),
        });
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.on('timeout', () => { const e = new Error('Request timeout'); e.name = 'TimeoutError'; req.destroy(e); });
    if (body) req.write(body);
    req.end();
  });
}
