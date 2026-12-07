// GET /api/links/{id}
import { redis } from '../redis.js';
import { HttpError } from '../http.js';
export default {
  method: 'GET',
  path: /^links\/([A-Za-z0-9_-]+)$/,
  handler: async (ctx, id) => {
    const [rec, clicks] = await Promise.all([redis().get('link:' + id), redis().get('clicks:' + id)]);
    if (!rec || rec.uid !== ctx.uid) throw new HttpError(404, 'No resource matches that id.');
    return { status: 200, result: { id, short: `${ctx.origin}/s/${id}`, url: rec.url, clicks: Number(clicks) || 0 } };
  },
};
