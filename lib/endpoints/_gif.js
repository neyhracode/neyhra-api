// Helper GIF untuk endpoint ugoira-gif: baca zip, kuantisasi warna, tulis GIF animasi.
// Tanpa dependency baru: zip lewat node:zlib, decode/resize frame lewat @napi-rs/canvas (sudah terpasang).
import { inflateRawSync } from 'node:zlib';
import { createCanvas, loadImage } from '@napi-rs/canvas';

/* ---------------------------------- zip ---------------------------------- */

/** Baca zip (stored/deflate) jadi Map nama-file -> Buffer. */
export function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('zip tidak valid');
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip rusak');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('zip rusak');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    if (method === 0) files.set(name, raw);
    else if (method === 8) files.set(name, inflateRawSync(raw));
    else throw new Error('metode kompresi zip tidak didukung');
  }
  return files;
}

/* ------------------------------ kuantisasi ------------------------------- */

const TRANSPARENT = 255; // index 255 dicadangkan untuk "piksel tidak berubah"

/** Palet 255 warna (median cut di histogram 5-bit) + tabel cari-cepat 32768 entri. */
function buildPalette(frames) {
  const cnt = new Float64Array(32768), sr = new Float64Array(32768), sg = new Float64Array(32768), sb = new Float64Array(32768);
  let total = 0;
  for (const f of frames) total += f.length >> 2;
  const stride = Math.max(1, Math.floor(total / 400000));
  for (const f of frames) {
    for (let i = 0; i < f.length; i += 4 * stride) {
      const r = f[i], g = f[i + 1], b = f[i + 2];
      const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      cnt[k]++; sr[k] += r; sg[k] += g; sb[k] += b;
    }
  }
  const bins = [];
  for (let k = 0; k < 32768; k++) if (cnt[k]) bins.push(k);
  const chan = (k, c) => (c === 0 ? k >> 10 : c === 1 ? (k >> 5) & 31 : k & 31);
  let boxes = [{ bins, n: bins.reduce((a, k) => a + cnt[k], 0) }];
  while (boxes.length < 255) {
    let bi = -1, best = 0;
    for (let i = 0; i < boxes.length; i++) if (boxes[i].bins.length > 1 && boxes[i].n > best) { best = boxes[i].n; bi = i; }
    if (bi < 0) break;
    const box = boxes[bi];
    let axis = 0, span = -1;
    for (let c = 0; c < 3; c++) {
      let lo = 31, hi = 0;
      for (const k of box.bins) { const v = chan(k, c); if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo > span) { span = hi - lo; axis = c; }
    }
    box.bins.sort((a, b) => chan(a, axis) - chan(b, axis));
    let acc = 0, cut = 0;
    for (; cut < box.bins.length - 1; cut++) { acc += cnt[box.bins[cut]]; if (acc >= box.n / 2) break; }
    const a = box.bins.slice(0, cut + 1), b = box.bins.slice(cut + 1);
    const na = a.reduce((s, k) => s + cnt[k], 0);
    boxes[bi] = { bins: a, n: na };
    boxes.push({ bins: b, n: box.n - na });
  }
  const pal = new Uint8Array(256 * 3);
  boxes.forEach((box, i) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (const k of box.bins) { r += sr[k]; g += sg[k]; b += sb[k]; n += cnt[k]; }
    pal[i * 3] = Math.round(r / n); pal[i * 3 + 1] = Math.round(g / n); pal[i * 3 + 2] = Math.round(b / n);
  });
  const size = boxes.length;
  const lut = new Uint8Array(32768);
  for (let k = 0; k < 32768; k++) {
    const r = ((k >> 10) << 3) | 4, g = (((k >> 5) & 31) << 3) | 4, b = ((k & 31) << 3) | 4;
    let best = 0, bd = Infinity;
    for (let i = 0; i < size; i++) {
      const dr = pal[i * 3] - r, dg = pal[i * 3 + 1] - g, db = pal[i * 3 + 2] - b;
      const d = dr * dr + dg * dg + db * db;
      if (d < bd) { bd = d; best = i; }
    }
    lut[k] = best;
  }
  return { pal, lut };
}

/* --------------------------------- GIF/LZW ------------------------------- */

