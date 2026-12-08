// POST /ai/editimg  (url atau upload gambar)
// Edit foto dengan AI dari prompt teks. 1 gambar = edit biasa, 2-5 gambar = fusion (gabung beberapa foto).
import { HttpError } from './_util.js';
import { fetchImageBuffer } from './_image.js';
import {
  MODELS, RATIOS, MAX_PROMPT_LENGTH, DEFAULT_SINGLE_PROMPT, DEFAULT_FUSION_PROMPT,
  runEdit, EditError, configuredToken,
} from './_editimg.js';

const FREE_MODELS = Object.keys(MODELS).filter((m) => MODELS[m].free);
const ALL_MODELS = Object.keys(MODELS);
const MAX_UPLOAD = 3 * 1024 * 1024; // ~3 MB per gambar (batas payload Vercel 4.5 MB)

const asList = (v) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v.trim() ? [v] : []);
const toList = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? v.split(',') : []).map((s) => String(s).trim()).filter(Boolean);

export default {
  name: 'editimg',
  category: 'AI',
  method: 'POST',
  desc: 'Edit photos with AI from a text prompt (background swap, restyle, merge several photos). Supports public image URLs or direct upload.',
  codes: ['429', '502', '504'],
  params: [
    { n: 'url', req: 0, ph: 'https://example.com/photo.jpg (comma-separated for 2-5 images)' },
    { n: 'image', req: 0, t: 'file', accept: 'image/*', ph: 'Upload image (max 3 MB)' },
    { n: 'prompt', req: 0, ph: 'replace the background with a sunset beach' },
    { n: 'model', req: 0, opts: FREE_MODELS, ph: 'flux_kontext' },
    { n: 'ratio', req: 0, opts: RATIOS, ph: 'match_input_image' },
  ],
  example: {
    status: 200,
    result: {
      mode: 'single',
      model: 'flux_kontext',
      prompt: 'replace the background with a sunset beach',
      ratio: 'match_input_image',
      jobId: 'a1b2c3d4',
      inputUrl: 'https://cdn.example.com/input.jpg',
      outputUrl: ['https://cdn.example.com/output.jpg'],
      remainingFreeTimes: 2,
    },
  },
  run: async (ctx) => {
    const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const get = (k) => (body[k] !== undefined && body[k] !== '' ? body[k] : ctx.query[k]);

    const urls = toList(get('url'));
    // image / images: satu string base64, atau array base64 di body JSON
    const uploads = [...asList(get('images')), ...asList(get('image'))];
    const total = urls.length + uploads.length;
    if (!total) throw new HttpError(400, 'Provide url (or comma-separated urls) or image (base64 / file upload).');
    if (total > 5) throw new HttpError(400, 'At most 5 images (2-5 = fusion mode).');

    const mode = total > 1 ? 'fusion' : 'single';
    const token = configuredToken();
    const allowed = token ? ALL_MODELS : FREE_MODELS;
    const modelId = String(get('model') || (mode === 'fusion' ? 'nano_banana' : 'flux_kontext')).trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!allowed.includes(modelId)) throw new HttpError(400, `model must be one of: ${allowed.join(', ')}.`);
    if (mode === 'fusion' && !MODELS[modelId].fusion) {
      throw new HttpError(400, `${MODELS[modelId].name} does not support multiple images. Use: ${allowed.filter((m) => MODELS[m].fusion).join(', ')}.`);
    }

    const ratio = String(get('ratio') || 'match_input_image').trim();
    if (!RATIOS.includes(ratio)) throw new HttpError(400, `ratio must be one of: ${RATIOS.join(', ')}.`);

    let prompt = get('prompt');
    prompt = typeof prompt === 'string' && prompt.trim() ? prompt.trim() : (mode === 'fusion' ? DEFAULT_FUSION_PROMPT : DEFAULT_SINGLE_PROMPT);
    if (prompt.length > MAX_PROMPT_LENGTH) throw new HttpError(400, `prompt must be ${MAX_PROMPT_LENGTH} characters or fewer.`);

    const buffers = [];
    for (const raw of uploads) {
      const buf = Buffer.from(raw.replace(/^data:[^;,]*;base64,/i, '').replace(/\s+/g, ''), 'base64');
      if (!buf.length) throw new HttpError(400, 'image data is empty or invalid base64.');
      if (buf.length > MAX_UPLOAD) throw new HttpError(400, 'An uploaded image exceeds the 3 MB limit. Use a public url for larger images.');
      buffers.push(buf);
    }
    for (const u of urls) buffers.push(await fetchImageBuffer(u, 'url'));

    try {
      const job = await runEdit({ modelId, buffers, prompt, ratio });
      return { status: 200, result: { mode, model: modelId, prompt, ratio, ...job } };
    } catch (e) {
      if (e instanceof EditError) {
        console.error('editimg failed:', e.status, e.code, e.message);
        throw new HttpError(e.status, e.status === 429
          ? 'The free quota of the editor is used up right now. Try again later.'
          : `Photo edit failed: ${String(e.message).slice(0, 200)}`);
      }
      throw e;
    }
  },
};
