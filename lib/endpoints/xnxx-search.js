// GET /api/nsfw/xnxx/search?q=<kata kunci>&page=1
import { text, int } from './_util.js';
import { xnxxSearch } from './_xnxx.js';

export default {
  name: 'xnxx/search',
  category: 'NSFW',
  nsfw: true,
  premium: true, // Premium/VIP
  desc: 'Search XNXX videos by keyword (adult content).',
  codes: ['404', '502'],
  params: [
    { n: 'q', req: 1, ph: 'keyword' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
  ],
  example: {
    status: 200,
    result: {
      page: 1, totalResults: 12345, totalPages: 50,
      results: [{
        id: '12345678', eid: 'abcdefg', title: 'Video title',
        channel: { name: 'Channel', url: 'https://www.xnxx.com/channel/name' },
        duration: '10min', views: '1.2M', rating: '85%', resolution: '1080p',
        thumbnail: { cover: 'https://cdn.example/cover.jpg', preview: 'https://cdn.example/preview.mp4' },
        url: 'https://www.xnxx.com/video-abc/title',
      }],
    },
  },
  run: async (ctx) => ({
    status: 200,
    result: await xnxxSearch(text(ctx.query.q, 100, 'q').trim(), int(ctx.query.page, 'page', 1, 1, 1000)),
  }),
};
