/**
 * Bounded in-memory TTL cache (L1 cache for persistent VPS process).
 * Eliminates redundant remote Redis/Firestore round-trips on hot paths.
 */
export class MemCache {
  constructor(maxSize = 5000) {
    this.maxSize = maxSize;
    this.map = new Map();
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (entry.exp && Date.now() > entry.exp) {
      this.map.delete(key);
      return undefined;
    }
    return entry.val;
  }

  set(key, val, ttlMs = 0) {
    if (this.map.size >= this.maxSize && !this.map.has(key)) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    this.map.set(key, { val, exp: ttlMs > 0 ? Date.now() + ttlMs : 0 });
  }

  del(key) {
    this.map.delete(key);
  }
}
