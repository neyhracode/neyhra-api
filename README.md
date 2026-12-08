# NeyhraAPI di Vercel (Firebase + Upstash)

```
public/            situs statis: index, docs, login, profile, admin, 404, auth.js, firebase-config.js
api/[...slug].js   satu serverless function untuk semua /api/* (endpoint: /api/<kategori>/<nama> atau /api/<kategori>/<sumber>/<nama>)
lib/               kode server (Firebase Admin, Redis, rate limit)
lib/endpoints/     SATU FILE PER ENDPOINT (ping.js, ytpost.js, ...), terbaca otomatis oleh lib/registry.js
vercel.json        cleanUrls (/docs, /login) + rewrite /api/:kategori/:nama (dan /api/:kategori/:sumber/:nama) -> /api/gw?k=...
firestore.rules    kunci Firestore: browser tidak boleh akses langsung
```

## Pembagian tugas

| Layanan | Dipakai untuk |
|---|---|
| Firebase Auth | Login Google (di browser) |
| Firestore | Data permanen: `users/{uid}` (plan, saldo, api key), `keys/{sha256}` |
| Upstash Redis | Cepat dan sementara: hitung kuota harian per user, cache API key -> user, counter "Requests served" |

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

### 4. Cookie Pixiv (opsional)
Tanpa cookie, endpoint Pixiv jalan sebagai tamu: `mode=r18`, ranking `*_r18`/`r18g`, `bookmarks`, `following`, `followers` dijawab 403. Mau mengaktifkannya:
1. Login pixiv.net di browser (pakai akun khusus, bukan akun utama), buka DevTools (F12) -> Application -> Cookies -> `https://www.pixiv.net`, salin nilai `PHPSESSID` (bentuknya `12345678_abcdef...`).
2. Vercel -> project -> Settings -> Environment Variables -> tambah `PIXIV_COOKIES` dengan nilai itu (boleh nilai mentah saja, string cookie `PHPSESSID=...; ...`, atau hasil export format Netscape), centang Sensitive, lalu **Redeploy** (env baru hanya terbaca deployment baru).
3. Jalan lokal (`vercel dev`): taruh di `.env.local` (sudah di `.gitignore`). Jangan commit cookie ke GitHub.
Jangan logout dari Pixiv di browser itu, karena logout membatalkan `PHPSESSID`. Kalau suatu hari endpoint tadi mulai 403 lagi, ambil cookie baru dan ganti env-nya.

## Tag Premium & NSFW
Endpoint bisa dibatasi untuk Premium/VIP langsung di file endpoint-nya (`lib/endpoints/*.js`):
- `premium: true` -> seluruh endpoint khusus Premium/VIP, tampil dengan tag **PREMIUM** di docs.
- `nsfw: [{ n: 'mode', v: ['r18', 'all'] }]` -> hanya nilai parameter itu yang NSFW. Endpoint dapat tag **NSFW** + **PREMIUM**, opsi terkunci diberi label di docs.

User Free yang memakai bagian terkunci dijawab `403` dan request itu tidak memotong kuota. Aturannya: yang butuh cookie di server khusus Premium/VIP, yang tidak butuh cookie tetap bebas untuk Free. Terpasang di `pixiv/bookmarks`, `pixiv/following`, `pixiv/followers`, `pixiv/ugoira`, `pixiv/ugoira-gif`, `grok` dan `mimo` (seluruh endpoint), serta `pixiv/search` & `pixiv/discovery` (`mode=r18`) dan `pixiv/ranking` (`*_r18`, `r18g`).

## Respons ringkas (`full` dan `fields`)
- Endpoint yang punya pilihan versi hanya mengembalikan yang diminta. `pinterest` (`variant`) memberi `id`, `pinUrl`, `image`; `tiktok/video` (`quality`) tidak lagi menyertakan `downloads` semua kualitas; `tiktok/thumbnail` (`variant`) tidak lagi menyertakan `urls`. Tambah `full=true` untuk respons lengkap seperti dulu.
- Semua endpoint JSON bisa dipangkas dengan `fields=a,b.c`, mis. `/api/search/pinterest?q=furina&fields=image.url`. Path dicocokkan dari ujung (`id` mengenai `results[].id`), array dilewati otomatis, `status` selalu ada. `fields` tidak dikirim ke endpoint dan tidak berlaku untuk respons gambar/file.

