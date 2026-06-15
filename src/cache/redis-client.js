/**
 * Redis cache client with automatic in-memory fallback.
 */

const { createClient } = require('redis');

// In-memory fallback TTL Cache
class MemoryCache {
  constructor() {
    this.store = new Map();
  }

  set(key, value, ttlSeconds) {
    const expiresAt = Date.now() + (ttlSeconds * 1000);
    this.store.set(key, { value, expiresAt });
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  del(key) {
    this.store.delete(key);
  }

  flushAll() {
    this.store.clear();
  }
}

const memoryCache = new MemoryCache();
let redisClient = null;
let useRedis = false;

async function initRedis() {
  const redisUrl = process.env.REDIS_URL || `redis://${process.env.REDIS_HOST || 'localhost'}:${process.env.REDIS_PORT || 6379}`;
  console.log(`[Cache] Attempting to connect to Redis at: ${redisUrl}`);

  try {
    redisClient = createClient({
      url: redisUrl,
      socket: {
        connectTimeout: 2000,
        reconnectStrategy: (retries) => {
          if (retries > 3) {
            console.warn('[Cache] Redis reconnect failed. Sticking with in-memory cache.');
            useRedis = false;
            return false; // stop reconnecting
          }
          return Math.min(retries * 500, 2000);
        }
      }
    });

    redisClient.on('error', (err) => {
      if (useRedis) {
        console.warn('[Cache] Redis error occurred:', err.message);
      }
      useRedis = false;
    });

    redisClient.on('connect', () => {
      console.log('[Cache] Redis client connected!');
      useRedis = true;
    });

    await redisClient.connect();
  } catch (err) {
    console.warn('[Cache] Could not connect to Redis. Using in-memory fallback cache:', err.message);
    useRedis = false;
  }
}

// Automatically try initializing redis on import, but don't let it crash the process
initRedis().catch(err => {
  console.warn('[Cache] Redis initialization error, using in-memory cache:', err.message);
});

/**
 * Get value from cache
 * @param {string} key
 */
async function get(key) {
  if (useRedis && redisClient) {
    try {
      const data = await redisClient.get(key);
      return data ? JSON.parse(data) : null;
    } catch (err) {
      console.warn(`[Cache] Redis GET failed for key: ${key}, checking in-memory cache.`, err.message);
    }
  }
  return memoryCache.get(key);
}

/**
 * Set value in cache with TTL
 * @param {string} key
 * @param {any} value
 * @param {number} ttlSeconds
 */
async function set(key, value, ttlSeconds = 1800) {
  const serialized = JSON.stringify(value);
  memoryCache.set(key, value, ttlSeconds);

  if (useRedis && redisClient) {
    try {
      await redisClient.set(key, serialized, {
        EX: ttlSeconds
      });
    } catch (err) {
      console.warn(`[Cache] Redis SET failed for key: ${key}`, err.message);
    }
  }
}

/**
 * Delete key from cache
 * @param {string} key
 */
async function del(key) {
  memoryCache.del(key);
  if (useRedis && redisClient) {
    try {
      await redisClient.del(key);
    } catch (err) {
      console.warn(`[Cache] Redis DEL failed for key: ${key}`, err.message);
    }
  }
}

module.exports = {
  get,
  set,
  del,
  useRedis: () => useRedis
};
