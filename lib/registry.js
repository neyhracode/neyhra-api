import { readdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '@napi-rs/canvas'; // dipakai endpoint tulis (modul native, harus ikut dibundel Vercel)
import 'cheerio'; // dipakai endpoint nsfw/xnxx (file endpoint dimuat dinamis, jadi dibundel lewat sini)

/**
 * Membaca semua file di lib/endpoints/ (kecuali yang berawalan "_") sebagai endpoint.
 * Menambah endpoint = cukup membuat satu file baru di folder itu. Tidak ada daftar yang perlu diedit,
 * dan docs membaca hasilnya dari GET /api/catalog.
 *
 * Kalau satu endpoint butuh paket npm baru, tambahkan juga `import 'nama-paket';` di sini
 * supaya Vercel ikut membundel paket itu (file endpoint dimuat dinamis, jadi tidak ikut terlacak otomatis).
 */

const DIR = fileURLToPath(new URL('./endpoints/', import.meta.url));
let loading;
let routeIndex = new Map();
let catalogCache = null;
const skippedList = [];

export function routes() {
  if (!loading) loading = load().catch((e) => { loading = null; throw e; });
  return loading;
}

async function load() {
  const files = (await readdir(DIR)).filter((f) => /^[A-Za-z0-9-]+\.js$/.test(f)).sort();
  const loaded = await Promise.all(files.map(async (f) => {
    try {
      const r = (await import(pathToFileURL(DIR + f).href)).default;
      if (!r || typeof r.run !== 'function') throw new Error('needs a default export with a run() function');
      const name = r.name || f.slice(0, -3);
      const category = r.category || 'General';
      // Path publik: /api/<kategori>/<nama>, mis. category 'Maker' + tulis.js -> /api/maker/tulis
      return { method: 'GET', params: [], ...r, category, name, key: `${slugify(category)}/${name}` };
    } catch (e) {
      skippedList.push({ file: f, error: String(e.message).split('\n')[0] });
      console.error(`Endpoint ${f} skipped: ${e.message}`); // satu file rusak tidak mematikan yang lain
      return null;
    }
  }));
  const list = loaded.filter(Boolean);
  const idx = new Map();
  for (const r of list) {
    let arr = idx.get(r.key);
    if (!arr) idx.set(r.key, (arr = []));
    arr.push(r);
  }
  routeIndex = idx;
  catalogCache = null;
  return list;
}

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** key = 'kategori/nama' (tanpa slash di depan). O(1) lookup via Map index. */
export const findRoutes = async (key) => {
  await routes();
  return routeIndex.get(key) || [];
};
/** Endpoint yang gagal dimuat (untuk debug lewat /api/health?debug=1). */
export const skippedEndpoints = async () => { await routes(); return skippedList; };
export const endpointCount = async () => (await routes()).length;

/**
 * Pembatasan Premium. Dua cara di file endpoint:
 *   premium: true                                  -> seluruh endpoint khusus Premium/VIP
 *   nsfw: [{ n: 'mode', v: ['r18', 'all'] }]       -> hanya nilai parameter itu yang NSFW (khusus Premium/VIP)
 * Mengembalikan pesan penolakan, atau null kalau request boleh lanjut.
 */
export function gateReason(route, query) {
  if (route.premium === true) return 'This endpoint is for Premium and VIP only. Upgrade your plan at /profile.';
  for (const g of Array.isArray(route.nsfw) ? route.nsfw : []) {
    const raw = query[g.n];
    if (raw === undefined || raw === null || raw === '') continue;
    const v = String(raw).trim().toLowerCase();
    if (g.v.includes(v)) return `NSFW content (${g.n}=${v}) is for Premium and VIP only. Upgrade your plan at /profile.`;
  }
  return null;
}

const rulesOf = (r) => (Array.isArray(r.nsfw) ? r.nsfw : []);
// nsfw: true = endpoint NSFW (tag saja, boleh dipakai Free kecuali ditambah premium: true); nsfw: [aturan] = opsi tertentu NSFW + Premium
const tagsOf = (r) => [...(r.nsfw === true || rulesOf(r).length ? ['nsfw'] : []), ...(r.premium === true || rulesOf(r).length ? ['premium'] : [])];

/** Bentuk data yang dibaca docs (GET /api/catalog), di-cache di memori. */
export async function catalog() {
  if (catalogCache) return catalogCache;
  const cats = [];
  for (const r of await routes()) {
    let c = cats.find((x) => x.name === r.category);
    if (!c) cats.push((c = { name: r.category, eps: [] }));
    c.eps.push({
      m: r.method, path: '/api/' + r.key, desc: r.desc || '',
      params: r.params.map((p) => { const g = rulesOf(r).find((x) => x.n === p.n); return g ? { ...p, lock: g.v } : p; }),
      mock: r.example || {},
      ...(tagsOf(r).length ? { tags: tagsOf(r) } : {}), ...(r.premium === true ? { premiumOnly: true } : {}),
      ...(r.ok ? { ok: r.ok } : {}), ...(r.image ? { image: true } : {}), ...(r.codes ? { codes: r.codes } : {}),
    });
  }
  catalogCache = cats;
  return cats;
}