## Ugoira jadi GIF
`GET /api/downloader/pixiv/ugoira-gif?id=<id atau link>&size=360&fps=12` (size 120-480, fps 1-50 opsional; tanpa fps dipakai timing asli Pixiv, dengan fps kecepatan putar tetap sama tapi jumlah frame mengikuti fps) mengembalikan satu file GIF animasi, dirakit dari zip ugoira ringan 600x600 dengan delay asli tiap frame. Tanpa dependency baru (zip lewat `node:zlib`, decode/resize lewat `@napi-rs/canvas`, GIF ditulis sendiri di `lib/endpoints/_gif.js`). Batas respons Vercel ~4,5 MB, jadi kalau hasil lebih dari 4,4 MB otomatis dikecilkan (ukuran + toleransi warna, lalu jumlah frame dijarangkan, durasi total tetap). Masih tidak muat -> 413. Tidak ada cache, jadi dirakit ulang tiap request.

## Kategori NSFW (XNXX)
`GET /api/nsfw/xnxx/search?q=<kata kunci>&page=1`, `GET /api/nsfw/xnxx/detail?url=<link video xnxx.com>` (metadata saja: judul, uploader, tag, thumbnail) dan `GET /api/nsfw/xnxx/download?url=<link video xnxx.com>` (link unduhan low/high/HLS, endpoint sendiri). Ketiganya berkategori **NSFW** dan bertag NSFW di docs, khusus Premium/VIP (`premium: true`). `nsfw: true` di file endpoint = tag NSFW. Butuh paket `cheerio` (sudah di `package.json`). Akses langsung ke xnxx dicoba dulu; kalau gagal otomatis lewat proxy cadangan `https://uncors.netlify.app/?destination=` (tanpa env). Endpoint detail dan download hanya menerima link https://www.xnxx.com.

## AI: MiMo (Xiaomi MiMo Studio)
`POST /api/ai/mimo` (kategori AI, khusus Premium/VIP karena butuh cookie di server). Body/query: `prompt` (wajib), `model` (`mimo-v2.6-pro` default, `mimo-v2.6-flash`, `mimo-v2.5-pro`, `mimo-v2.5`), `conversationId` (lanjut percakapan), `enableThinking`, `webSearch`, `temperature`, `topP`. Isi env Vercel `MIMO_COOKIE` (cookie aistudio.xiaomimimo.com yang memuat `xiaomichatbot_ph`; boleh string cookie, JSON array, atau format Netscape), centang Sensitive, lalu **Redeploy**. Format Netscape boleh ditempel langsung ke `MIMO_COOKIE` (isi file-nya, multi-baris tidak masalah). `MIMO_COOK_FILE` itu path ke sebuah file, bukan isi cookie, dan hanya berguna lokal (`vercel dev`) atau kalau file-nya ikut terdeploy; jangan commit file cookie ke GitHub. Alternatif lokal: file `mimocook.txt` di root. Cookie tidak bisa dikirim lewat request. Masalah di sisi server (cookie kosong, expired, host menolak, timeout) dijawab 502 dengan pesan umum "Server sedang bermasalah", detail aslinya hanya di log Vercel. Host dicoba berurutan: `https://mimo.mi.com/studio`, lalu `https://mimo.mi.com` dan `https://aistudio.xiaomimimo.com` (ganti/tambah urutan pertama lewat env `MIMO_BASE`). Cookie `mimo-mi-st_*` hanya berlaku di host tempat kamu login. Logika di `lib/endpoints/_mimo.js`.

