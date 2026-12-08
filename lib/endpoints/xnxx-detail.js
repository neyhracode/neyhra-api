// GET /api/nsfw/xnxx/detail?url=<link video xnxx>
import { text } from './_util.js';
import { xnxxDetail, checkXnxxUrl } from './_xnxx.js';

export default {
  name: 'xnxx/detail',
  category: 'NSFW',
  nsfw: true,
  premium: true, // Premium/VIP
  desc: 'XNXX video detail with download links (low, high, HLS). Adult content.',
  codes: ['400', '404', '502'],
  params: [{ n: 'url', req: 1, ph: 'https://www.xnxx.com/video-abc/title' }],
  example: {
    status: 200,
    result: {
      id: '12345678', eid: 'abcdefg', title: 'Video title',
      uploader: { name: 'Channel', url: 'https://www.xnxx.com/channel/name' },
      description: 'Description', duration: '10 min', views: '1.2M', resolution: '1080p', rating: '85%',
      votes: { good: '100', bad: '5' }, uploadDate: '2026-01-01',
      tags: ['tag'],
      thumbnail: { cover: 'https://cdn.example/cover.jpg', cover169: 'https://cdn.example/cover169.jpg', slide: 'https://cdn.example/slide.jpg', slideBig: 'https://cdn.example/slideBig.jpg' },
      videos: { '360p': 'https://cdn.example/low.mp4', '1080p': 'https://cdn.example/high.mp4', HLS: 'https://cdn.example/hls.m3u8' },
    },
  },
  run: async (ctx) => ({ status: 200, result: await xnxxDetail(checkXnxxUrl(text(ctx.query.url, 300, 'url'))) }),
};
