// GET /api/anime/otakudesu/batch?slug=kgysm-kst-batch-sub-indo
import { slugOf, getBatch } from './_otakudesu.js';

export default {
  name: 'otakudesu/batch',
  category: 'Anime',
  desc: 'Batch download links per quality/host (use batchUrl from otakudesu/detail).',
  codes: ['400', '404', '502'],
  params: [{ n: 'slug', req: 1, ph: 'kgysm-kst-batch-sub-indo' }],
  example: { status: 200, result: { title: 'Kaguya-sama Batch Subtitle Indonesia', url: 'https://otakudesu.blog/batch/kgysm-kst-batch-sub-indo/', slug: 'kgysm-kst-batch-sub-indo', downloads: [{ quality: 'Mp4 720p', size: '1.2 GB', host: 'Mega', url: 'https://example.host/file' }], via: 'blog' } },
  run: async (ctx) => ({ status: 200, result: await getBatch(slugOf(ctx.query.slug ?? ctx.query.url)) }),
};
