// POST /tools/sfile
// Upload file ke sfile.co dari URL file langsung atau konten base64.
import { parseContentDisposition } from '../assets/sfileScrape.js';
import { HttpError } from './_util.js';
import { withSfile } from './_sfile.js';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB batas aman untuk serverless

function filenameFromUrl(rawUrl) {
  try {
    const seg = decodeURIComponent(new URL(rawUrl).pathname.split('/').filter(Boolean).pop() || '');
    return seg && seg.includes('.') ? seg : null;
  } catch {
    return null;
  }
}

async function fetchRemoteFile(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new HttpError(400, 'url is not a valid URL.');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new HttpError(400, 'url must use http or https.');
  }

  let res;
  try {
    res = await fetch(u.href, { redirect: 'follow', signal: AbortSignal.timeout(15000) });
  } catch {
    throw new HttpError(502, 'Could not download file from url.');
  }
  if (!res.ok) throw new HttpError(502, `Source URL answered with HTTP ${res.status}.`);

  const cl = Number(res.headers.get('content-length') || 0);
  if (cl > MAX_UPLOAD_BYTES) {
    throw new HttpError(400, `File size exceeds the ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB limit.`);
  }

  const arr = new Uint8Array(await res.arrayBuffer());
  if (arr.byteLength > MAX_UPLOAD_BYTES) {
    throw new HttpError(400, `File size exceeds the ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB limit.`);
  }

  const cdName = parseContentDisposition(res.headers.get('content-disposition')).filename;
  return {
    buffer: Buffer.from(arr),
    filename: cdName || filenameFromUrl(res.url || rawUrl),
  };
}

export default {
  name: 'sfile',
  category: 'Tools',
  method: 'POST',
  desc: 'Upload a file to sfile.co from a direct file URL or base64 content.',
  codes: ['502'],
  params: [
    { n: 'url', req: 0, ph: 'https://example.com/sample.txt' },
    { n: 'base64', req: 0, ph: 'SGVsbG8gd29ybGQ=' },
    { n: 'filename', req: 0, ph: 'sample.txt' },
    { n: 'description', req: 0, ph: 'Uploaded via NeyhraAPI' },
  ],
  example: {
    status: 200,
    result: {
      duplicate: false,
      shareUrl: 'https://sfile.co/AbCdEfGhIj',
      shareCode: 'AbCdEfGhIj',
      fileId: 123456,
      name: 'sample.txt',
      sizeBytes: 11,
      sizeLabel: '11 B',
      hash: '3e25960a79dbc69b674cd4ec67a72c62',
      message: null,
    },
  },
  run: async (ctx) => {
    const body = ctx.body || {};
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const rawB64 = typeof body.base64 === 'string' ? body.base64.trim() : '';
    let filename = typeof body.filename === 'string' ? body.filename.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';

    if (!rawUrl && !rawB64) {
      throw new HttpError(400, 'Provide either url or base64 in the JSON body.');
    }
    if (rawUrl && rawB64) {
      throw new HttpError(400, 'Provide only one of url or base64, not both.');
    }

    let buffer;
    if (rawUrl) {
      const remote = await fetchRemoteFile(rawUrl);
      buffer = remote.buffer;
      if (!filename) filename = remote.filename || '';
    } else {
      const cleaned = rawB64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
      buffer = Buffer.from(cleaned, 'base64');
      if (!buffer.length) throw new HttpError(400, 'base64 content is empty or invalid.');
      if (buffer.length > MAX_UPLOAD_BYTES) {
        throw new HttpError(400, `File size exceeds the ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB limit.`);
      }
    }

    if (!filename) {
      throw new HttpError(400, 'Missing parameter: filename (required with a valid extension, e.g. file.txt).');
    }

    const result = await withSfile(
      (sfile) => sfile.uploadFile(buffer, { filename, description }),
      { timeoutMs: 25000, retries: 1 }
    );
    return { status: 200, result };
  },
};
