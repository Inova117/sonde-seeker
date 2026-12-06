export interface CacheMetrics {
  size: number;
  maxEntries: number;
  hits: number;
  misses: number;
  evictions: number;
  hitRatePct: number;
}

interface LruEntry<V> {
  value: V;
  expiresAt: number;
}

/**
 * Generic bounded LRU cache with explicit maxEntries cap, TTL expiration,
 * and hit/miss/eviction observability metrics for 24/7 production stability.
 */
export class BoundedLruCache<K, V> {
  private readonly map = new Map<K, LruEntry<V>>();
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(
    private readonly maxEntries: number,
    private readonly defaultTtlMs: number
  ) {}

  get(key: K, now = Date.now()): V | undefined {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (now >= entry.expiresAt) {
      this.map.delete(key);
      this.misses += 1;
      return undefined;
    }
    // Promote to most-recently-used
    this.map.delete(key);
    this.map.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  has(key: K, now = Date.now()): boolean {
    const entry = this.map.get(key);
    if (!entry) return false;
    if (now >= entry.expiresAt) {
      this.map.delete(key);
      return false;
    }
    return true;
  }

  set(key: K, value: V, ttlMs = this.defaultTtlMs, now = Date.now()): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
        this.evictions += 1;
      }
    }
    this.map.set(key, { value, expiresAt: now + ttlMs });
  }

  delete(key: K): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  size(): number {
    return this.map.size;
  }

  metrics(): CacheMetrics {
    const total = this.hits + this.misses;
    return {
      size: this.map.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      hitRatePct: total > 0 ? Number(((this.hits / total) * 100).toFixed(1)) : 0,
    };
  }
}

interface CacheEntry<T> {
  value: T;
  freshUntil: number;
  staleUntil: number;
}

/**
 * Stale-While-Revalidate (SWR) in-memory cache with in-flight promise coalescing
 * and bounded LRU eviction. Prevents upstream CoinGecko / RPC thundering herds.
 */
export class SwrCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly maxEntries: number;
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(maxEntries = 400) {
    this.maxEntries = maxEntries;
  }

  async getOrLoad<T>(
    key: string,
    freshTtlMs: number,
    staleTtlMs: number,
    loader: () => Promise<T>
  ): Promise<T> {
    const now = Date.now();
    const existing = this.store.get(key) as CacheEntry<T> | undefined;

    if (existing && now < existing.freshUntil) {
      this.hits += 1;
      this.store.delete(key);
      this.store.set(key, existing);
      return existing.value;
    }

    if (existing && now < existing.staleUntil) {
      this.hits += 1;
      if (!this.inflight.has(key)) {
        const refreshPromise = this.runLoader(key, freshTtlMs, staleTtlMs, loader).catch(() => {
          // Keep stale data on background refresh failure
        });
        this.inflight.set(key, refreshPromise);
      }
      return existing.value;
    }

    this.misses += 1;
    const pending = this.inflight.get(key) as Promise<T> | undefined;
    if (pending) return pending;

    const promise = this.runLoader(key, freshTtlMs, staleTtlMs, loader).catch((err) => {
      if (existing) return existing.value;
      throw err;
    });
    this.inflight.set(key, promise);
    return promise;
  }

  private async runLoader<T>(
    key: string,
    freshTtlMs: number,
    staleTtlMs: number,
    loader: () => Promise<T>
  ): Promise<T> {
    try {
      const value = await loader();
      const now = Date.now();
      this.set(key, {
        value,
        freshUntil: now + freshTtlMs,
        staleUntil: now + Math.max(freshTtlMs, staleTtlMs),
      });
      return value;
    } finally {
      this.inflight.delete(key);
    }
  }

  private set<T>(key: string, entry: CacheEntry<T>): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
        this.evictions += 1;
      }
    }
    this.store.set(key, entry);
  }

  size(): number {
    return this.store.size;
  }

  metrics(): CacheMetrics {
    const total = this.hits + this.misses;
    return {
      size: this.store.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      hitRatePct: total > 0 ? Number(((this.hits / total) * 100).toFixed(1)) : 0,
    };
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }
}

/**
 * Sliding-window + minimum-spacing paced limiter to respect public CoinGecko / RPC quotas
 * without triggering short-window burst 429s.
 */
export class SlidingWindowLimiter {
  private timestamps: number[] = [];
  private lastRequestAt = 0;
  private queue: Promise<void> = Promise.resolve();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly minIntervalMs: number;

  constructor(maxRequests: number, windowMs: number, minIntervalMs = 0) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.minIntervalMs = minIntervalMs;
  }

  acquire(): Promise<void> {
    const task = this.queue.then(() => this.waitForSlot());
    this.queue = task.catch(() => {});
    return task;
  }

  private async waitForSlot(): Promise<void> {
    while (true) {
      const now = Date.now();
      this.timestamps = this.timestamps.filter((ts) => now - ts < this.windowMs);

      const sinceLast = now - this.lastRequestAt;
      if (this.minIntervalMs > 0 && sinceLast < this.minIntervalMs) {
        await new Promise((r) => setTimeout(r, this.minIntervalMs - sinceLast));
        continue;
      }

      if (this.timestamps.length < this.maxRequests) {
        const stamped = Date.now();
        this.timestamps.push(stamped);
        this.lastRequestAt = stamped;
        return;
      }

      const oldest = this.timestamps[0] ?? now;
      const waitMs = Math.max(80, this.windowMs - (now - oldest) + 40);
      await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 2000)));
    }
  }
}
