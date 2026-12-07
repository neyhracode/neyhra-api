// Shared client auth for login.html and docs.html (Firebase Auth, Google sign-in).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup,
  signInWithRedirect, getRedirectResult, signOut as fbSignOut,
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { firebaseConfig } from './firebase-config.js';

export const configured = !!firebaseConfig.apiKey && !/^YOUR_/.test(firebaseConfig.apiKey);

let auth = null;
if (configured) {
  auth = getAuth(initializeApp(firebaseConfig));
  getRedirectResult(auth).catch(() => {});
}

/** Resolves once with the current user (or null) after Firebase restores the session. */
export const authReady = new Promise((resolve) => {
  if (!auth) return resolve(null);
  const off = onAuthStateChanged(auth, (u) => { off(); resolve(u); });
});

export const onUser = (cb) => (auth ? onAuthStateChanged(auth, cb) : () => {});

/** Only same-site paths are allowed as a post-login destination. */
export function safeNext(fallback = '/docs') {
  const n = new URLSearchParams(location.search).get('next') || '';
  return /^\/(?![/\\])[^\s]*$/.test(n) ? n : fallback;
}

/** Returns the user, or null when the person closed the popup. Throws on real errors. */
export async function signInGoogle() {
  if (!auth) throw Object.assign(new Error('Firebase is not configured.'), { code: 'app/not-configured' });
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    return (await signInWithPopup(auth, provider)).user;
  } catch (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return null;
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw e;
  }
}

export const signOut = () => (auth ? fbSignOut(auth) : Promise.resolve());
export const currentUser = () => (auth ? auth.currentUser : null);

/** fetch() to our own API with the Firebase ID token attached. */
export async function apiFetch(path, { method = 'GET', body } = {}) {
  const user = auth && auth.currentUser;
  if (!user) throw Object.assign(new Error('Not signed in.'), { status: 401 });
  const token = await user.getIdToken();
  const headers = { Authorization: 'Bearer ' + token };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) throw Object.assign(new Error((data && data.message) || 'Request failed (' + res.status + ').'), { status: res.status });
  return data;
}
