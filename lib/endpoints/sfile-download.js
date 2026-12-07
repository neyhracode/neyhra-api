// GET /downloader/sfile?url=<sfile url or short>&verify=true
// Ambil direct download URL dari halaman file sfile.co.
import { HttpError, text } from './_util.js';
import { withSfile } from './_sfile.js';

export default {
  name: 'sfile',
  category: 'Downloader',
  desc: 'Get direct download URL and metadata from an sfile.co link or short code.',
  codes: ['404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://sfile.co/luUuawBiQMb' },
    { n: 'verify', req: 0, ph: 'true' },
  ],
  example: {
    status: 200,
    result: {
      short: 'luUuawBiQMb',
      name: 'example.zip',
      filename: 'example.zip',
      directUrl: 'https://download.sfile.co/downloadfile/...',
      alternates: [],
      dwUrl: 'https://sfile.co/download/...',
      waitSeconds: 5,
      sizeBytes: 123456,
      mime: 'application/zip',
      verified: true,
    },
  },
  run: async (ctx) => {
    const input = text(ctx.query.url, 300, 'url');

    let verify = true;
    if (ctx.query.verify !== undefined) {
      const v = String(ctx.query.verify).toLowerCase();
      if (!['true', 'false', '1', '0'].includes(v)) {
        throw new HttpError(400, 'verify must be true or false.');
      }
      verify = v === 'true' || v === '1';
    }

    const result = await withSfile((sfile) => sfile.getDownloadUrl(input, { verify }));
    return { status: 200, result };
  },
};
