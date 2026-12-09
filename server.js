import './lib/env.js';
import http from 'node:http';
import crypto from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import handler from './api/[...slug].js';
import { routes, catalog, endpointCount } from './lib/registry.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY_BYTES = 25 * 1024 * 1024; // 25 MB (VPS, no Vercel 4.5 MB limit)
const PUBLIC_DIR = fileURLToPath(new URL('./public', import.meta.url));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.xml']);

// Pre-load static files in public/ into memory with ETag + pre-compressed gzip
const staticCache = new Map();

async function loadStaticFiles(dir = PUBLIC_DIR, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    const full = join(dir, ent.name);
    const routePath = `${prefix}/${ent.name}`;
    if (ent.isDirectory()) {
      await loadStaticFiles(full, routePath);
      continue;
    }
    const raw = await readFile(full);
    const ext = extname(ent.name).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';
    const etag = `"${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16)}"`;
    const gz = COMPRESSIBLE.has(ext) && raw.length >= 1024 ? gzipSync(raw, { level: 6 }) : null;
    const cacheControl = ext === '.html' ? 'public, max-age=60, must-revalidate' : 'public, max-age=3600';
    const entry = { raw, gz, mime, etag, cacheControl };

    staticCache.set(routePath, entry);
    // cleanUrls support: /docs -> /docs.html, / -> /index.html
    if (ent.name === 'index.html') {
      staticCache.set(prefix || '/', entry);
    } else if (ext === '.html') {
      staticCache.set(routePath.slice(0, -5), entry);
    }
  }
}

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
}

function acceptsGzip(req) {
  const ae = req.headers['accept-encoding'];
  return typeof ae === 'string' && ae.includes('gzip');
}

function serveStatic(req, res, pathname) {
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  let entry = staticCache.get(clean);
  let status = 200;

  if (!entry) {
    entry = staticCache.get('/404.html');
    status = 404;
    if (!entry) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not Found');
      return;
    }
  }

  res.setHeader('Content-Type', entry.mime);
  res.setHeader('Cache-Control', status === 404 ? 'no-store' : entry.cacheControl);
  res.setHeader('ETag', entry.etag);

  if (status === 200 && req.headers['if-none-match'] === entry.etag) {
    res.statusCode = 304;
    res.end();
    return;
  }

  const useGz = entry.gz && acceptsGzip(req);
  const body = useGz ? entry.gz : entry.raw;
  if (useGz) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
  }
  res.setHeader('Content-Length', String(body.length));
  res.statusCode = status;
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy();
        const err = new Error('Payload too large.');
        err.status = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        const err = new Error('Invalid JSON body.');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function attachResponseHelpers(req, res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (obj) => {
    const raw = Buffer.from(JSON.stringify(obj), 'utf8');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (raw.length >= 1024 && acceptsGzip(req)) {
      const gz = gzipSync(raw, { level: 6 });
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(gz.length));
      return res.end(gz);
    }
    res.setHeader('Content-Length', String(raw.length));
    return res.end(raw);
  };
  res.send = (data) => {
    if (Buffer.isBuffer(data)) {
      if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Length', String(data.length));
      return res.end(data);
    }
    if (typeof data === 'object' && data !== null) return res.json(data);
    const raw = Buffer.from(String(data ?? ''), 'utf8');
    if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Length', String(raw.length));
    return res.end(raw);
  };
}

async function start() {
  const t0 = Date.now();
  await Promise.all([loadStaticFiles(), routes().then(() => catalog())]);
  const count = await endpointCount();

  const server = http.createServer(async (req, res) => {
    setSecurityHeaders(res);

    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }

    const pathname = url.pathname;

    // Rewrite /og.png -> /api/og
    if (pathname === '/og.png') {
      req.url = '/api/og' + url.search;
      attachResponseHelpers(req, res);
      return handler(req, res);
    }

    // API routes -> api/[...slug].js
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      attachResponseHelpers(req, res);
      if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
        try {
          req.body = await readJsonBody(req);
        } catch (e) {
          return res.status(e.status || 400).json({
            status: e.status || 400,
            error: e.status === 413 ? 'Payload Too Large' : 'Bad Request',
            message: e.message,
          });
        }
      }
      return handler(req, res);
    }

    // Static files from public/
    if (req.method === 'GET' || req.method === 'HEAD') {
      return serveStatic(req, res, pathname);
    }

    res.statusCode = 405;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Method Not Allowed');
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 130_000;

  server.listen(PORT, HOST, () => {
    console.log(`[neyhra-api] Ready on http://${HOST}:${PORT} (${count} endpoints preloaded in ${Date.now() - t0}ms)`);
  });

  const shutdown = (sig) => {
    console.log(`[neyhra-api] ${sig} received, closing server...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('[neyhra-api] Failed to start:', err);
  process.exit(1);
});
