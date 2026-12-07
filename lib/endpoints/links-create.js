// POST /api/links {url, alias?}
import { cleanUrl, makeLink } from './_util.js';
export default {
  method: 'POST',
  path: /^links$/,
  handler: async (ctx) => {
    const url = cleanUrl(ctx.body.url);
    const code = await makeLink(ctx, url, ctx.body.alias);
    return { status: 201, result: { id: code, short: `${ctx.origin}/s/${code}`, url } };
  },
};
