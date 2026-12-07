# NeyhraAPI di Vercel (Firebase + Upstash)

```
public/            situs statis: index, docs, login, profile, 404, auth.js, firebase-config.js
api/[...slug].js   satu serverless function untuk semua /api/*
lib/               kode server (Firebase Admin, Redis, rate limit)
lib/endpoints/     SATU FILE PER ENDPOINT (ping.js, ytpost.js, ...) + index.js sebagai daftar
vercel.json        cleanUrls (/docs, /login) + rewrite /s/:code -> short link
firestore.rules    kunci Firestore: browser tidak boleh akses langsung
```

## Pembagian tugas

| Layanan | Dipakai untuk |
|---|---|
| Firebase Auth | Login Google (di browser) |
| Firestore | Data permanen: `users/{uid}` (plan, saldo, api key), `keys/{sha256}` |
| Upstash Redis | Cepat dan sementara: hitung kuota harian per user, cache API key -> user, short link + klik, counter "Requests served" |

Kenapa Redis: tiap request API harus cek kuota dan menambah hitungan. Kalau itu ke Firestore, boros
(batas gratis 50 ribu baca / 20 ribu tulis per hari) dan lambat. Redis memang dibuat untuk ini.

## Setup

### 1. Firebase
1. Console -> project baru -> **Build -> Authentication -> Get started -> Google -> Enable**.
2. **Authentication -> Settings -> Authorized domains**: tambahkan domain Vercel kamu
   (`xxx.vercel.app` dan `api.neyhraplayground.my.id`). Tanpa ini login gagal `auth/unauthorized-domain`.
3. **Build -> Firestore Database -> Create database** (mode production). Tab **Rules**: tempel isi `firestore.rules`.
4. **Project settings -> General -> Your apps -> Web (`</>`)**: salin config ke `public/firebase-config.js`.
5. **Project settings -> Service accounts -> Generate new private key**. Isi file JSON itu (satu baris,
   atau di-base64) dipakai untuk env `FIREBASE_SERVICE_ACCOUNT`. Jangan commit file ini.

### 2. Redis
Cara paling simpel: pakai Redis apa saja (Redis Cloud, Railway, VPS, dll) dan isi satu env `REDIS_URL`
(format `redis://default:PASSWORD@host:6379`, atau `rediss://` kalau TLS).

Alternatif Upstash REST: buat database Redis di upstash.com, salin REST URL dan token. Atau di Vercel: Storage / Marketplace ->
Upstash for Redis, lalu env `KV_REST_API_URL` dan `KV_REST_API_TOKEN` terisi otomatis (sudah didukung).

### 3. Deploy
Push ke GitHub, Import di Vercel (Framework: Other, tanpa build command), lalu isi Environment Variables:
`FIREBASE_SERVICE_ACCOUNT` dan `REDIS_URL` (atau pasangan `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`). Deploy ulang.
Domain: Settings -> Domains -> tambahkan `api.neyhraplayground.my.id`.

Cara lain: `npm i -g vercel` lalu `vercel` di folder ini.

## Mengubah plan / saldo (manual, sampai ada halaman admin)
Firebase Console -> Firestore -> `users/{uid}`:
- `plan`: `free` | `premium` | `vip`
- `planExpiresAt`: epoch milidetik kapan plan habis (contoh: `1767225600000`). Kosong = tidak kedaluwarsa.
- `balance`: saldo dalam Rupiah.
Perubahan plan terbaca maksimal 60 detik kemudian (cache Redis).

## Halaman /profile
Plan aktif + sisa kuota, saldo, tombol top-up (WhatsApp/Telegram), beli plan pakai saldo (1 hari / 10 hari / 1 bulan), riwayat order.
Harga ada di `lib/plans.js` (`prices`), **ubah sesuai harga aslimu**. Beli plan yang sama = diperpanjang dari tanggal habis;
beli plan lain = langsung ganti, sisa waktu plan lama tidak dibawa. Top-up saldo masih manual lewat Firestore (`balance`).

## Menambah endpoint baru
1. Buat `lib/endpoints/namanya.js` berisi `export default { method:'GET', path:/^namanya$/, handler: async (ctx)=>({status:200,result:{...}}) }`
   (`ctx` punya `uid`, `query`, `body`, `origin`).
2. Daftarkan di `lib/endpoints/index.js`.
3. Tambahkan ke `CATS` di `public/docs.html` supaya muncul di docs. Kuota dan auth otomatis.

## Endpoint
Semua pakai header `X-API-Key`, kuota reset 00:00 UTC, lewat batas -> 429.
`GET /api/ping`, `GET /api/echo?query=`, `GET /api/shorten?url=`, `GET /api/qr?text=&size=`,
`POST /api/links {url, alias?}`, `GET /api/links/{id}`,
`GET /api/ytpost?url=<link post atau id>&max_width=0` (URL gambar full-res dari YouTube Community Post).
`GET /api/video-info` dan `POST /api/convert` masih mengembalikan 501 (belum dibuat).
Tanpa key: `GET /api/health`, `GET /api/stats`, `GET /s/{code}` (redirect).
Untuk situs: `GET /api/me`, `POST /api/me/key`, `POST /api/me/purchase`, `GET /api/me/orders` (pakai token login Firebase).