## AI: DeepAI (chat, gambar)
`/api/ai/deepai/<aksi>` (kategori AI, path 3 segmen lewat rewrite `/api/:category/:source/:name`; logika di `lib/endpoints/_deepai.js`, satu file `deepai-*.js` per fitur, tanpa dependency baru). Tidak butuh cookie atau akun: key sementara dibuat otomatis per request. Opsional env `DEEPAI_API_KEY` (akun berbayar) menggantikannya.
- `POST chat`: `prompt` (wajib), `model` (11 model gratis, default `standard`), `preset` (16 persona, default `chat`), `url` atau `image` (vision, hanya model bervision), `webAccess`, `history` (array `[{role, content}]`, maks 40, untuk lanjut percakapan).
- `GET text2img?prompt=&style=&shape=&version=`: gambar dari teks. `style` 124 slug, `shape` `16:9|4:3|1:1|3:4|9:16`, `version` `hd|standard`, `width`/`height` opsional (128-1024), `magicRewrite`.
- `POST img2img`: `url` atau `image` + `prompt` (edit foto dari instruksi teks).
- Kategori Tools (pakai DeepAI, `url` atau `image`): `POST /api/tools/removebg` (hapus background), `POST /api/tools/hd2` (perjelas resolusi), `POST /api/tools/colorize` (warnai foto hitam putih).
- Daftar (tidak memotong kuota): `GET models`, `GET presets`, `GET styles`, `GET dimensions`.
Gambar: `url` melewati pengecekan host publik (maks 5 MB), upload `image` base64 maks 3 MB. Hasil gambar berupa link `url` dari DeepAI, bukan file. Kegagalan upstream dijawab 502/504 dengan pesan umum (detail hanya di log), kuota upstream habis -> 429.

## Downloader: YouTube (ytdl)
`GET /api/downloader/ytdl?url=<link youtube>` (kategori Downloader, via saveyt.net; logika di `lib/endpoints/_ytdl.js`, tanpa dependency baru). `key=list` (atau `key` dikosongkan): info video (`videoId`, `title`, `duration`, `thumbnail`) + daftar `options` (`720p`, `m4a`, `mp3-vbr`, dst.). `key=<salah satu key dari daftar>` (dropdown di docs berisi key umum; key yang benar-benar tersedia beda tiap video, cek lewat `key=list`): respons ditambah `downloadUrl` (signed URL CloudFront, kedaluwarsa, jadi ambil saat mau dipakai). Host selain youtube.com / music.youtube.com / youtu.be ditolak 400. Satu request melakukan analisis (dan unduhan kalau ada `key`) dengan batas total ~52 detik karena function Vercel `maxDuration: 60`; kalau upstream sibuk atau job kelamaan -> 429/504. Video yang gagal diproses (privat, age-restricted, live, dihapus) -> 400. Opsi `shownOnSite: false` adalah tier MP3 CBR lama yang tidak ditampilkan situsnya. Catatan: scraper aslinya memakai `got-scraping`; di sini memakai `fetch` biasa dengan header browser. Kalau saveyt.net menolak request dari server, itu yang pertama dicek (lihat error asli lewat key admin). Rute: akses langsung dulu; kalau upstream balas 429/502/503 atau jaringan gagal, seluruh alur (session -> analyze -> download) diulang lewat proxy web cadangan `uncors.netlify.app` (sama seperti xnxx, tanpa env), lalu proxy dari env (modul bersama `lib/endpoints/_proxy.js`), tanpa menunggu Retry-After. Opsional: isi env `YTDL_PROXIES` (pisah koma, `http://user:pass@host:port`); kalau kosong dipakai `UNWATERMARK_PROXIES`. Tanpa env, tetap ada cadangan uncors. Signed URL `downloadUrl` tetap diunduh langsung oleh klien (tidak lewat proxy).

## Downloader: YouTube 2, 3, 4 (ytdl2, ytdl3, ytdl4)
Tiga endpoint YouTube tambahan (kategori Downloader), scraper asli oleh FruatreMaou. Semuanya `GET`, parameter `url` wajib berupa link youtube.com / music.youtube.com / youtu.be (host lain -> 400), tanpa dependency baru. Fetch, timeout, dan pemetaan error ada di `lib/endpoints/_ytfetch.js`: total ~52 detik per request (Vercel `maxDuration: 60`), upstream sibuk (429/502/503) -> 429, video tidak bisa diproses (400/404/422) -> 400, timeout/jaringan -> 504, lainnya -> 502. Detail asli hanya terlihat admin. Bentuk respons upstream diteruskan apa adanya di `result`.

