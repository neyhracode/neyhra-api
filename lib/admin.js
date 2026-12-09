import { db } from './firebase.js';
import { redis } from './redis.js';
import { HttpError } from './http.js';
import { PLANS, effectivePlan, applyGrant } from './plans.js';
import { verifyBearer, invalidatePlanCache } from './users.js';
import { MemCache } from './memcache.js';

const adminMem = new MemCache(1000);

const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

/**
 * Admin = email Google yang terverifikasi ada di env ADMIN_EMAILS (pisah koma),
 * atau uid Firebase ada di ADMIN_UIDS. Kalau dua-duanya kosong, tidak ada admin (aman secara default).
 */
export async function requireAdmin(req) {
  const decoded = await verifyBearer(req);
  const emails = list(process.env.ADMIN_EMAILS).map((s) => s.toLowerCase());
  const uids = list(process.env.ADMIN_UIDS);
  const byEmail = decoded.email_verified === true && !!decoded.email && emails.includes(decoded.email.toLowerCase());
  if (!byEmail && !uids.includes(decoded.uid)) throw new HttpError(403, 'This account is not an admin.');
  return decoded;
}

/**
 * Apakah uid pemilik API key ini admin? Dipakai gateway supaya admin melihat error asli (tidak disamarkan).
 * Cocok kalau uid ada di ADMIN_UIDS, atau email akun (tersimpan di Firestore dari login Google) ada di ADMIN_EMAILS.
 * Hasil di-cache 5 menit di Redis; dipanggil hanya saat request error.
 */
export async function isAdminUid(uid) {
  if (list(process.env.ADMIN_UIDS).includes(uid)) return true;
  const emails = list(process.env.ADMIN_EMAILS).map((s) => s.toLowerCase());
  if (!emails.length) return false;
  const mem = adminMem.get(uid);
  if (mem !== undefined) return mem;
  const r = redis();
  const hit = await r.get('adm:' + uid);
  if (hit && typeof hit.v === 'number') {
    const ok = hit.v === 1;
    adminMem.set(uid, ok, 300_000);
    return ok;
  }
  const snap = await db().collection('users').doc(uid).get();
  const email = snap.exists ? String(snap.data().email || '').toLowerCase() : '';
  const ok = !!email && emails.includes(email);
  adminMem.set(uid, ok, 300_000);
  await r.set('adm:' + uid, { v: ok ? 1 : 0 }, { ex: 300 });
  return ok;
}

// Jangan pernah kirim apiKey ke halaman admin.
const publicUser = (u) => ({
  uid: u.uid,
  name: u.name || '',
  email: u.email || '',
  photo: u.photo || '',
  plan: effectivePlan(u),
  storedPlan: u.plan || 'free',
  planExpiresAt: effectivePlan(u) === 'free' ? null : u.planExpiresAt || null,
  balance: u.balance || 0,
  createdAt: u.createdAt || null,
});

/** GET /api/admin-users?q=<email/uid>&filter=paid : cari user, atau daftar yang sedang Premium/VIP. */
export async function adminUsers(req, res, url) {
  await requireAdmin(req);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
  const filter = url.searchParams.get('filter');
  const users = db().collection('users');
  let docs = [];

  if (q) {
    const found = new Map();
    if (/^[A-Za-z0-9]{20,40}$/.test(q)) {
      const s = await users.doc(q).get();
      if (s.exists) found.set(s.id, s);
    }
    const lower = q.toLowerCase();
    const s = await users.where('email', '>=', lower).where('email', '<=', lower + '\uf8ff').limit(20).get();
    s.docs.forEach((d) => found.set(d.id, d));
    docs = [...found.values()];
  } else if (filter === 'paid') {
    docs = (await users.where('plan', 'in', ['premium', 'vip']).limit(100).get()).docs;
  } else {
    docs = (await users.orderBy('createdAt', 'desc').limit(20).get()).docs;
  }

  let out = docs.map((d) => publicUser(d.data()));
  if (!q && filter === 'paid') out = out.filter((u) => u.plan !== 'free'); // buang yang sudah kedaluwarsa
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ users: out });
}

/**
 * POST /api/admin-grant {uid, plan?, days?, permanent?, balanceDelta?}
 * Mengatur plan (premium/vip/free) dan/atau menambah/mengurangi saldo satu user.
 */
export async function adminGrant(req, res) {
  const admin = await requireAdmin(req);
  const b = typeof req.body === 'object' && req.body ? req.body : {};
  const uid = typeof b.uid === 'string' ? b.uid : '';
  if (!/^[A-Za-z0-9]{10,64}$/.test(uid)) throw new HttpError(400, 'Missing or invalid uid.');

  const hasPlan = b.plan !== undefined && b.plan !== null && b.plan !== '';
  const hasBalance = b.balanceDelta !== undefined && b.balanceDelta !== null && b.balanceDelta !== '';
  if (!hasPlan && !hasBalance) throw new HttpError(400, 'Nothing to change. Choose a plan or a balance amount.');

  let plan = null, days = null, permanent = false;
  if (hasPlan) {
    if (!PLANS[b.plan]) throw new HttpError(400, 'Plan must be free, premium or vip.');
    plan = b.plan;
    permanent = b.permanent === true;
    if (plan !== 'free' && !permanent) {
      days = Number(b.days);
      if (!Number.isInteger(days) || days < 1 || days > 3650) throw new HttpError(400, 'Days must be a whole number from 1 to 3650.');
    }
  }
  let delta = 0;
  if (hasBalance) {
    delta = Number(b.balanceDelta);
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100000000) throw new HttpError(400, 'Balance change must be a whole number of Rupiah, not 0.');
  }

  const ref = db().collection('users').doc(uid);
  const logRef = db().collection('adminLogs').doc();
  const result = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, 'User not found.');
    const u = snap.data();
    const patch = {};
    let extended = false;
    if (hasPlan) {
      const g = applyGrant(u, { plan, days, permanent });
      patch.plan = g.plan;
      patch.planExpiresAt = g.planExpiresAt;
      extended = g.extended;
    }
    if (hasBalance) {
      const next = (u.balance || 0) + delta;
      if (next < 0) throw new HttpError(409, 'Balance cannot go below Rp0.');
      patch.balance = next;
    }
    tx.update(ref, patch);
    tx.set(logRef, {
      at: Date.now(), byUid: admin.uid, byEmail: admin.email || '', targetUid: uid, targetEmail: u.email || '',
      before: { plan: u.plan || 'free', planExpiresAt: u.planExpiresAt || null, balance: u.balance || 0 },
      change: { plan, days, permanent, balanceDelta: delta || null }, after: patch,
    });
    return { ...publicUser({ ...u, ...patch }), extended };
  });

  invalidatePlanCache(uid);
  await redis().del('plan:' + uid); // plan baru langsung berlaku (cache 60 detik dibuang)
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ user: result });
}
