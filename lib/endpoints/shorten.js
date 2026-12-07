// GET /api/shorten?url=
import { cleanUrl, makeLink } from './_util.js';
export default {
  method: 'GET',
  path: /^shorten$/,
  handler: async (ctx) => {
    const url = cleanUrl(ctx.query.url);
    const code = await makeLink(ctx, url);
    return { status: 200, result: { short: `${ctx.origin}/s/${code}`, original: url } };
  },
};
