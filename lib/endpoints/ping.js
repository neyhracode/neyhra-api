// GET /api/ping
export default {
  method: 'GET',
  path: /^ping$/,
  handler: () => ({ status: 200, message: 'pong', time: new Date().toISOString() }),
};
