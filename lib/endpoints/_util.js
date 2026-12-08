// Helper bersama untuk file endpoint. File berawalan "_" tidak dianggap endpoint.
import { HttpError } from '../http.js';
export { HttpError };

export const text = (v, max, name) => {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, `Missing parameter: ${name}.`);
  if (v.length > max) throw new HttpError(400, `${name} is too long (max ${max} characters).`);
  return v;
};

// Validator query bersama (kosong/undefined -> pakai default).
const empty = (v) => v === undefined || v === null || v === '';

export const int = (v, name, def, min, max) => {
  if (empty(v)) return def;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${name} must be a whole number from ${min} to ${max}.`);
  return n;
};

export const oneOf = (v, name, list, def) => {
  if (empty(v)) return def;
  const s = String(v).trim().toLowerCase();
  if (!list.includes(s)) throw new HttpError(400, `${name} must be one of: ${list.join(', ')}.`);
  return s;
};

export const flag = (v, name) => {
  if (empty(v)) return undefined;
  const s = String(v).toLowerCase();
  if (!['true', 'false', '1', '0'].includes(s)) throw new HttpError(400, `${name} must be true or false.`);
  return s === 'true' || s === '1';
};
