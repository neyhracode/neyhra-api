import { db, adminAuth } from './firebase.js';
import { redis } from './redis.js';
import { HttpError } from './http.js';
import { generateKey, sha } from './keys.js';
import { effectivePlan } from './plans.js';
import { MemCache } from './memcache.js';

const keyMem = new MemCache(10000);
const planMem = new MemCache(10000);

export const invalidateKeyCache = (hash) => keyMem.del(hash);
export const invalidatePlanCache = (uid) => planMem.del(uid);

export async function verifyBearer(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) throw new HttpError(401, 'Sign in first.');
  try {
    return await adminAuth().verifyIdToken(token);
  } catch {
    throw new HttpError(401, 'Your session expired. Sign in again.');
  }
}

/** Returns the user document, creating it (with a first API key) on first sign-in. */
export async function ensureUser(decoded) {
  const ref = db().collection('users').doc(decoded.uid);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return snap.data();
    // Short keys can (very rarely) collide, so make sure the key is unused.
    let key = null;
    for (let i = 0; i < 5 && !key; i++) {
      const k = generateKey();
      if (!(await tx.get(db().collection('keys').doc(sha(k)))).exists) key = k;
    }
    if (!key) throw new HttpError(500, 'Could not create an API key. Try again.');
    const now = Date.now();
    const data = {
      uid: decoded.uid,
      email: decoded.email || '',
      name: decoded.name || (decoded.email || '').split('@')[0] || 'User',
      photo: decoded.picture || '',
      plan: 'free',
      planExpiresAt: null,
      balance: 0,
      apiKey: key,
      createdAt: now,
    };
    tx.set(db().collection('keys').doc(sha(key)), { uid: decoded.uid, createdAt: now });
    tx.set(ref, data);
    return data;
  });
}

/** API key -> uid. L1 memory -> Redis -> Firestore on a miss (then backfills). */
export async function uidForKey(key) {
  const h = sha(key);
  const mem = keyMem.get(h);
  if (mem !== undefined) return mem;
  const r = redis();
  const hit = await r.get('key:' + h);
  if (hit && hit.uid) {
    keyMem.set(h, hit.uid, 300_000);
    return hit.uid;
  }
  const snap = await db().collection('keys').doc(h).get();
  if (!snap.exists) return null;
  const uid = snap.data().uid;
  keyMem.set(h, uid, 300_000);
  await r.set('key:' + h, { uid });
  return uid;
}

/** Effective plan for a uid, cached in L1 memory (30s) + Redis (60s). */
export async function planForUid(uid) {
  const mem = planMem.get(uid);
  if (mem !== undefined) return mem;
  const r = redis();
  const hit = await r.get('plan:' + uid);
  if (hit && hit.plan) {
    planMem.set(uid, hit.plan, 30_000);
    return hit.plan;
  }
  const snap = await db().collection('users').doc(uid).get();
  if (!snap.exists) return null;
  const plan = effectivePlan(snap.data());
  planMem.set(uid, plan, 30_000);
  await r.set('plan:' + uid, { plan }, { ex: 60 });
  return plan;
}