- `GET /api/downloader/ytdl2?url=<link>&mode=<mode>` (youtubetoolkit.com; logika di `_ytdl2.js`). `mode=list` (default): hasil analisis video. `mode` lain: `{ analyze, resolve }` dengan link unduhan hasil resolve. Mode: `video:4k`, `video:1440`, `video:1080`, `video:720`, `video:480`, `video:360` (MP4) dan `audio:320`, `audio:192`, `audio:128` (MP3). Alur: GET halaman (cookie + CSRF) -> POST analyze -> POST resolve.
- `GET /api/downloader/ytdl3?url=<link>` (snapany.com; logika di `_ytdl3.js`). Mengembalikan seluruh stream di `medias[]`: `media_type: video` (dengan `variants[]`: `quality`, `quality_label`, `fps`, `video_ext`, `video_codec`, `video_url`, `video_proxy_url`) dan `media_type: audio` (`resource_url`, `resource_proxy_url`). Request ditandatangani HMAC-SHA256 (header `G-Footer`).
- `GET /api/downloader/ytdl4?url=<link>&mode=<video|audio>` (youtubedownloader.com.in; logika di `_ytdl4.js`). `mode=video` (default) atau `audio`. Hasilnya `files[]` berisi `download`, `pipe`, `quality`, `size`, `thumb`, `video_id`.

Catatan: ketiganya memakai akses langsung (tanpa proxy cadangan seperti `ytdl`). Kalau upstream menolak request dari server, cek error asli lewat key admin.

## Pesan error sisi server
**Admin melihat error asli.** Kalau API key yang dipakai milik admin (uid di `ADMIN_UIDS`, atau email akunnya di `ADMIN_EMAILS`, sama seperti halaman /admin), penyamaran dimatikan: status dan pesan asli dari upstream/crash dikembalikan, ditambah `"admin": true` di respons. Dicek hanya saat request error (hasilnya di-cache 5 menit di Redis, jadi perubahan daftar admin bisa tertunda sampai 5 menit). Endpoint yang menyamarkan sendiri (mis. `mimo`, `deepai`) menyimpan penyebab aslinya lewat `new HttpError(502, 'pesan umum', { detail: 'penyebab asli' })`; `detail` hanya terlihat oleh admin. Pemakai biasa tidak berubah.
Masalah di sisi server (cookie/sesi server kosong atau expired, upstream menolak atau timeout, konfigurasi hilang, crash) tidak pernah menampilkan detailnya ke pemakai API. Responsnya selalu `Server sedang bermasalah. Coba lagi nanti.` (status 502, atau 500 untuk crash), dan rate limit upstream menjadi 429 `Server sedang sibuk. Coba lagi nanti.` Detail aslinya hanya ada di log Vercel. Pengaturannya terpusat di `lib/http.js` (`fail()`, `maskEndpointError()`) dan `lib/gateway.js`. Kegagalan yang memang disebabkan input pemakai (mis. URL gambar yang tidak bisa diunduh, `prompt` kosong, hasil tidak ditemukan) tetap menampilkan pesan spesifik: tandai dengan `new HttpError(502, 'pesan', { expose: true })`.

## Halaman /admin (kasih Premium / VIP)
Buka `https://<domainmu>/admin`, login Google, lalu cari user lewat email atau user ID (atau klik **Premium & VIP users** untuk daftar yang sedang aktif).
Klik **Manage**: pilih plan (Premium / VIP / Free untuk mencabut), durasi (1, 7, 10, 30, 90 hari, jumlah hari bebas, atau tanpa kedaluwarsa),
dan opsional ubah saldo (angka negatif = kurangi). Tombol simpan butuh dua klik (Save changes -> Confirm). Plan baru langsung berlaku (cache Redis plan dibuang).
- Plan yang sama dan masih aktif: durasi ditambahkan dari tanggal habis. Plan berbeda atau sudah habis: mulai dari sekarang (sama seperti pembelian di /profile).
- Siapa yang boleh jadi admin: isi env `ADMIN_EMAILS` di Vercel (email Google, pisah koma, contoh `kamu@gmail.com,temen@gmail.com`), lalu redeploy.
  Opsional `ADMIN_UIDS` (uid Firebase, pisah koma). Kalau keduanya kosong, tidak ada yang bisa masuk /admin.
- Semua perubahan dicatat di Firestore koleksi `adminLogs` (siapa, ke siapa, sebelum, sesudah).
- API key user tidak pernah dikirim ke halaman admin.
- Endpoint: `GET /api/admin-users?q=&filter=paid` dan `POST /api/admin-grant {uid, plan, days, permanent, balanceDelta}` (token login Firebase, hanya admin).

