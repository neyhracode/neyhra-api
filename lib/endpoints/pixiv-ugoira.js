// GET /api/downloader/pixiv/ugoira?id=<id atau link>
import { ident, getUgoira } from './_pixiv.js';

export default {
  name: 'pixiv/ugoira',
  category: 'Downloader',
  desc: 'Ugoira (animated artwork) frame list and zip links. Download a zip through /api/downloader/pixiv/image.',
  premium: true, // Premium/VIP
  codes: ['403', '404', '502'],
  params: [{ n: 'id', req: 1, ph: '123456789' }],
  example: {
    status: 200,
    result: { id: '123456789', zip: 'https://i.pximg.net/img-zip-ugoira/img/2026/01/01/00/00/00/123456789_ugoira600x600.zip', zipOriginal: 'https://i.pximg.net/img-zip-ugoira/img/2026/01/01/00/00/00/123456789_ugoira1920x1080.zip', mime: 'image/jpeg', frames: [{ file: '000000.jpg', delay: 70 }] },
  },
  run: async (ctx) => ({ status: 200, result: await getUgoira(ident(ctx.query.id, 'id')) }),
};
