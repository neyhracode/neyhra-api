// POST /api/convert (not built yet)
import { HttpError } from '../http.js';
export default {
  method: 'POST',
  path: /^convert$/,
  handler: () => { throw new HttpError(501, 'This endpoint is not available yet.'); },
};
