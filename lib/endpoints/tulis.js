// GET /maker/tulis?text=<teks>&format=jpg|png&scale=1-4
// Menulis teks di atas template buku tulis. Responsnya GAMBAR langsung (bukan JSON).
// Port ke ESM dari "Canvas Tulis" by Razeerh. Template + font Kalam Light (SIL OFL 1.1)
// dibaca dari script aslinya yang di-copy apa adanya ke lib/assets/canvas-tulis.js.
import { readFile } from 'node:fs/promises';
import canvas from '@napi-rs/canvas'; // default import: aman untuk modul CommonJS native
import { HttpError, text } from './_util.js';

const { createCanvas, loadImage, GlobalFonts } = canvas;

const FONT_FAMILY = 'TulisHand';
const LAYOUT = Object.freeze({
  left: 60,
  right: 303,
  firstBaseline: 90,
  lineHeight: 12.11,
  linesPerPage: 28,
  fontSize: 11.55,
  ink: 'rgba(22, 32, 46, 0.95)',
});
const MAX_CHARS = 2000;

let assets = null; // { image } setelah font terdaftar

/** Template + font diambil langsung dari script asli: lib/assets/canvas-tulis.js (cukup di-copy, tidak diubah). */
function loadAssets() {
  if (!assets) {
    assets = (async () => {
      let src;
      try {
        src = await readFile(new URL('../assets/canvas-tulis.js', import.meta.url), 'utf8');
      } catch (e) {
        console.error('tulis: lib/assets/canvas-tulis.js tidak ditemukan ->', e.message);
        throw new HttpError(500, 'File lib/assets/canvas-tulis.js belum dipasang di server.');
      }
      const grab = (name) => {
        const m = src.match(new RegExp(`const\\s+${name}\\s*=\\s*'([A-Za-z0-9+/=]+)'`));
        if (!m) throw new Error(`${name} tidak ditemukan di lib/assets/canvas-tulis.js`);
        return Buffer.from(m[1], 'base64');
      };
      if (!GlobalFonts.register(grab('FONT_B64'), FONT_FAMILY)) throw new Error('Font handwriting gagal dimuat');
      return { image: await loadImage(grab('TEMPLATE_B64')) };
    })().catch((e) => { assets = null; throw e; });
  }
  return assets;
}

function hashText(t) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function breakLongWord(word, ctx, maxWidth) {
  const chunks = [];
  let chunk = '';
  for (const char of word) {
    const next = chunk + char;
    if (chunk && ctx.measureText(next).width > maxWidth) { chunks.push(chunk); chunk = char; }
    else chunk = next;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

function wrapHardLine(line, ctx, maxWidth) {
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const out = [];
  let current = '';
  for (const word of words) {
    if (ctx.measureText(word).width > maxWidth) {
      if (current) { out.push(current); current = ''; }
      const chunks = breakLongWord(word, ctx, maxWidth);
      out.push(...chunks.slice(0, -1));
      current = chunks[chunks.length - 1] || '';
      continue;
    }
    const next = current ? `${current} ${word}` : word;
    if (!current || ctx.measureText(next).width <= maxWidth) current = next;
    else { out.push(current); current = word; }
  }
  if (current) out.push(current);
  return out.length ? out : [''];
}

function buildLines(t, ctx, maxWidth) {
  const paragraphs = t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const lines = [];
  paragraphs.forEach((paragraph, index) => {
    if (index > 0) lines.push({ text: '', blank: true });
    for (const hard of paragraph.split('\n')) {
      for (const wrapped of wrapHardLine(hard, ctx, maxWidth)) lines.push({ text: wrapped, blank: wrapped === '' });
    }
  });
  return lines;
}

function fitOnePage(lines, maxLines) {
  while (lines.length && lines[0].blank) lines.shift();
  if (lines.length <= maxLines) {
    while (lines.length && lines[lines.length - 1].blank) lines.pop();
    return { lines, overflow: false };
  }
  const page = lines.slice(0, maxLines);
  while (page.length && page[page.length - 1].blank) page.pop();
  return { lines: page, overflow: true };
}

function maxFittingChars(t, ctx, maxWidth, maxLines) {
  let low = 0, high = t.length, best = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (!fitOnePage(buildLines(t.slice(0, mid), ctx, maxWidth), maxLines).overflow) { best = mid; low = mid + 1; }
    else high = mid - 1;
  }
  return best;
}

function drawPage(ctx, image, lines, scale, seed) {
  const width = image.width * scale;
  const height = image.height * scale;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = LAYOUT.ink;
  ctx.textBaseline = 'alphabetic';
  const rand = mulberry32(seed);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.blank) continue;
    const size = (LAYOUT.fontSize + (rand() - 0.5) * 0.3) * scale;
    ctx.font = `${size}px "${FONT_FAMILY}"`;
    const x = LAYOUT.left * scale + (rand() - 0.5) * 0.8 * scale;
    const y = (LAYOUT.firstBaseline + i * LAYOUT.lineHeight) * scale + (rand() - 0.5) * 0.5 * scale;
    const angle = (rand() - 0.5) * 0.0028;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillText(line.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

async function render(raw, { scale, png }) {
  const clean = raw.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\u00a0/g, ' ').trim();
  if (!clean) throw new HttpError(400, 'Teks kosong.');

  const { image } = await loadAssets();
  const measure = createCanvas(1, 1).getContext('2d');
  measure.font = `${LAYOUT.fontSize * scale}px "${FONT_FAMILY}"`;
  const maxWidth = (LAYOUT.right - LAYOUT.left) * scale;
  const fitted = fitOnePage(buildLines(clean, measure, maxWidth), LAYOUT.linesPerPage);
  if (fitted.overflow) {
    const max = maxFittingChars(clean, measure, maxWidth, LAYOUT.linesPerPage);
    throw new HttpError(400, `Teks terlalu panjang untuk 1 halaman (${LAYOUT.linesPerPage} baris). Maksimal sekitar ${max} karakter.`);
  }

  const canvas = createCanvas(image.width * scale, image.height * scale);
  drawPage(canvas.getContext('2d'), image, fitted.lines, scale, hashText(clean));
  return png
    ? { buffer: canvas.toBuffer('image/png'), mime: 'image/png' }
    : { buffer: canvas.toBuffer('image/jpeg', 92), mime: 'image/jpeg' };
}

export default {
  category: 'Maker',
  desc: 'Tulis teks di halaman buku tulis. Mengembalikan gambar langsung.',
  image: true,
  params: [
    { n: 'text', req: 1, ph: 'Halo semua, ini diary ku...' },
    { n: 'format', req: 0, ph: 'jpg' },
    { n: 'scale', req: 0, t: 'number', ph: '3' },
  ],
  example: {},
  run: async (ctx) => {
    const content = text(ctx.query.text, MAX_CHARS, 'text');

    const fmt = String(ctx.query.format || 'jpg').toLowerCase();
    if (!['jpg', 'jpeg', 'png'].includes(fmt)) throw new HttpError(400, 'format must be jpg or png.');

    let scale = 3;
    if (ctx.query.scale !== undefined) {
      scale = Number(ctx.query.scale);
      if (!Number.isInteger(scale) || scale < 1 || scale > 4) throw new HttpError(400, 'scale must be a whole number from 1 to 4.');
    }

    const r = await render(content, { scale, png: fmt === 'png' });
    return { status: 200, binary: r.buffer, contentType: r.mime };
  },
};
