// Klien DeepAI (chat, text2img, img2img, rembg, upscale, colorize), diport dari scraper CLI ke modul server.
// Bukan endpoint (berawalan _). Dipakai oleh deepai-*.js (satu file per fitur).
// Tanpa dependency baru: fetch, FormData, Blob bawaan Node 20+.
import crypto from 'node:crypto';
import { HttpError } from './_util.js';
import { fetchImageBuffer } from './_image.js';

const BASE_URL = 'https://api.deepai.org';
const SITE_URL = 'https://deepai.org';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export const MAX_PROMPT_LENGTH = 4000;
export const MAX_UPLOAD = 3 * 1024 * 1024; // ~3 MB per gambar (batas payload Vercel 4.5 MB)
export const DEFAULT_MODEL = 'standard';
export const DEFAULT_PRESET = 'chat';

export class DeepaiError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

// ---------- Data ----------
// vision: model yang benar-benar menerima attachment gambar (diuji 2026-12: hanya
// glm-5.3-flash dan gemma-4; model lain di-map server ke varian non-vision dan ditolak).
export const CHAT_MODELS = [
  { id: 'standard', name: 'Standard (DeepAI Default)', vision: false, thinking: false },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', vision: false, thinking: false },
  { id: 'glm-5.3-flash', name: 'GLM 5.3 Flash', vision: true, thinking: true },
  { id: 'qwen3.8-flash', name: 'Qwen 3.8 Flash', vision: false, thinking: false },
  { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', vision: false, thinking: false },
  { id: 'gpt-6-luna', name: 'GPT-6 Luna', vision: false, thinking: false },
  { id: 'tencent-hy3', name: 'Tencent Hy3', vision: false, thinking: false },
  { id: 'gemma-4', name: 'Gemma 4', vision: true, thinking: false },
  { id: 'gpt-oss-120b', name: 'GPT OSS 120B', vision: false, thinking: true },
  { id: 'llama-3.3-70b-instruct', name: 'Llama 3.3 70B Instruct', vision: false, thinking: false },
  { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant', vision: false, thinking: false },
];
export const CHAT_MODEL_IDS = CHAT_MODELS.map((m) => m.id);

export const CHAT_PRESETS = [
  { id: 'chat', name: 'Standard AI Chat (Default)' },
  { id: 'ai-code', name: 'Code AI (Programming specialist)' },
  { id: 'poet', name: 'AI Poem Generator' },
  { id: 'storyteller', name: 'AI Storyteller' },
  { id: 'text-generator', name: 'AI Text Generator' },
  { id: 'chatgpt-alternative', name: 'ChatGPT Alternative' },
  { id: 'gpt-chat', name: 'GPT Chat' },
  { id: 'relationships', name: 'AI Relationship Coach' },
  { id: 'debate', name: 'AI Debate Partner' },
  { id: 'drunk', name: 'AI Drunk Friend' },
  { id: 'translate', name: 'AI Translator' },
  { id: 'comedian', name: 'AI Comedian' },
  { id: 'proofreader', name: 'AI Proofreader & Grammar Checker' },
  { id: 'movie', name: 'AI Movie Critic' },
  { id: 'philosophy', name: 'AI Philosophy Teacher' },
  { id: 'writer', name: 'AI Professional Writer' },
  { id: 'novelist', name: 'AI Novelist' },
];
export const CHAT_PRESET_IDS = CHAT_PRESETS.map((p) => p.id);

export const IMAGE_DIMENSIONS = {
  hd: { '16:9': [832, 448], '4:3': [768, 576], '1:1': [640, 640], '3:4': [576, 768], '9:16': [448, 832] },
  standard: { '16:9': [704, 384], '4:3': [640, 448], '1:1': [512, 512], '3:4': [448, 576], '9:16': [384, 704] },
};
export const SHAPES = Object.keys(IMAGE_DIMENSIONS.hd);
export const VERSIONS = ['hd', 'standard'];

// slug -> nama tampilan. Slug yang tidak ada di daftar ini ditolak (slug dipakai sebagai path ke api.deepai.org).
const STYLE_LIST = [
  ['text2img', 'Image Generator'], ['cute-creature-generator', 'Cute Creature Generator'],
  ['fantasy-world-generator', 'Fantasy World Generator'], ['cyberpunk-generator', 'Cyberpunk Generator'],
  ['anime-portrait-generator', 'Anime Portrait Generator'], ['old-style-generator', 'Old Drawing Generator'],
  ['renaissance-painting-generator', 'Renaissance Painting Generator'], ['abstract-painting-generator', 'Abstract Painting Generator'],
  ['impressionism-painting-generator', 'Impressionism Painting Generator'], ['surreal-graphics-generator', 'Surreal Graphics Generator'],
  ['3d-objects-generator', '3d Objects Generator'], ['origami-3d-generator', '3D Origami Generator'],
  ['hologram-3d-generator', '3D Hologram Generator'], ['3d-character-generator', '3D Character Generator'],
  ['watercolor-painting-generator', 'Watercolor Painting Generator'], ['pop-art-generator', 'Pop Art Generator'],
  ['contemporary-architecture-generator', 'Contemporary Architecture Generator'], ['future-architecture-generator', 'Future Architecture Generator'],
  ['watercolor-architecture-generator', 'Watercolor Architecture Generator'], ['fantasy-character-generator', 'Fantasy Character Generator'],
  ['steampunk-generator', 'Steampunk Generator'], ['logo-generator', 'AI Logo Generator'],
  ['pixel-art-generator', 'Pixel Art Generator'], ['street-art-generator', 'Street Art Generator'],
  ['surreal-portrait-generator', 'Surreal Portrait Generator'], ['anime-world-generator', 'Anime World Generator'],
  ['fantasy-portrait-generator', 'Fantasy Portrait Generator'], ['comics-portrait-generator', 'Comics Portrait Generator'],
  ['cyberpunk-portrait-generator', 'Cyberpunk Portrait Generator'], ['neo-noir-generator', 'Neo Noir Generator'],
  ['pixel-world-generator', 'Pixel World Generator'], ['manga-panel-genarator', 'Manga Panel Generator'],
  ['3d-cartoon-generator', '3D Cartoon Character Generator'], ['fantasy-map-generator', 'Fantasy Map Generator'],
  ['cyber-beast-generator', 'Cyber Beast Generator'], ['dystopian-landscape-generator', 'Dystopian Landscape Generator'],
  ['ocean-life-generator', 'Ocean Life Generator'], ['space-world-generator', 'Space World Generator'],
  ['comics-superhero-generator', 'Comics Superhero Generator'], ['anime-superhero-generator', 'Anime Superhero Generator'],
  ['prophetic-vision-generator', 'Prophetic Vision Generator'], ['grotesque-art-generator', 'Grotesque Art Generator'],
  ['tribal-art-generator', 'Tribal Art Generator'], ['mysticism-art-generator', 'Mysticism Art Generator'],
  ['urban-fashion-generator', 'Urban Fashion Generator'], ['children-book-generator', 'Children’s Book Illustration Generator'],
  ['minimalistic-art-generator', 'Minimalistic Art Generator'], ['art-deco-generator', 'Art Deco Generator'],
  ['haunted-portrait-generator', 'Haunted Portrait Generator'], ['steampunk-landscape-generator', 'Steampunk Landscape Generator'],
  ['art-nouveau-generator', 'Art Nouveau Generator'], ['baroque-art-generator', 'Baroque Art Generator'],
  ['gothic-art-generator', 'Gothic Art Generator'], ['cubist-art-generator', 'Cubist Art Generator'],
  ['romantic-art-generator', 'Romantic Art Generator'], ['photorealistic-portrait-generator', 'Photorealistic Portrait Generator'],
  ['chibi-character-generator', 'Chibi Character Generator'], ['dreamscape-generator', 'Dreamscape Generator'],
  ['mecha-suit-generator', 'Mecha Suit Generator'], ['abstract-expressionism-generator', 'Abstract Expressionism Generator'],
  ['supernatural-character-generator', 'Supernatural Character Generator'], ['gladiator-arena-generator', 'Gladiator Arena Generator'],
  ['solar-system-generator', 'Solar System Generator'], ['alien-flora-generator', 'Alien Flora Generator'],
  ['renaissance-fresco-generator', 'Renaissance Fresco Generator'], ['depths-sea-generator', 'Depths of the Sea Generator'],
  ['fairy-tale-art-generator', 'Fairy Tale Art Generator'], ['mythic-creature-generator', 'Mythic Creature Generator'],
  ['post-apocalyptic-generator', 'Post-Apocalyptic Art Generator'], ['ancient-egyptian-generator', 'Ancient Egyptian Art Generator'],
  ['urban-graffiti-generator', 'Urban Graffiti Generator'], ['wild-west-generator', 'Wild West Generator'],
  ['old-masters-generator', 'Old Masters Art generator'], ['origami-paper-generator', 'Origami Paper Art Generator'],
  ['carnival-scene-generator', 'Carnival Scene Generator'], ['retro-game-generator', 'Retro Game Art Generator'],
  ['action-figure-generator', 'Action Figure Generator'], ['greek-mythology-generator', 'Greek Mythology Character Generator'],
  ['underground-city-generator', 'Underground Cityscape Generator'], ['film-poster-generator', 'Vintage Film Poster Generator'],
  ['spaceship-blueprint-generator', 'Spaceship Blueprint Generator'], ['zombie-apocalypse-generator', 'Zombie Apocalypse Scene Generator'],
  ['concrete-jungle-generator', 'Concrete Jungle Generator'], ['bioluminescent-life-generator', 'Bioluminescent Life Generator'],
  ['ice-world-generator', 'Ice World Generator'], ['bauhaus-design-generator', 'Bauhaus Design Generator'],
  ['intergalactic-battle-generator', 'Intergalactic Battle Generator'], ['atlantis-world-generator', 'Atlantis World Generator'],
  ['samurai-art-generator', 'Samurai Art Generator'], ['ice-sculpture-generator', 'Ice Art Sculpture Generator'],
  ['opera-costume-generator', 'Opera Costume Generator'], ['ancient-hieroglyph-generator', 'Ancient Hieroglyph Generator'],
  ['solar-flare-generator', 'Solar Flare Generator'], ['kawaii-emoji-generator', 'Kawaii Emoji Generator'],
  ['psychedelic-poster-generator', 'Psychedelic Poster Generator'], ['witchcraft-symbol-generator', 'Witchcraft Symbol Generator'],
  ['alien-civilization-generator', 'Alien Civilization Generator'], ['cave-painting-generator', 'Cave Painting Generator'],
  ['mechanical-anatomy-generator', 'Mechanical Anatomy Generator'], ['surrealist-sculpture-generator', 'Surrealist Sculpture Generator'],
  ['stained-glass-generator', 'Stained Glass Window Generator'], ['gothic-literature-generator', 'Gothic Literature Art Generator'],
  ['colonial-portrait-generator', 'Colonial Portrait Generator'], ['unreal-cityscape-generator', 'Unreal Cityscape Generator'],
  ['clockwork-toy-generator', 'Clockwork Toy Generator'], ['marionette-design-generator', 'Marionette Design Generator'],
  ['post-impressionist-painting-generator', 'Post-Impressionist Painting Generator'], ['tropical-paradise-generator', 'Tropical Paradise Generator'],
  ['elven-world-generator', 'Elven World Generator'], ['zentangle-design-generator', 'Zentangle Design Generator'],
  ['mars-life-generator', 'Mars Life Generator'], ['brutalist-architecture-generator', 'Brutalist Architecture Generator'],
  ['political-satire-generator', 'Political Satire Cartoon Generator'], ['treehouse-design-generator', 'Treehouse Design Generator'],
  ['ancient-mayan-art-generator', 'Ancient Mayan Art Generator'], ['decoupage-art-generator', 'Decoupage Art Generator'],
  ['terrarium-world-generator', 'Terrarium World Generator'], ['dystopian-cyberpunk-generator', 'Dystopian Cyberpunk Generator'],
  ['film-collage-generator', 'Film Photo Collage Generator'], ['zodiac-design-generator', 'Zodiac Design Generator'],
  ['robot-battle-generator', 'Giant Robot Battle Generator'], ['playing-card-generator', 'Vintage Playing Card Generator'],
  ['gothic-architecture-generator', 'Gothic Architecture Generator'],
];
export const IMAGE_STYLES = STYLE_LIST.map(([slug, name]) => ({ slug, name }));
export const IMAGE_STYLE_SLUGS = IMAGE_STYLES.map((s) => s.slug);

// ---------- Auth (api-key sementara yang diterima situs DeepAI) ----------
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex').split('').reverse().join('');

function generateKey() {
  const r = `${Math.round(Math.random() * 1e11)}`;
  const salt = 'hackers_become_a_little_stinkier_every_time_they_hack';
  return `tryit-${r}-${md5(UA + md5(UA + md5(UA + r + salt)))}`;
}

// Identitas perangkat anonim (base64url 32 byte). Situs DeepAI men-set-nya lewat JS di browser;
// image API menolak request tanpa cookie ini (401 "Please try this model on deepai.org").
const makeDeviceId = () => crypto.randomBytes(32).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let deviceId = makeDeviceId();

// Pesan 401 dari DeepAI yang artinya kuota anonim habis (bukan error server).
const QUOTA_HINTS = [
  'please try this model on deepai.org',
  'anonymous try it exceeded',
  'signed in try-it quota exceeded',
  'model only available to logged in users',
];
const isQuotaMessage = (text) => QUOTA_HINTS.some((q) => text.toLowerCase().includes(q));

// Kalau env DEEPAI_API_KEY diisi (akun berbayar), dipakai menggantikan key sementara.
const headers = (referer) => ({
  'api-key': process.env.DEEPAI_API_KEY || generateKey(),
  'user-agent': UA,
  origin: SITE_URL,
  referer,
  cookie: `deepai_device_id=${deviceId}`,
});

// ---------- Input gambar ----------
/**
 * Menormalkan input gambar jadi Buffer. `url` lewat fetchImageBuffer (aman dari SSRF, maks 5 MB),
 * `image` berupa base64 / data URL (maks 3 MB). Salah satu wajib.
 */
export async function imageFromInput({ url, image }) {
  const u = typeof url === 'string' ? url.trim() : '';
  const b = typeof image === 'string' ? image.trim() : '';
  if (!u && !b) throw new HttpError(400, 'Provide either url or image (base64 / file upload).');
  if (u) return fetchImageBuffer(u, 'url');
  const buf = Buffer.from(b.replace(/^data:[^;,]*;base64,/i, '').replace(/\s+/g, ''), 'base64');
  if (!buf.length) throw new HttpError(400, 'image data is empty or invalid base64.');
  if (buf.length > MAX_UPLOAD) throw new HttpError(400, 'Uploaded image exceeds the 3 MB limit. Use a public url for larger images.');
  return buf;
}

const mimeOf = (buf) => {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  if (buf.subarray(0, 3).toString('ascii') === 'GIF') return 'image/gif';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF') return 'image/webp';
  return 'image/jpeg';
};
const extOf = (mime) => mime.split('/')[1].replace('jpeg', 'jpg');
const toBlob = (buf) => new Blob([buf], { type: mimeOf(buf) });

// ---------- Helper request ----------
async function parseJson(res) {
  const raw = await res.text();
  try { return JSON.parse(raw); } catch { return { raw }; }
}

function toError(res, data) {
  const msg = data?.error || data?.err || data?.status || data?.raw || `HTTP ${res.status}`;
  const text = typeof msg === 'string' ? msg : JSON.stringify(msg);
  // 401 kuota anonim / wajib login -> 429 (Too Many Requests) supaya pemakai API paham
  // bahwa ini keterbatasan kuota DeepAI, bukan kegagalan server.
  const isQuota = res.status === 401 && isQuotaMessage(text);
  let status;
  if (isQuota) status = 429;
  else if (res.status === 429) status = 429;
  else if (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 403) status = 400;
  else status = 502;
  return new DeepaiError(text.slice(0, 300), status);
}

const timeout = () => AbortSignal.timeout(55000);

/** Bangun ulang FormData dari pasangan [nama, nilai] (FormData tidak bisa dipakai ulang antar fetch). */
const rebuildForm = (entries) => {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
};

/**
 * POST ke image API dengan retry anti-kuota: kalau DeepAI menolak dengan 401 kuota anonim,
 * ganti device_id (identitas baru) dan coba lagi. `formEntries` berupa daftar pasangan
 * [nama, nilai] karena FormData sekali kirim tidak bisa dikirim ulang.
 */
async function postImageWithRetry(endpoint, formEntries, referer) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await callImageApi(endpoint, rebuildForm(formEntries), referer);
    } catch (e) {
      if (!(e instanceof DeepaiError) || e.status !== 429 || !isQuotaMessage(e.message) || attempt === 3) throw e;
      // kuota device ini habis -> rotasi identitas + key baru, lalu ulangi sekali lagi
      lastErr = e;
      deviceId = makeDeviceId();
      console.log(`deepai ${endpoint}: anonymous quota hit, rotating device_id (attempt ${attempt + 1})`);
    }
  }
  throw lastErr;
}

