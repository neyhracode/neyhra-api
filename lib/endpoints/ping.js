// GET /api/information/ping  (butuh key yang valid, tapi tidak memotong kuota harian)
export default {
  category: 'Information',
  desc: 'Check your key. No quota used.',
  free: true,
  params: [],
  example: { status: 200, message: 'pong', time: '2026-12-08T02:41:07.000Z' },
  run: () => ({ status: 200, message: 'pong', time: new Date().toISOString() }),
};
