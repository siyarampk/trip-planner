// Simple in-memory TTL cache (process-local).
// Used to satisfy: cache identical searches for 30 minutes.

class TTLCache {
  /**
   * @param {{ ttlMs: number, maxEntries: number }} opts
   */
  constructor({ ttlMs, maxEntries } = {}) {
    this.ttlMs = ttlMs ?? 30 * 60 * 1000;
    this.maxEntries = maxEntries ?? 500;
    /** @type {Map<string, { value: any, expiresAt: number }>} */
    this.map = new Map();
  }

  _now() {
    return Date.now();
  }

  _evictIfNeeded() {
    if (this.map.size <= this.maxEntries) return;

    // Evict oldest-ish by expiration (cheapest O(n log n) not needed).
    // We'll scan for the earliest expiresAt.
    let earliestKey = null;
    let earliestExpiresAt = Infinity;
    for (const [k, v] of this.map.entries()) {
      if (v.expiresAt < earliestExpiresAt) {
        earliestExpiresAt = v.expiresAt;
        earliestKey = k;
      }
    }
    if (earliestKey !== null) this.map.delete(earliestKey);
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this._now()) {
      this.map.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value) {
    this._evictIfNeeded();
    this.map.set(key, { value, expiresAt: this._now() + this.ttlMs });
  }
}

module.exports = { TTLCache };

