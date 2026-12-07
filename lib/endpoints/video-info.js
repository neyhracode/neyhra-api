// GET /api/video-info (not built yet)
import { HttpError } from '../http.js';
export default {
  method: 'GET',
  path: /^video-info$/,
  handler: () => { throw new HttpError(501, 'This endpoint is not available yet.'); },
};