Cara manual lewat Firebase Console tetap bisa: `users/{uid}` -> `plan` (`free` | `premium` | `vip`), `planExpiresAt` (epoch ms, kosong = tidak kedaluwarsa), `balance` (Rupiah).

## Halaman /profile
Plan aktif + sisa kuota, saldo, tombol top-up (WhatsApp/Telegram), beli plan pakai saldo (1 hari / 10 hari / 1 bulan), riwayat order.
Harga ada di `lib/plans.js` (`prices`), **ubah sesuai harga aslimu**. Beli plan yang sama = diperpanjang dari tanggal habis;
beli plan lain = langsung ganti, sisa waktu plan lama tidak dibawa. Top-up saldo dikonfirmasi lewat halaman /admin (kolom Change balance).

## Menambah endpoint baru
Buat SATU file di `lib/endpoints/` (path = `/api/<kategori>/<nama file>`, mis. category `General` + `hello.js` -> `GET /api/general/hello`). Selesai:
daftar endpoint dan docs terbaca otomatis (docs mengambilnya dari `GET /api/catalog`).

```js
import { text } from './_util.js';   // _util.js juga mengekspor HttpError

export default {
  category: 'General',            // kategori di docs (kategori baru otomatis dibuat)
  desc: 'Sapa seseorang.',
  // method: 'POST',              // default GET (GET pakai query, POST pakai JSON body)
  // free: true,                  // tidak memotong kuota harian (key tetap dicek)
  params: [{ n: 'name', req: 1, ph: 'Budi' }],        // input di docs (t:'number' untuk angka)
  example: { status: 200, result: { message: 'Halo Budi' } },
  // codes: ['404'],              // kode error tambahan di docs
  run: (ctx) => ({ status: 200, result: { message: 'Halo ' + text(ctx.query.name, 50, 'name') } }),
};
```
`ctx` berisi `uid`, `query`, `body`, `origin`. Input salah: `throw new HttpError(400, 'pesan')`.
Auth dan kuota otomatis. File berawalan `_` tidak dianggap endpoint. File yang rusak dilewati (dicatat di log), endpoint lain tetap jalan.
Kalau endpoint butuh paket npm baru, tambahkan juga `import 'nama-paket';` di `lib/registry.js` supaya ikut dibundel Vercel.

