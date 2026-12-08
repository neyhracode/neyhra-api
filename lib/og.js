// Gambar Open Graph dinamis (1200x630), gaya Swiss compact. Angka endpoint diambil langsung dari registry,
// jadi selalu sama dengan jumlah file di lib/endpoints/. Dipanggil lewat GET /og.png (rewrite di vercel.json).
import { fileURLToPath } from 'node:url';
import canvas from '@napi-rs/canvas';
import { endpointCount } from './registry.js';

const { createCanvas, GlobalFonts, Path2D } = canvas;
const W = 1200, H = 630, PAD = 56;
const C = { bg: '#f6f6f8', ink: '#17151f', mid: '#5b5966', line: '#cfcdd8', accent: '#5b3fc4' };

const font = (f) => fileURLToPath(new URL(`./assets/fonts/${f}`, import.meta.url));
let ready = false;
function loadFonts() {
  if (ready) return;
  GlobalFonts.registerFromPath(font('Inter-Bold.otf'), 'OGSans');
  GlobalFonts.registerFromPath(font('Inter-SemiBold.otf'), 'OGSansSemi');
  GlobalFonts.registerFromPath(font('DejaVuSansMono-Bold.ttf'), 'OGMonoBold');
  GlobalFonts.registerFromPath(font('DejaVuSansMono.ttf'), 'OGMono');
  ready = true;
}

const BRACE_L = 'M27 18 C23.5 18 22 19.8 22 23 V27.5 C22 30.2 20.2 32 17 32 C20.2 32 22 33.8 22 36.5 V41 C22 44.2 23.5 46 27 46';
const BRACE_R = 'M37 18 C40.5 18 42 19.8 42 23 V27.5 C42 30.2 43.8 32 47 32 C43.8 32 42 33.8 42 36.5 V41 C42 44.2 40.5 46 37 46';

function text(ctx, str, x, y, { font: f, color, spacing = 0, align = 'left', upper = false }) {
  ctx.font = f;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(upper ? str.toUpperCase() : str, x, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

function logo(ctx, x, y, size, { fill, stroke, brace, border }) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 64, size / 64);
  ctx.fillStyle = fill;
  const r = new Path2D('M20 4 H44 A16 16 0 0 1 60 20 V44 A16 16 0 0 1 44 60 H20 A16 16 0 0 1 4 44 V20 A16 16 0 0 1 20 4 Z');
  ctx.fill(r);
  if (border) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(r); }
  ctx.strokeStyle = brace; ctx.lineWidth = 4.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(BRACE_L)); ctx.stroke(new Path2D(BRACE_R));
  ctx.restore();
}

export async function renderOg() {
  loadFonts();
  const endpoints = await endpointCount();
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');

  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);

  // Header: logo + nama + domain
  logo(ctx, PAD, 44, 44, { fill: '#ffffff', stroke: '#DDD6FE', brace: '#7C3AED', border: true });
  text(ctx, 'Neyhra', PAD + 58, 76, { font: '26px OGSansSemi', color: C.ink, spacing: -0.5 });
  const nw = (ctx.font = '26px OGSansSemi', ctx.measureText('Neyhra').width) - 0.5 * 6;
  text(ctx, 'API', PAD + 58 + nw, 76, { font: '26px OGSansSemi', color: C.mid, spacing: -0.5 });
  text(ctx, 'api.neyhraplayground.my.id', W - PAD, 72, { font: '17px OGMono', color: C.mid, align: 'right', spacing: 0.3 });

  // Kicker
  ctx.fillStyle = C.accent; ctx.fillRect(PAD, 138, 10, 10);
  text(ctx, 'REST API gateway', PAD + 22, 148, { font: '16px OGMono', color: C.mid, spacing: 0.3, upper: true });

  // Kotak aksen kanan
  ctx.fillStyle = C.accent; ctx.fillRect(W - PAD - 104, 136, 104, 104);
  logo(ctx, W - PAD - 104, 136, 104, { fill: 'rgba(0,0,0,0)', brace: '#ffffff', border: false });

  // Headline
  text(ctx, 'One gateway for', PAD - 4, 266, { font: '112px OGSans', color: C.ink, spacing: -6.2 });
  text(ctx, 'every integration.', PAD - 4, 376, { font: '112px OGSans', color: C.accent, spacing: -6.2 });

  // Baris statistik
  const top = H - 44 - 84;
  ctx.fillStyle = C.ink; ctx.fillRect(PAD, top, W - PAD * 2, 2);
  const colW = (W - PAD * 2) / 4;
  const cols = [
    ['500', 'Free req / day'],
    [String(endpoints), 'Live endpoints'],
    ['X-API-Key', 'Header auth'],
    ['00:00', 'Quota reset, GMT+7'],
  ];
  cols.forEach(([n, l], i) => {
    const x = PAD + colW * i + (i ? 20 : 0);
    if (i) { ctx.fillStyle = C.line; ctx.fillRect(PAD + colW * i, top + 2, 1, 82); }
    text(ctx, n, x, top + 18 + 36, { font: '36px OGMonoBold', color: i === 1 ? C.accent : C.ink, spacing: -0.7 });
    text(ctx, l, x, top + 18 + 36 + 28, { font: '15px OGMono', color: C.mid, spacing: 0.3, upper: true });
  });

  return c.toBuffer('image/png');
}
