import { createHash, randomBytes } from 'node:crypto';
import { HttpError } from './http.js';

export const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
export const generateKey = () => 'ney_' + randomBytes(16).toString('hex');

const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
export function randomCode(n = 7) {
  const b = randomBytes(n);
  let out = '';
  for (let i = 0; i < n; i++) out += ALPHABET[b[i] % ALPHABET.length];
  return out;
}

export function validateCustomKey(k) {
  if (typeof k !== 'string' || !/^[A-Za-z0-9_-]{12,40}$/.test(k))
    throw new HttpError(400, 'Custom key must be 12 to 40 characters: letters, numbers, - and _.');
  return k;
}
