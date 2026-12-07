// POST /tools/hd
// Upscale / perjelas gambar via Nero AI (support URL publik maupun upload gambar langsung).
import crypto from 'node:crypto';
import { neroUpscale, NERO_UPSCALE_MODELS } from '../assets/upscale-image.js';
import { HttpError } from './_util.js';
import { withSfile } from './_sfile.js';

const MODELS = Object.keys(NERO_UPSCALE_MODELS);
const MAX_DIRECT_BYTES = 3 * 1024 * 1024; // ~3 MB raw (~4 MB base64, aman di bawah batas payload Vercel 4.5 MB)

function detectImageExt(buffer, dataUrlPrefix = '') {
  const m = /^data:image\/([a-z0-9+.-]+);base64,/i.exec(dataUrlPrefix);
  if (m) {
    const sub = m[1].toLowerCase();
    if (sub === 'jpeg' || sub === 'jpg') return 'jpg';
    if (['png', 'webp', 'gif', 'bmp'].includes(sub)) return sub;
  }
  if (buffer.length >= 4) {
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'png';
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
    if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return 'gif';
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'webp';
    }
  }
  return 'jpg';
}

async function hostBufferTemporarily(buffer, ext) {
  const filename = `hd-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
  return withSfile(async (sfile) => {
    const up = await sfile.uploadFile(buffer, { filename });
    const dl = await sfile.getDownloadUrl(up.shareUrl, { verify: false });
    if (!dl?.directUrl) throw new HttpError(502, 'Gagal menyiapkan URL sementara untuk gambar.');
    return dl.directUrl;
  }, { timeoutMs: 20000, retries: 1 });
}

export default {
  name: 'hd',
  category: 'Tools',
  method: 'POST',
  desc: 'Upscale & enhance image resolution using Nero AI (supports public image URL or direct image upload).',
  codes: ['502'],
  params: [
    { n: 'url', req: 0, ph: 'https://example.com/photo.jpg' },
    { n: 'image', req: 0, t: 'file', accept: 'image/*', ph: 'Upload image (max 3 MB)' },
    { n: 'model', req: 0, opts: MODELS, ph: 'photo' },
    { n: 'scale', req: 0, t: 'number', opts: ['2', '4'], ph: '2' },
    { n: 'faceEnhance', req: 0, opts: ['false', 'true'], ph: 'false' },
  ],
  example: {
    status: 200,
    result: {
      taskId: 'f1384wan',
      model: 'photo',
      taskType: 'imgsr_phov3',
      scale: 2,
      faceEnhance: false,
      url: 'https://ai.nero.com/file/aie/.../output.jpeg',
      width: 1200,
      height: 1200,
      filesize: 245120,
      duration: 2775,
    },
  },
  run: async (ctx) => {
    const body = ctx.body || {};
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const rawImage = typeof body.image === 'string'
      ? body.image.trim()
      : (typeof body.base64 === 'string' ? body.base64.trim() : '');

    if (!rawUrl && !rawImage) {
      throw new HttpError(400, 'Provide either url or image (base64 / file upload).');
    }

    const model = String(body.model || 'photo').trim().toLowerCase();
    if (!MODELS.includes(model)) {
      throw new HttpError(400, `model must be one of: ${MODELS.join(', ')}.`);
    }

    let scale = 2;
    if (body.scale !== undefined && body.scale !== '') {
      scale = Number(body.scale);
      if (scale !== 2 && scale !== 4) {
        throw new HttpError(400, 'scale must be 2 or 4.');
      }
    }

    let faceEnhance = false;
    if (body.faceEnhance !== undefined && body.faceEnhance !== '') {
      if (typeof body.faceEnhance === 'boolean') {
        faceEnhance = body.faceEnhance;
      } else {
        const f = String(body.faceEnhance).trim().toLowerCase();
        if (!['true', 'false', '1', '0'].includes(f)) {
          throw new HttpError(400, 'faceEnhance must be true or false.');
        }
        faceEnhance = f === 'true' || f === '1';
      }
    }

    let targetUrl = rawUrl;
    if (rawUrl) {
      let parsed;
      try {
        parsed = new URL(rawUrl);
      } catch {
        throw new HttpError(400, 'url is not a valid URL.');
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new HttpError(400, 'url must use http or https.');
      }
    } else {
      const cleaned = rawImage.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
      const buffer = Buffer.from(cleaned, 'base64');
      if (!buffer.length) {
        throw new HttpError(400, 'image data is empty or invalid base64.');
      }
      if (buffer.length > MAX_DIRECT_BYTES) {
        throw new HttpError(400, 'Uploaded image exceeds the 3 MB direct upload limit. Use a public url for larger images.');
      }
      const ext = detectImageExt(buffer, rawImage);
      targetUrl = await hostBufferTemporarily(buffer, ext);
    }

    try {
      const up = await neroUpscale(targetUrl, {
        model,
        scale,
        faceEnhance,
        timeoutMs: 45000,
        pollIntervalMs: 1500,
        downloadBuffer: false,
      });
      return {
        status: 200,
        result: {
          taskId: up.taskId,
          model: up.model,
          taskType: up.taskType,
          scale: up.scale,
          faceEnhance,
          url: up.url,
          width: up.width,
          height: up.height,
          filesize: up.filesize,
          duration: up.duration,
        },
      };
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(502, err?.message || 'Nero AI upscale failed.');
    }
  },
};
