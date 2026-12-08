// limit: null = unlimited
export const PLANS = {
  free: { name: 'Free', limit: 500 },
  // prices: Rupiah per duration in days. EDIT THESE to match your real pricing.
  premium: { name: 'Premium', limit: 10000, prices: { 1: 1000, 10: 4000, 30: 10000 } },
  vip: { name: 'VIP', limit: null, prices: { 1: 2000, 10: 8000, 30: 20000 } },
};

// A paid plan counts only while planExpiresAt (epoch ms) is in the future.
// If planExpiresAt is missing on a paid plan, it is treated as having no expiry.
export function effectivePlan(user) {
  const p = user && user.plan;
  if (!p || p === 'free' || !PLANS[p]) return 'free';
  if (user.planExpiresAt && user.planExpiresAt <= Date.now()) return 'free';
  return p;
}

// Premium dan VIP sama-sama dianggap berbayar (VIP tingkat di atas Premium).
export const isPaid = (plan) => plan === 'premium' || plan === 'vip';

const WIB_OFFSET_MS = 7 * 3600 * 1000;
const nowWib = () => new Date(Date.now() + WIB_OFFSET_MS);

// Tanggal hari ini di GMT+7 (WIB), dipakai untuk kunci kuota harian (reset 00:00 GMT+7).
export const utcDay = () => nowWib().toISOString().slice(0, 10);
export const secondsToReset = () => {
  const d = nowWib();
  return 86400 - (d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds());
};

/**
 * Hitung plan baru untuk pemberian manual dari admin (fungsi murni, tanpa database).
 *  - plan 'free'            -> cabut plan (planExpiresAt = null)
 *  - permanent: true        -> plan tanpa tanggal habis
 *  - days: N                -> plan yang sama dan masih aktif: diperpanjang dari tanggal habis;
 *                              selain itu mulai dari sekarang (sama seperti pembelian di /profile)
 */
export function applyGrant(user, { plan, days, permanent }, now = Date.now()) {
  if (plan === 'free') return { plan: 'free', planExpiresAt: null, extended: false };
  if (!PLANS[plan]) throw new Error('Unknown plan.');
  if (permanent) return { plan, planExpiresAt: null, extended: false };
  const same = !!user && user.plan === plan && (!user.planExpiresAt || user.planExpiresAt > now);
  const start = same && user.planExpiresAt ? user.planExpiresAt : now;
  return { plan, planExpiresAt: start + days * 86400000, extended: same && !!user.planExpiresAt };
}
