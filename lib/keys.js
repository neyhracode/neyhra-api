import { createHash, randomInt } from 'node:crypto';
import { HttpError } from './http.js';

export const sha = (s) => createHash('sha256').update(String(s)).digest('hex');

// API key: 7 random uppercase letters/digits, e.g. 6MQLL83
const KEY_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export function generateKey() {
  let out = '';
  for (let i = 0; i < 7; i++) out += KEY_CHARS[randomInt(KEY_CHARS.length)];
  return out;
}

export function validateCustomKey(k) {
  if (typeof k !== 'string' || !/^[A-Za-z0-9_-]{12,40}$/.test(k))
    throw new HttpError(400, 'Custom key must be 12 to 40 characters: letters, numbers, - and _.');
  return k;
}