function lzw(idx) {
  const MIN = 8, CLEAR = 256, EOI = 257;
  const out = [];
  let cur = 0, shift = 0, size = MIN + 1, next = EOI + 1;
  const HS = 16384, MASK = HS - 1;
  const keys = new Int32Array(HS).fill(-1), vals = new Int32Array(HS);
  const put = (code) => {
    cur |= code << shift; shift += size;
    while (shift >= 8) { out.push(cur & 255); cur >>>= 8; shift -= 8; }
  };
  put(CLEAR);
  let prefix = idx[0];
  for (let i = 1; i < idx.length; i++) {
    const c = idx[i], key = (prefix << 8) | c;
    let h = (Math.imul(key, 2654435761) >>> 18) & MASK;
    while (keys[h] !== -1 && keys[h] !== key) h = (h + 1) & MASK;
    if (keys[h] === key) { prefix = vals[h]; continue; }
    put(prefix);
    if (next === 4096) {
      put(CLEAR); keys.fill(-1); next = EOI + 1; size = MIN + 1;
    } else {
      if (next >= (1 << size)) size++;
      keys[h] = key; vals[h] = next++;
    }
    prefix = c;
  }
  put(prefix);
  put(EOI);
  if (shift > 0) out.push(cur & 255);
  const bytes = Buffer.from(out);
  const blocks = [Buffer.from([MIN])];
  for (let i = 0; i < bytes.length; i += 255) {
    const part = bytes.subarray(i, i + 255);
    blocks.push(Buffer.from([part.length]), part);
  }
  blocks.push(Buffer.from([0]));
  return Buffer.concat(blocks);
}

const u16 = (n) => Buffer.from([n & 255, (n >> 8) & 255]);

/**
 * Rakit GIF dari frame RGBA mentah (semua ukuran w x h).
 * Satu palet global, hanya area yang berubah yang ditulis (index 255 = transparan),
 * tol = toleransi warna (kuadrat jarak RGB) supaya noise kompresi JPEG tidak ikut disimpan.
 */
export function encodeGif(rgba, delays, w, h, tol = 0) {
  const { pal, lut } = buildPalette(rgba);
  const parts = [Buffer.from('GIF89a'), u16(w), u16(h), Buffer.from([0xf7, 0, 0]), Buffer.from(pal.buffer, pal.byteOffset, 768),
    Buffer.from([0x21, 0xff, 0x0b]), Buffer.from('NETSCAPE2.0'), Buffer.from([3, 1, 0, 0, 0])];
  const shown = new Uint8Array(w * h).fill(TRANSPARENT); // index yang sedang tampil di layar
  const idx = new Uint8Array(w * h);
  let carry = 0; // sisa pembulatan delay (GIF hanya 1/100 dtk) supaya rata-rata fps tetap akurat
  rgba.forEach((f, fi) => {
    for (let i = 0, j = 0; j < idx.length; i += 4, j++) idx[j] = lut[((f[i] >> 3) << 10) | ((f[i + 1] >> 3) << 5) | (f[i + 2] >> 3)];
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    const keep = new Uint8Array(w * h); // 1 = piksel ini harus ditulis ulang
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const j = y * w + x, a = idx[j], b = shown[j];
        if (a === b) continue;
        if (b !== TRANSPARENT && tol > 0) {
          const dr = pal[a * 3] - pal[b * 3], dg = pal[a * 3 + 1] - pal[b * 3 + 1], db = pal[a * 3 + 2] - pal[b * 3 + 2];
          if (dr * dr + dg * dg + db * db <= tol) continue;
        }
        keep[j] = 1;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    const want = delays[fi] / 10 + carry;
    const delay = Math.max(2, Math.round(want));
    carry = Math.max(-1, Math.min(1, want - delay));
    if (x1 < 0) { x0 = 0; y0 = 0; x1 = 0; y1 = 0; } // tidak ada perubahan: 1 piksel transparan
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const sub = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const j = (y0 + y) * w + (x0 + x);
        if (keep[j]) { sub[y * bw + x] = idx[j]; shown[j] = idx[j]; } else sub[y * bw + x] = TRANSPARENT;
      }
    }
    parts.push(Buffer.from([0x21, 0xf9, 4, 0x05, delay & 255, (delay >> 8) & 255, TRANSPARENT, 0]),
      Buffer.from([0x2c]), u16(x0), u16(y0), u16(bw), u16(bh), Buffer.from([0]), lzw(sub));
  });
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

/** Decode semua frame (Buffer jpeg/png) ke RGBA mentah berukuran w x h (latar putih untuk PNG transparan). */
export async function decodeFrames(buffers, w, h) {
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  const out = [];
  for (const b of buffers) {
    const img = await loadImage(b);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    out.push(Uint8Array.from(ctx.getImageData(0, 0, w, h).data));
  }
  return out;
}

export { loadImage };
