// GET /api/stalk/pixiv/comment?id=<id atau link>&size=20&offset=0
import { int, ident, getComments } from './_pixiv.js';

export default {
  name: 'pixiv/comment',
  category: 'Stalk',
  desc: 'Comments on an artwork, newest first.',
  codes: ['403', '404', '502'],
  params: [
    { n: 'id', req: 1, ph: '123456789' },
    { n: 'size', req: 0, t: 'number', ph: '20' },
    { n: 'offset', req: 0, t: 'number', ph: '0' },
  ],
  example: {
    status: 200,
    result: { id: '123456789', total: 3, limit: 20, offset: 0, comments: [{ id: '1', userId: '5678', userName: 'Fan', comment: 'Nice!', stampId: null, date: '2026-01-02 10:00', hasReplies: false, isDeletedUser: false }] },
  },
  run: async (ctx) => {
    const q = ctx.query;
    return { status: 200, result: await getComments(ident(q.id, 'id'), int(q.size, 'size', 20, 1, 50), int(q.offset, 'offset', 0, 0, 100000)) };
  },
};
