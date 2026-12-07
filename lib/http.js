export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const NAMES = {
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found',
  405: 'Method Not Allowed', 409: 'Conflict', 402: 'Payment Required', 429: 'Too Many Requests',
  500: 'Internal Server Error', 501: 'Not Implemented', 502: 'Bad Gateway',
};

export function fail(res, e) {
  const known = e instanceof HttpError;
  const status = known ? e.status : 500;
  if (!known) console.error(e);
  res.status(status).json({
    status,
    error: NAMES[status] || 'Error',
    message: known ? e.message : 'Internal server error.',
  });
}

export const originOf = (req) =>
  `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