async function callImageApi(endpoint, form, referer) {
  const res = await fetch(`${BASE_URL}/api/${endpoint}`, { method: 'POST', headers: headers(referer), body: form, signal: timeout() });
  const data = await parseJson(res);
  if (!res.ok || data.err || data.status === 'error') throw toError(res, data);
  return { id: data.id, url: data.output_url || data.share_url, raw: data };
}

// ---------- Fitur ----------
/** Upload lampiran chat untuk vision. Mengembalikan uuid lampiran. */
async function uploadAttachment(buf) {
  const fd = new FormData();
  fd.append('file', toBlob(buf), `attachment.${extOf(mimeOf(buf))}`);
  const res = await fetch(`${BASE_URL}/chat_attachments/upload`, { method: 'POST', headers: headers(`${SITE_URL}/chat`), body: fd, signal: timeout() });
  const data = await parseJson(res);
  if (!res.ok || !data.success || !data.attachment) throw toError(res, data);
  return data.attachment.uuid;
}

export async function chat({ prompt, model = DEFAULT_MODEL, preset = DEFAULT_PRESET, image, webAccess = false, history }) {
  // Vision (chat + gambar) terkadang ditolak upstream secara acak ("Incomplete response" /
  // model di-map ke varian non-vision). Upload ulang attachment + retry singkat membuatnya stabil.
  const attempts = image ? 3 : 1;
  let lastErr;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let attachmentUuids;
    try {
      attachmentUuids = image ? [await uploadAttachment(image)] : [];
    } catch (e) {
      lastErr = e;
      continue; // upload attachment flaky -> ulangi dengan uuid baru
    }

    const userMessage = { role: 'user', content: String(prompt) };
    if (attachmentUuids.length) userMessage.attachment_uuids = attachmentUuids;
    const chatHistory = history?.length ? [...history, userMessage] : [userMessage];

    const fd = new FormData();
    fd.append('chat_style', preset);
    fd.append('language', 'en');
    fd.append('chatHistory', JSON.stringify(chatHistory));
    fd.append('model', model);
    fd.append('session_uuid', crypto.randomUUID());
    fd.append('sensitivity_request_id', crypto.randomUUID());
    fd.append('web_access_enabled', webAccess ? 'true' : 'false');
    fd.append('tool_activity_support', '1');
    fd.append('thinking_image_tool_support', '1');
    fd.append('hacker_is_stinky', 'very_stinky');
    if (attachmentUuids.length) fd.append('attachment_uuids', JSON.stringify(attachmentUuids));

    try {
      const res = await fetch(`${BASE_URL}/hacking_is_a_serious_crime`, { method: 'POST', headers: headers(`${SITE_URL}/chat`), body: fd, signal: timeout() });
      if (!res.ok) throw toError(res, await parseJson(res));

      const raw = await res.text();
      const text = raw.replace(/\u001C\{[^\u001C]*\}\u001C/g, '').trim();
      if (!text) throw new DeepaiError('Empty response from DeepAI.');
      return { text, model, preset };
    } catch (e) {
      lastErr = e;
      // hanya retry kegagalan yang terasa acak (5xx / html error); 4xx = salah input, langsung lempar
      const retryable = e instanceof DeepaiError && e.status === 502;
      if (!retryable || attempt === attempts) throw e;
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  throw lastErr;
}

export async function text2img({ prompt, style = 'text2img', shape = '1:1', version = 'hd', width, height, gridSize = 1, magicRewrite = false }) {
  const [w, h] = IMAGE_DIMENSIONS[version][shape];
  const entries = [
    ['text', String(prompt)],
    ['grid_size', String(gridSize)],
    ['image_generator_version', version],
    ['width', String(width || w)],
    ['height', String(height || h)],
    ['generation_source', 'img'],
  ];
  if (magicRewrite) entries.push(['magic_rewrite', 'true']);
  const out = await postImageWithRetry(style, entries, `${SITE_URL}/machine-learning-model/${style}`);
  return { ...out, width: width || w, height: height || h, version, style };
}

export async function img2img({ image, prompt, version = 'hd', magicRewrite = false }) {
  const entries = [
    ['image', toBlob(image), `input.${extOf(mimeOf(image))}`],
    ['text', String(prompt)],
    ['image_generator_version', version],
  ];
  if (magicRewrite) entries.push(['magic_rewrite', 'true']);
  return postImageWithRetry('image-editor', entries, `${SITE_URL}/machine-learning-model/image-editor`);
}

// rembg, upscale, colorize: hanya butuh gambar.
const imageOnly = (endpoint, page) => async (image) => {
  const entries = [['image', toBlob(image), `input.${extOf(mimeOf(image))}`]];
  return postImageWithRetry(endpoint, entries, `${SITE_URL}/machine-learning-model/${page}`);
};
export const removeBg = imageOnly('rembg', 'background-remover');
export const upscale = imageOnly('torch-srgan', 'torch-srgan');
export const colorize = imageOnly('colorizer', 'colorizer');

/** Bungkus panggilan: DeepaiError -> HttpError (detail lengkap hanya di log). */
export async function run(label, fn) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof DeepaiError) {
      console.error(`deepai ${label} failed:`, e.status, e.message);
      if (e.status === 429) {
        const quota = isQuotaMessage(e.message);
        throw new HttpError(429,
          quota
            ? 'The free anonymous quota of DeepAI is used up right now (resets after a few minutes). Try again later.'
            : 'The free quota of DeepAI is used up right now. Try again later.',
          { detail: e.message });
      }
      if (e.status === 400) throw new HttpError(400, `DeepAI rejected the request: ${e.message.slice(0, 200)}`);
      throw new HttpError(502, `DeepAI ${label} failed.`, { detail: e.message });
    }
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      console.error(`deepai ${label} timeout`);
      throw new HttpError(504, 'DeepAI timed out. Try again later.', { detail: `DeepAI ${label} timed out (${e.name}).` });
    }
    throw e;
  }
}
