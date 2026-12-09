import { db } from './firebase.js';
import { redis } from './redis.js';
import { HttpError } from './http.js';
import { generateKey, sha, validateCustomKey } from './keys.js';
import { PLANS, effectivePlan, utcDay, secondsToReset } from './plans.js';
import { verifyBearer, ensureUser, invalidateKeyCache, invalidatePlanCache } from './users.js';

/** GET /api/me: profile, plan, key and today's usage for the signed-in user. */
export async function me(req, res) {
  const decoded = await verifyBearer(req);
  const user = await ensureUser(decoded);
  const plan = effectivePlan(user);
  const limit = PLANS[plan].limit;
  const used = Number(await redis().get(`rl:${user.uid}:${utcDay()}`)) || 0;
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    uid: user.uid,
    name: user.name,
    email: user.email,
    photo: user.photo,
    plan,
    planName: PLANS[plan].name,
    planExpiresAt: plan === 'free' ? null : user.planExpiresAt || null,
    balance: user.balance || 0,
    prices: { premium: PLANS.premium.prices, vip: PLANS.vip.prices },
    apiKey: user.apiKey,
    quota: {
      limit,
      used,
      left: limit === null ? null : Math.max(0, limit - used),
      resetsInSeconds: secondsToReset(),
    },
  });
}

/** POST /api/me/key: regenerate the key, or set a custom one (Premium/VIP). */
export async function rotateKey(req, res) {
  const decoded = await verifyBearer(req);
  const user = await ensureUser(decoded);
  const plan = effectivePlan(user);
  const body = typeof req.body === 'object' && req.body ? req.body : {};

  let custom = null;
  if (body.custom !== undefined && body.custom !== null && body.custom !== '') {
    if (plan === 'free') throw new HttpError(403, 'Custom API keys come with Premium and VIP.');
    custom = validateCustomKey(body.custom);
  }

  const oldHash = sha(user.apiKey);
  const keys = db().collection('keys');
  const userRef = db().collection('users').doc(user.uid);

  const key = await db().runTransaction(async (tx) => {
    let k = null;
    if (custom) {
      if ((await tx.get(keys.doc(sha(custom)))).exists) throw new HttpError(409, 'That key is already taken. Try another one.');
      k = custom;
    } else {
      for (let i = 0; i < 5 && !k; i++) {
        const c = generateKey();
        if (!(await tx.get(keys.doc(sha(c)))).exists) k = c;
      }
      if (!k) throw new HttpError(500, 'Could not create an API key. Try again.');
    }
    tx.set(keys.doc(sha(k)), { uid: user.uid, createdAt: Date.now() });
    tx.delete(keys.doc(oldHash));
    tx.update(userRef, { apiKey: k });
    return k;
  });
  const newHash = sha(key);

  invalidateKeyCache(oldHash);
  const r = redis();
  await Promise.all([r.del('key:' + oldHash), r.set('key:' + newHash, { uid: user.uid })]);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ apiKey: key });
}

/** POST /api/me/purchase {plan, days}: pay for a plan from the account balance. */
export async function purchase(req, res) {
  const decoded = await verifyBearer(req);
  await ensureUser(decoded);
  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const plan = body.plan;
  const days = Number(body.days);
  if (!PLANS[plan] || plan === 'free') throw new HttpError(400, 'Choose Premium or VIP.');
  const price = PLANS[plan].prices[days];
  if (!price) throw new HttpError(400, 'Choose 1, 10 or 30 days.');

  const ref = db().collection('users').doc(decoded.uid);
  const orderRef = ref.collection('orders').doc();
  const out = await db().runTransaction(async (tx) => {
    const u = (await tx.get(ref)).data();
    const balance = u.balance || 0;
    if (balance < price) throw new HttpError(402, 'Not enough balance. Top up first.');
    const now = Date.now();
    const same = effectivePlan(u) === plan;
    if (same && !u.planExpiresAt) throw new HttpError(409, 'This plan has no expiry date, so there is nothing to extend.');
    // Same plan: extend from the current end date. Different plan: starts now.
    const start = same ? u.planExpiresAt : now;
    const planExpiresAt = start + days * 86400000;
    tx.update(ref, { balance: balance - price, plan, planExpiresAt });
    tx.set(orderRef, { plan, days, price, at: now, extended: same });
    return { plan, planExpiresAt, balance: balance - price };
  });
  invalidatePlanCache(decoded.uid);
  await redis().del('plan:' + decoded.uid);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(out);
}

/** GET /api/me/orders: latest 20 purchases. */
export async function orders(req, res) {
  const decoded = await verifyBearer(req);
  const snap = await db().collection('users').doc(decoded.uid).collection('orders').orderBy('at', 'desc').limit(20).get();
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ orders: snap.docs.map((d) => d.data()) });
}
