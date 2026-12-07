// Helper bersama untuk file endpoint. File berawalan "_" tidak dianggap endpoint.
import { HttpError } from '../http.js';
export { HttpError };

export const text = (v, max, name) => {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, `Missing parameter: ${name}.`);
  if (v.length > max) throw new HttpError(400, `${name} is too long (max ${max} characters).`);
  return v;
};
