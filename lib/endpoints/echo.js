// GET /api/echo?query=
import { text } from './_util.js';
export default {
  method: 'GET',
  path: /^echo$/,
  handler: (ctx) => {
    const q = text(ctx.query.query, 1000, 'query');
    return { status: 200, result: { query: q, length: q.length } };
  },
};
