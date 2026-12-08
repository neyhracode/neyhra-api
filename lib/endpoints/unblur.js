// POST /tools/unblur  (url atau upload gambar)
// Perjelas gambar buram dengan AI dari unblurimage.ai. Kuota anonim 3/hari per IP-family.
import { HttpError } from './_util.js';
import { fetchImageBuffer } from './_image.js';
import {
  VALID_RESOLUTIONS, DEFAULT_RESOLUTION, MAX_UPLOAD, UPSCALE,
  runUnblur, getQuota, UnblurError, buildProductSerial,
} from './_unblur.js';

export default {
  name: 'unblur',
  category: 'Tools',
  method: 'POST',
  desc: 'Sharpen and clarify blurry images with AI (unblurimage.ai). Anonymous quota: 3 images/day per IP-family.',
  codes: ['400', '429', '502', '504'],
  params: [
    { n: 'url', req: 0, ph: 'https://example.com/blurry.jpg' },
    { n: 'image', req: 0, t: 'file', accept: 'image/*', ph: 'Upload image (max 3 MB)' },
    { n: 'resolution', req: 0, opts: VALID_RESOLUTIONS, ph: DEFAULT_RESOLUTION },
  ],
  example: {
    status: 200,
    result: {
      jobId: 'a1b2c3d4',
      service: 'image-deblur',
      family: 'IPv4',
      proxy: false,
      outputUrl: ['https://cdn.example.com/unblurred.jpg'],
      format: 'jpg',
      inputDims: { width: 800, height: 600 },
      outputDims: { width: 3200, height: 2400 },
      resolution: '2K',
      upscale: 4,
      elapsed: 18.42,
      quotaBefore: { 'image-deblur': 2, 'text-enhancer': 3, 'blur-remover': 3 },
    },
  },
  run: async (ctx) => {
    const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const get = (k) => (body[k] !== undefined && body[k] !== '' ? body[k] : ctx.query[k]);

    // ambil input: url ATAU upload base64
    const rawUrl = get('url');
    const rawImage = get('image') || get('images');
    const url = typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : null;
    const upload = typeof rawImage === 'string' && rawImage.trim() ? rawImage.trim() : null;
    if (!url && !upload) {
      throw new HttpError(400, 'Provide url or image (base64 / file upload).');
    }

    const resolution = String(get('resolution') || DEFAULT_RESOLUTION).trim().toUpperCase();
    if (!VALID_RESOLUTIONS.includes(resolution)) {
      throw new HttpError(400, `resolution must be one of: ${VALID_RESOLUTIONS.join(', ')}.`);
    }

    // siapkan buffer
    let buffer;
    if (upload) {
      buffer = Buffer.from(upload.replace(/^data:[^;,]*;base64,/i, '').replace(/\s+/g, ''), 'base64');
      if (!buffer.length) throw new HttpError(400, 'image data is empty or invalid base64.');
      if (buffer.length > MAX_UPLOAD) throw new HttpError(400, 'Uploaded image exceeds the 3 MB limit. Use a public url for larger images.');
    } else {
      buffer = await fetchImageBuffer(url, 'url');
      if (buffer.length > MAX_UPLOAD) throw new HttpError(400, 'Image from url exceeds the 3 MB limit.');
    }

    try {
      const job = await runUnblur(buffer, { resolution, budgetMs: 50000 });
      return {
        status: 200,
        result: {
          jobId: job.jobId,
          service: job.service,
          family: job.family,
          proxy: job.proxy,
          outputUrl: job.outputUrl,
          format: job.format,
          inputDims: job.inputDims,
          inputFormat: job.inputFormat,
          outputDims: job.outputDims,
          resolution: job.resolution,
          upscale: job.upscale,
          elapsed: job.elapsed,
          quotaBefore: job.quotaBefore,
          // kalau ingin hasil base64 (opsional, bisa berat):
          // outputBase64: job.outputBuffer.toString('base64'),
        },
      };
    } catch (e) {
      if (e instanceof UnblurError) {
        console.error('unblur failed:', e.status, e.code, e.message);
        throw new HttpError(
          e.status,
          e.status === 429
            ? 'Kuota anonim unblurimage.ai habis. Coba lagi ~17 jam atau pakai proxy/IP lain.'
            : `Unblur failed: ${String(e.message).slice(0, 200)}`,
        );
      }
      throw e;
    }
  },
};