import { Redis } from '@upstash/redis';
import { HttpError } from './http.js';

let client;
export function redis() {
  if (client) return client;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new HttpError(500, 'Server is missing Upstash Redis credentials.');
  client = new Redis({ url, token });
  return client;
}
