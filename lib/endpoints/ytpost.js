// GET /api/ytpost?url=<post url or id>&max_width=0
// Returns the full-resolution image URLs of a public YouTube Community Post.
import { HttpError, text } from './_util.js';

export default {
  category: 'Downloader',
  desc: 'Get the full-size images of a YouTube Community Post.',
  codes: ['404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://www.youtube.com/post/UgkxJp81dF9CtGKfI1syjQ0osOPpLPfJWaoC' },
    { n: 'max_width', req: 0, t: 'number', ph: '0' },
  ],
  example: {
    status: 200,
    result: {
      postId: 'UgkxJp81dF9CtGKfI1syjQ0osOPpLPfJWaoC',
      postUrl: 'https://www.youtube.com/post/UgkxJp81dF9CtGKfI1syjQ0osOPpLPfJWaoC',
      author: 'Channel name', published: '2 days ago', likes: '1.2K', text: 'Post text',
      images: ['https://yt3.ggpht.com/xxxx=s0'],
    },
  },
  run: async (ctx) => {
    const id = extractPostId(text(ctx.query.url, 300, 'url'));
    if (!id) throw new HttpError(400, 'url must be a youtube.com/post/... link or a post id.');
    let maxWidth = 0;
    if (ctx.query.max_width !== undefined) {
      maxWidth = Number(ctx.query.max_width);
      if (!Number.isInteger(maxWidth) || maxWidth < 0 || maxWidth > 4096)
        throw new HttpError(400, 'max_width must be a whole number from 0 to 4096 (0 = original size).');
    }
    const postUrl = `https://www.youtube.com/post/${id}`;
    let html;
    try {
      const res = await fetch(postUrl, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'SOCS=CAI' },
        redirect: 'follow',
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404) throw new HttpError(404, 'Post not found, deleted, or members-only.');
      if (!res.ok) throw new HttpError(502, `YouTube answered with HTTP ${res.status}.`);
      html = await res.text();
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(502, 'Could not reach YouTube.');
    }
    return { status: 200, result: { postId: id, postUrl, ...parsePost(html, maxWidth) } };
  },
};

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Post id from a bare id or a youtube.com/post/<id> URL. Nothing else is accepted. */
export function extractPostId(input) {
  if (typeof input !== 'string') return null;
  const s = input.trim();
  if (/^[A-Za-z0-9_-]{20,}$/.test(s)) return s;
  const m = s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/post\/([A-Za-z0-9_-]{20,})/i);
  return m ? m[1] : null;
}

/** Pull the ytInitialData object out of the page HTML (bracket counting, string-aware). */
export function extractYtInitialData(html) {
  const marker = 'var ytInitialData = ';
  const start = html.indexOf(marker);
  if (start === -1) return null;
  const from = start + marker.length;
  let depth = 0, inString = false, escaped = false;
  for (let i = from; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(from, i + 1)); } catch { return null; }
    }
  }
  return null;
}

function findAll(o, key, acc = []) {
  if (Array.isArray(o)) o.forEach((v) => findAll(v, key, acc));
  else if (o && typeof o === 'object') {
    if (Object.prototype.hasOwnProperty.call(o, key)) acc.push(o[key]);
    Object.values(o).forEach((v) => findAll(v, key, acc));
  }
  return acc;
}
const findFirst = (o, key) => findAll(o, key)[0];

/** googleusercontent thumbnail -> original size: keep everything before the first "=" and set the size. */
export function toFullRes(url, maxWidth = 0) {
  const eq = url.indexOf('=');
  const base = eq > -1 ? url.slice(0, eq) : url;
  return maxWidth > 0 ? `${base}=s${maxWidth}` : `${base}=s0`;
}

function bestThumb(thumbs) {
  if (!Array.isArray(thumbs) || !thumbs.length) return null;
  return thumbs.reduce((b, t) => ((t.width || 0) * (t.height || 0) > (b.width || 0) * (b.height || 0) ? t : b), thumbs[0]);
}

/** Turn page HTML into the post info. Throws HttpError when the page is not a readable post. */
export function parsePost(html, maxWidth = 0) {
  const data = extractYtInitialData(html);
  if (!data) throw new HttpError(502, 'Could not read the YouTube page (consent wall, or YouTube changed its layout).');
  const post = findFirst(data, 'backstagePostRenderer') || findFirst(data, 'postRenderer');
  if (!post) throw new HttpError(404, 'Post not found, deleted, or members-only.');

  const urls = [];
  for (const r of findAll(post.backstageAttachment || post, 'backstageImageRenderer')) {
    const b = bestThumb(r && r.image && r.image.thumbnails);
    if (b && b.url) urls.push(b.url);
  }
  const images = [...new Set(urls.map((u) => toFullRes(u, maxWidth)))];

  return {
    author: (post.authorText && ((post.authorText.runs && post.authorText.runs[0] && post.authorText.runs[0].text) || post.authorText.simpleText)) || '',
    published: (post.publishedTimeText && ((post.publishedTimeText.runs && post.publishedTimeText.runs[0] && post.publishedTimeText.runs[0].text) || post.publishedTimeText.simpleText)) || '',
    likes: (post.voteCount && (post.voteCount.simpleText || (post.voteCount.runs && post.voteCount.runs[0] && post.voteCount.runs[0].text))) || '',
    text: ((post.contentText && post.contentText.runs) || []).map((r) => r.text).join('').trim().slice(0, 500),
    images,
  };
}
