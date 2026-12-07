import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpError } from './http.js';

function credentials() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new HttpError(500, 'Server is missing FIREBASE_SERVICE_ACCOUNT.');
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  const json = JSON.parse(text);
  if (json.private_key) json.private_key = json.private_key.replace(/\\n/g, '\n');
  return json;
}

const app = () => getApps()[0] || initializeApp({ credential: cert(credentials()) });
export const adminAuth = () => getAuth(app());
export const db = () => getFirestore(app());
