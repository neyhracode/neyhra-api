// GET /api/downloader/stickerly?url=<sticker.ly link or pack ID>
// Ambil semua stiker dari satu pack sticker.ly (link langsung per file + link ZIP).
import { text } from './_util.js';
import { stickerlyDownload, packImageUrl, packThumbnail } from '../assets/stickerly.js';
import { withStickerly } from './_stickerly.js';

export default {
  name: 'stickerly',
  category: 'Downloader',
  desc: 'Get every sticker in a sticker.ly pack: direct file links plus a ZIP of the whole pack. Accepts a share link or a pack ID.',
  codes: ['400', '404', '502'],
  params: [
    { n: 'url', req: 1, ph: 'https://sticker.ly/s/FICTIG' },
  ],
  example: {
    status: 200,
    result: {
      packId: 'FICTIG',
      name: 'Kucing Lucu',
      author: 'neyhra',
      stickerCount: 2,
      isAnimated: false,
      viewCount: 12034,
      exportCount: 842,
      url: 'https://sticker.ly/s/FICTIG',
      thumbnail: 'https://stickerly.pstatic.net/sticker_pack/xxxx/FICTIG/0/xxxx.png',
      zipUrl: 'https://stickerly.pstatic.net/sticker_pack/xxxx/FICTIG/0/pack.zip',
      stickers: [
        { index: 1, fileName: 'a1.png', url: 'https://stickerly.pstatic.net/sticker_pack/xxxx/FICTIG/0/a1.png', isAnimated: false },
        { index: 2, fileName: 'a2.png', url: 'https://stickerly.pstatic.net/sticker_pack/xxxx/FICTIG/0/a2.png', isAnimated: false },
      ],
    },
  },
  run: async (ctx) => {
    const input = text(ctx.query.url, 300, 'url').trim();
    const p = await withStickerly(() => stickerlyDownload(input));
    return {
      status: 200,
      result: {
        packId: p.packId,
        name: p.name,
        author: p.author,
        stickerCount: p.stickerCount,
        isAnimated: p.isAnimated,
        viewCount: p.viewCount,
        exportCount: p.exportCount,
        url: p.url,
        thumbnail: packThumbnail(p),
        zipUrl: packImageUrl(p, p.resourceZip),
        stickers: p.stickers.map((s, i) => ({
          index: i + 1,
          fileName: s.fileName,
          url: packImageUrl(p, s.fileName),
          isAnimated: s.isAnimated,
        })),
      },
    };
  },
};
