// GET /api/ping  (needs a valid key, but does not use up the daily quota)
export default {
  method: 'GET',
  path: /^ping$/,
  free: true,
  handler: () => ({ status: 200, message: 'pong', time: new Date().toISOString() }),
};