## Endpoint
Semua endpoint ada di bawah `/api/<kategori>/<endpoint>` dan pakai header `X-API-Key`, kuota reset 00:00 GMT+7 (WIB), lewat batas -> 429.
`GET /api/general/ping` (cek key, tidak memotong kuota), `GET /api/downloader/ytpost?url=<link post atau id>&max_width=0`
(URL gambar full-res dari YouTube Community Post, kategori Downloader).
`GET /api/maker/tulis?text=<teks>&format=jpg|png&scale=1-4` (kategori Maker, respons GAMBAR langsung, bukan JSON; butuh file asli `lib/assets/canvas-tulis.js`).
`GET /api/maker/memeKetagihan?title=<judul>&desc=<deskripsi>&format=jpg|png`, `GET /api/maker/quoteTimothy?title=<judul>&desc=<deskripsi>&format=jpg|png`,
`GET /api/maker/fakeCh?profile=<url foto>&name=<nama>&followers=<n>&description=<teks>&created=dd-mm-yyyy&reached=<n>&clean=<n>` (semua kategori Maker, respons GAMBAR langsung; aset di `lib/assets/canvas-memeKetagihan.js`, `canvas-kataTimothy.js`, `canvas-fakeCh.js`; `profile` hanya menerima URL http/https publik, maks 5 MB).
`GET /api/search/pinterest?q=<kata kunci>&count=1-50&variant=orig|736x|474x|236x` (kategori Search, cari pin Pinterest, video dilewati, hasil diacak; logika scraper di `lib/endpoints/_pinterest.js`).
`GET /api/stalk/stalkml?id=<user id>&zone=<zone id>` (kategori Stalk, nickname dan negara akun Mobile Legends; mengecek 3 provider publik paralel; logika di `lib/endpoints/_stalkml.js`).
`GET /api/downloader/aio?url=<link>` (kategori Downloader, daftar link unduhan video/audio/foto dari banyak platform via vidssave.com; logika di `lib/endpoints/_aio.js`).
`POST /api/ai/editimg` (kategori AI, edit foto dengan AI dari prompt: `url` atau upload `image`, `prompt`, `model` flux_kontext|nano_banana, `ratio`; 1 gambar = edit, 2-5 = fusion; logika di `lib/endpoints/_editimg.js`). Tidak ada proxy publik bawaan: isi env `UNWATERMARK_PROXIES` (pisah koma) untuk rotasi proxy dan `UNWATERMARK_TOKEN` untuk model berbayar. `vercel.json` memberi function `maxDuration: 60` karena proses edit bisa 10-40 detik.
`GET /api/manga/shinigami/<aksi>` (kategori Manga, scraper Shinigami, path 3 segmen lewat rewrite `/api/:category/:source/:name` di `vercel.json`; logika di `lib/endpoints/_shinigami.js`). Aksi: `list` (filter lengkap), `latest`, `top?filter=daily|weekly|all_time`, `recommend?format=manga|manhwa|manhua`, `recommendation-lists`, `search?q=`, `taxonomy?type=genre`, `detail?id=<uuid manga>`, `chapters?id=<uuid manga>`, `download?id=<uuid chapter>` (URL gambar tiap halaman), `comments?id=<uuid>`, `full?id=<uuid manga>&chapters=20&images=false`.
`GET /api/apk/happymod/<aksi>` (kategori APK, scraper HappyMod happymod.to + mirror happymod.net, path 3 segmen lewat rewrite `/api/:category/:source/:name`; logika di `lib/endpoints/_happymod.js`, satu file `happymod-*.js` per aksi). Aksi: `home` (latest, popular, featured), `catalog?type=games|apps|new&page=`, `search?q=&page=`, `detail?slug=` (info mod, versi, ukuran, screenshot, link ke halaman unduh), `download?slug=` (link unduhan: halaman unduh, daftar versi dari happymod.net, dan `directApkUrl` kalau berhasil di-resolve; reCAPTCHA tidak ditembus). `slug` boleh slug lengkap (`minecraft-mod/com.mojang.minecraftpe`), nama paket, kata kunci, atau link happymod.to; link domain lain ditolak 400.
`GET /api/anime/mirainime/<aksi>` (kategori Anime, scraper mirainime.com; logika di `lib/endpoints/_mirainime.js`, satu file `mirainime-*.js` per aksi). Aksi: `home`, `ongoing?page=`, `upcoming?page=`, `list?page=`, `genres`, `genre?genre=<slug>&page=`, `search?q=&page=`, `detail?slug=` (info + daftar episode), `streams?slug=&episode=` (URL MP4/HLS/sumber lain; token stream diambil otomatis dari halaman episode). `slug` boleh slug atau link mirainime.com/anime/...; RSS tidak dijadikan endpoint.
`GET /api/anime/otakudesu/<aksi>` (kategori Anime, scraper otakudesu.blog dengan cadangan mirror otakudesu.natee.my.id; logika di `lib/endpoints/_otakudesu.js`, satu file `otakudesu-*.js` per aksi). Aksi: `ongoing?page=`, `completed?page=`, `search?q=`, `genres`, `genre?genre=<slug>&page=`, `schedule` (jadwal rilis per hari), `list` (indeks A-Z), `detail?slug=` (info, genre, sinopsis, daftar episode, `batchUrl`), `episode?url=` (link download per kualitas/host + mirror stream), `batch?slug=` (link download batch). Setiap respons membawa `via: blog|mirror`; situs asli dicoba dulu, kalau diblok (403/429/Cloudflare), error server, atau hasil kosong, otomatis pindah ke mirror. `slug` boleh slug atau link otakudesu; host lain ditolak 400. `episode?url=` menerima `url` dari `detail` (`.../episode/<slug>` untuk blog, `/anime/<slug>/episodes/<N>` untuk mirror) atau bentuk ringkas `<slug-anime>/<N>` (hanya mirror). Nilai `url` di hasil `detail` mengikuti sumbernya, jadi teruskan apa adanya ke `episode`.
`GET /api/<kategori>/pixiv/<aksi>` (scraper Pixiv, path 3 segmen lewat rewrite `/api/:category/:source/:name` di `vercel.json`; logika di `lib/endpoints/_pixiv.js`, satu file `pixiv-*.js` per aksi). Cache Redis 2 sampai 60 menit (kecuali `discovery`), nomor halaman mulai dari 1.
- Search: `search?q=&page=&mode=safe|r18|all&order=date_d|date&target=&type=all|illust|manga&noai=&size=`, `suggest?q=`, `tag?q=`, `ranking?mode=daily|weekly|monthly|rookie|original|male|female|*_r18|r18g&content=&page=&date=YYYYMMDD`, `discovery?mode=&size=` (acak), `top-collections`.
- Stalk: `user?id=`, `works?id=&category=illust|manga&page=&size=` (karya user), `artwork?id=` (detail karya + halaman + info ugoira), `comment?id=&size=&offset=`, `collections?id=` (koleksi milik user), `collection?id=`, `bookmarks?id=`, `following?id=`, `followers?id=`. `id` boleh angka atau link pixiv.
- Downloader: `image?id=<id>&page=1&quality=original|regular|small|mini` atau `image?url=<link i.pximg.net>` (respons GAMBAR langsung, maks 4 MB, lebih besar -> 413; i.pximg.net menolak request tanpa Referer pixiv, jadi unduh lewat sini), `pages?id=` (link semua halaman), `ugoira?id=` (frame + link zip animasi).
Cookie Pixiv ditaruh di env Vercel `PIXIV_COOKIES`, bukan di file repo (lihat bagian "Cookie Pixiv" di atas). Env opsional lain: `PIXIV_RELAY` (mirror gambar kalau IP Vercel diblokir CDN pixiv, default `https://i.pixiv.re`).
`GET /api/search/tiktok/<aksi>`, `GET /api/stalk/tiktok/<aksi>`, `GET /api/downloader/tiktok/<aksi>` (scraper TikTok, path 3 segmen lewat rewrite `/api/:category/:source/:name` di `vercel.json`; logika di `lib/endpoints/_tiktok.js`, engine tikwm.com + cadangan halaman web TikTok). Search: `top`, `users`, `videos`, `photos` (`q=`), `feed?region=ID`. Stalk: `user?username=`, `videos`, `reposts`, `loved` (video yang di-like, hanya kalau akun membukanya), `comment?url=`, `video?url=`, `music?url=`. Downloader: `video?url=&quality=hd|sd|watermarked`, `music`, `images?url=&file=true&index=1` (postingan foto), `thumbnail?variant=static|origin|dynamic&file=true`, `avatar?input=<username atau link>&file=true` (`file=true` = respons gambar langsung, maks 4 MB, lebih besar -> 413; hanya TikTok, Shinigami tetap JSON). Link video, foto, musik, dan link pendek (vm/vt.tiktok.com) diterima; host selain tiktok.com ditolak. Video/audio dikirim sebagai link unduhan, bukan file, karena batas respons Vercel ~4.5 MB.
Gambar OG dinamis: `GET /og.png` (rewrite ke `/api/og`, dirender `lib/og.js`, jumlah endpoint diambil dari registry; font di `lib/assets/fonts/`). Kalau render gagal, redirect ke `public/og-static.png`.
Tanpa key: `GET /api/health`, `GET /api/stats`, `GET /api/catalog`.
API key dibuat otomatis: 7 karakter huruf kapital + angka (contoh `6MQLL83`). Key lama (`ney_...`) tetap jalan.
Untuk situs: `GET /api/me`, `POST /api/me-key`, `POST /api/me-purchase`, `GET /api/me-orders` (pakai token login Firebase).

## Tools: Scan AI Slop (scanslop)
`GET /api/tools/scanslop?url=<link website>` (kategori Tools, via sniffslop.com, by yuor; logika di `lib/endpoints/scanslop.js`, tanpa dependency baru, scraper asli memakai `axios` diganti `fetch`). Mengecek apakah sebuah website tampak buatan AI. `url` wajib http/https; bentuk respons upstream diteruskan apa adanya di `result`. Batas waktu ~52 detik (scraper asli 120 detik, tidak muat di `maxDuration: 60`): upstream sibuk -> 429, website tidak bisa di-scan -> 400, timeout/jaringan -> 504, lainnya -> 502.
